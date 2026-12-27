'use server';

import { createHash } from 'node:crypto';
import { revalidatePath } from 'next/cache';
import { notFound } from 'next/navigation';
import type { Failure, Result } from '@/lib/organizers/api';
import { actingPerson, SECTION_PATH, text } from '@/lib/organizers/local';
import { centsOf, solesOf } from '@/lib/organizers/raffle-draft';
import {
  acceptDocument,
  addReference,
  approvePayment,
  approveValue,
  createOrder,
  fetchManagement,
  fetchRaffle,
  maybeDone,
  openPayment,
  openValuation,
  passGate,
  publishRaffle,
  sendTerms,
  submitRaffle,
  type Caller,
} from '@/lib/raffles/api';
import {
  ALREADY_DONE,
  BAND_APPROVABLE,
  isDone,
  MAYBE_DONE,
  NOT_CHARGED,
  OVER_THE_LIMIT,
  termsOf,
  whyNotApproved,
  type Purchase,
  type PurchaseResult,
  type PurchaseStep,
  type Raffle,
  type RaffleStep,
  type Sent,
  type StepResult,
} from '@/lib/raffles/raffle';

/*
 * Each action takes one step. What the browser sends back is not trusted here: the database compares
 * the terms and the minimum, and checks who acts. A step of a raffle goes with what its page showed,
 * and then the page is read again. A purchase says what it learned, for the tab to keep.
 */

/** The trial documents of local/seed_market.sql. [LEGAL→ABOGADO] They have no text yet. */
const RAFFLE_RULES = 'a3000000-0000-4000-8000-000000000003';
const TITLE_AFFIDAVIT = 'a3000000-0000-4000-8000-000000000004';
const TERMS_TEMPLATE = 'a3000000-0000-4000-8000-000000000005';

/** What the seed gives each trial document as the hash of its text. */
const evidenceOf = (document: string) => ({
  document_version_id: document,
  evidence_hash: createHash('sha256').update(document).digest('hex'),
});

const TICK_THE_BOX = 'Marca la casilla para aceptarlo.';

const unsent = (message: string, code?: string) => ({ ok: false, message, code, fate: 'unsent' }) as const;

/** A failure of the service comes out as it is, for the raffle to be read before saying anything. */
type Taken = StepResult | Failure;
type Take = (caller: Caller, raffle: Raffle, formData: FormData) => Promise<Taken>;

async function send(call: Promise<Result<unknown>>, message: string): Promise<Taken> {
  const result = await call;
  return result.ok ? { ok: true, message } : result;
}

const addPrice: Take = async (caller, raffle, formData) => {
  const cents = centsOf(text(formData, 'price'));
  if (cents === null) {
    return unsent('Revisa el precio. Escribe el importe en soles, con punto para los céntimos: 1250.50.');
  }
  let valuation = raffle.valuation?.valuation_id;
  if (!valuation) {
    const opened = await openValuation(caller, raffle.prize.prize_id);
    if (!opened.ok) return opened;
    if (opened.data.band !== BAND_APPROVABLE) return { ok: false, message: OVER_THE_LIMIT };
    valuation = opened.data.valuation_id;
  }
  const added = addReference(caller, valuation, {
    source_name: text(formData, 'source_name'),
    source_url: text(formData, 'source_url'),
    price: { amount: cents, currency: 'PEN' },
    captured_on: text(formData, 'captured_on'),
  });
  return send(added, 'Precio añadido.');
};

const decide: Take = async (caller, { valuation, prize: { declared_value: declared } }, formData) => {
  if (!valuation) notFound();
  const typed = text(formData, 'approved_value');
  const cents = centsOf(typed);
  if (cents === null) {
    return unsent('Revisa el valor. Escribe el importe en soles, con punto para los céntimos: 1250.50.');
  }
  // What is confirmed is an amount, and not any lower one.
  if (BigInt(cents) < BigInt(declared.amount) && text(formData, 'confirm_lower') !== typed) {
    return unsent(
      `Es menos de lo declarado, ${solesOf(declared)}. Baja el mínimo del sorteo, puede impedir publicarlo y no se podrá cambiar.`,
      'CONFIRM_LOWER',
    );
  }
  const value = { amount: cents, currency: 'PEN' };
  const result = await approveValue(caller, valuation.valuation_id, value, text(formData, 'reason'));
  if (!result.ok) return result;
  // The service answers without an error also when the value was not approved.
  const problem = whyNotApproved(result.data.outcome);
  return problem ? { ok: false, message: problem } : { ok: true, message: 'Aprobaste el valor del premio.' };
};

/**
 * Another tab may have changed the terms since the page showed them, and the operations do not compare
 * them. Says why not to go on. It is not atomic: what is saved after this read is not seen.
 */
async function whyNotWithTheseTerms(caller: Caller, { raffle_id, terms }: Raffle, undone: string, sending?: string): Promise<Taken | null> {
  const now = await fetchManagement(caller.actor, raffle_id);
  if (!now.ok) {
    return unsent(maybeDone(now) ? `No pudimos comprobar las bases, y ${undone}. Vuelve a intentarlo.` : now.message, now.code);
  }
  const content = now.data.terms?.content;
  if (content === terms?.content) return null;
  if (content === sending) return { ok: true, message: ALREADY_DONE };
  if (now.data.status !== 'DRAFT') {
    return { ok: false, message: 'El sorteo ya se envió a revisión desde otra ventana, con otras bases. Puedes leerlas en esta página.' };
  }
  return { ok: false, code: 'TERMS_CHANGED', message: `Las bases cambiaron en otra ventana, y ${undone}. Léelas antes de volver a intentarlo.` };
}

const STEPS: Record<RaffleStep, Take> = {
  async terms(caller, raffle, formData) {
    const content = termsOf(text(formData, 'content'));
    const problem = await whyNotWithTheseTerms(caller, raffle, 'las tuyas no se guardaron', content);
    return problem ?? send(sendTerms(caller, raffle.raffle_id, content, TERMS_TEMPLATE), 'Guardaste las bases.');
  },
  async affidavit(caller, { client_id, raffle_id }, formData) {
    if (!formData.has('accepted')) return unsent(TICK_THE_BOX);
    const document = { ...evidenceOf(TITLE_AFFIDAVIT), client_id, scope_raffle_id: raffle_id };
    return send(acceptDocument(caller, document), 'Aceptaste la declaración jurada.');
  },
  /** Sending it closes the terms. */
  async submit(caller, raffle) {
    const problem = await whyNotWithTheseTerms(caller, raffle, 'el sorteo no se envió');
    return problem ?? send(submitRaffle(caller, raffle.raffle_id), 'Enviaste el sorteo a revisión.');
  },
  reference: addPrice,
  decision: decide,
  valuation_gate: (caller, { raffle_id }) =>
    send(passGate(caller, raffle_id, 'valuation-gate'), 'El sorteo pasó a revisión legal.'),
  legal: (caller, { raffle_id }) => send(passGate(caller, raffle_id, 'legal-gate'), 'La revisión legal está pasada.'),
  publish: (caller, { raffle_id, terms, minimum }) =>
    send(publishRaffle(caller, raffle_id, terms?.content, minimum), 'Publicaste el sorteo. Ya vende boletos.'),
};

const readAgain = () => revalidatePath(SECTION_PATH, 'layout');

/** The step failed, or its answer was lost: what the database has says which. */
async function afterFailure(step: RaffleStep, actor: string, raffle: Raffle, failure: Failure, formData: FormData): Promise<StepResult> {
  const { code, message } = failure;
  const isLost = maybeDone(failure);
  const now = await fetchRaffle(actor, raffle.raffle_id);
  if (!now.ok) {
    // Reading the page again would take away what was typed.
    return isLost ? { ok: false, code, message: MAYBE_DONE, fate: 'lost' } : { ok: false, code, message };
  }
  readAgain();
  if (isDone(step, now.data, Object.fromEntries(formData) as Sent)) return { ok: true, message: ALREADY_DONE };
  if (!isLost) return { ok: false, code, message };
  // It may still be on its way: something else sent now could be written over.
  return { ok: false, code, message: 'Algo falló, y el paso todavía no consta como hecho. Vuelve a enviarlo tal como estaba.' };
}

export async function takeRaffleStep(step: RaffleStep, raffle: Raffle, formData: FormData): Promise<StepResult> {
  const acting = await actingPerson(formData);
  if (!Object.hasOwn(STEPS, step)) notFound();
  if (!acting.ok) return unsent(acting.message);

  const actor = acting.person.id;
  const taken = await STEPS[step]({ actor, trace: raffle.raffle_trace_id }, raffle, formData);
  if ('status' in taken) return afterFailure(step, actor, raffle, taken, formData);
  if (taken.fate !== 'unsent') readAgain();
  return taken;
}

function refused(failure: Failure): PurchaseResult {
  const { code, message } = failure;
  return maybeDone(failure) ? { ok: false, code, message: MAYBE_DONE, fate: 'lost' } : { ok: false, code, message };
}

type OfRaffle = { raffle_id: string };
type Buy = (actor: string, raffle: OfRaffle, purchase: Purchase, formData: FormData) => Promise<PurchaseResult>;

const PURCHASE_STEPS: Record<PurchaseStep, Buy> = {
  async rules(actor, _raffle, _purchase, formData) {
    if (!formData.has('accepted')) return unsent(TICK_THE_BOX);
    const result = await acceptDocument({ actor }, evidenceOf(RAFFLE_RULES));
    if (!result.ok && result.code !== 'ERR_LEGAL_ALREADY_ACCEPTED') return refused(result);
    return { ok: true, message: 'Aceptaste el reglamento.', learned: { rules: true } };
  },

  async reserve(actor, raffle, { attempt }) {
    if (!attempt) notFound();
    const { key, trace, quantity } = attempt;
    if (!/^[1-9]\d{0,5}$/.test(quantity)) {
      return unsent('Escribe cuántos boletos quieres, con un número entero.');
    }
    const result = await createOrder({ actor, trace }, key, raffle.raffle_id, Number(quantity));
    if (!result.ok) {
      const refusal = refused(result);
      return refusal.fate === 'lost'
        ? { ...refusal, message: 'Algo falló, y puede que la reserva ya exista. Vuelve a enviar la misma compra: no se hará dos veces.' }
        : refusal;
    }
    const { order_id, cash_amount, reserved_until } = result.data;
    const order = { order_id, quantity: result.data.quantity, cash_amount, reserved_until, trace };
    return { ok: true, message: 'Reservaste tus boletos.', learned: { order } };
  },

  /** Charges nothing yet: the tab keeps the reference first. */
  async open(actor, _raffle, { order }) {
    if (!order) notFound();
    const result = await openPayment({ actor, trace: order.trace }, order.order_id);
    if (result.ok) return { ok: true, message: 'Se abrió el cobro.', learned: { reference: result.data.provider_reference } };
    const refusal = refused(result);
    if (refusal.fate === 'lost') return { ...refusal, message: NOT_CHARGED };
    return result.code === 'ERR_ORDER_PAYMENT_PENDING'
      ? { ...refusal, message: 'Esta compra ya tiene un cobro abierto, y esta pestaña no puede seguirlo. Empieza otra compra.' }
      : refusal;
  },

  /** The same notice can be given again: it is applied once. */
  async pay(actor, _raffle, { order, reference }) {
    if (!order || !reference) notFound();
    const result = await approvePayment({ actor, trace: order.trace }, reference, order.cash_amount);
    if (!result.ok) return refused(result);
    const { applied, rejection_code, ticket_ids } = result.data;
    return {
      ok: applied,
      message: applied
        ? 'Pago recibido.'
        : 'El pago entró, pero no se emitieron los boletos. No pagues otra vez.',
      learned: { settled: { applied, rejection_code, ticket_ids } },
    };
  },
};

export async function takePurchaseStep(
  step: PurchaseStep,
  raffle: OfRaffle,
  purchase: Purchase,
  formData: FormData,
): Promise<PurchaseResult> {
  const acting = await actingPerson(formData);
  if (!Object.hasOwn(PURCHASE_STEPS, step)) notFound();
  if (!acting.ok) return unsent(acting.message);

  return PURCHASE_STEPS[step](acting.person.id, raffle, purchase, formData);
}
