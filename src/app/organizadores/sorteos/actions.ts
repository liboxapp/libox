'use server';

import { createHash } from 'node:crypto';
import { notFound } from 'next/navigation';
import type { Failure, Result } from '@/lib/organizers/api';
import { actingPerson, text } from '@/lib/organizers/local';
import { centsOf, solesOf } from '@/lib/organizers/raffle-draft';
import {
  acceptDocument,
  addReference,
  approvePayment,
  approveValue,
  createOrder,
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
  BAND_APPROVABLE,
  deadEnd,
  MAYBE_DONE,
  NOT_CHARGED,
  type Purchase,
  type PurchaseStep,
  type Raffle,
  type RaffleStatus,
  type RaffleStep,
  type StepResult,
} from '@/lib/raffles/raffle';

/*
 * Each action takes one step and says what it learned, for the tab to keep. What the tab sends back
 * is not trusted here: the database compares the terms and the minimum, and checks who acts.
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

/** The database refuses a change of status that was already made. */
const ALREADY_MOVED = ['ERR_RAFFLE_INVALID_TRANSITION', 'ERR_OPER_STATE'];

/** The terms are refused with these before looking at the text: whether they were saved before is still unknown. */
const SAYS_NOTHING_OF_THE_TERMS = ['ERR_MARKET_SUSPENDED', 'ERR_RAFFLE_ORGANIZER_NOT_ACTIVE'];

const TICK_THE_BOX = 'Marca la casilla para aceptarlo.';
const SENT_ELSEWHERE = 'Este sorteo ya se envió a revisión, y desde esta pestaña no se puede seguir.';

type Known = StepResult<Raffle>;

function refused<Of>(failure: Failure, learned?: Partial<Of>): StepResult<Of> {
  const { code, message } = failure;
  return maybeDone(failure)
    ? { ok: false, code, message: MAYBE_DONE, fate: 'lost', learned }
    : { ok: false, code, message, learned };
}

const unsent = (message: string, code?: string) => ({ ok: false, message, code, fate: 'unsent' }) as const;

/** A change of status. If the answer to it was lost before, finding it made is a success. */
async function moveOn(
  raffle: Raffle,
  step: RaffleStep,
  call: Promise<Result<{ status: RaffleStatus }>>,
  next: RaffleStatus,
  message: string,
): Promise<Known> {
  const result = await call;
  const wasMade = !result.ok && raffle.attempt?.step === step && ALREADY_MOVED.includes(result.code);
  if (result.ok || wasMade) {
    return { ok: true, message, learned: { status: result.ok ? result.data.status : next } };
  }
  return refused(result);
}

async function addPrice(caller: Caller, raffle: Raffle, formData: FormData): Promise<Known> {
  const cents = centsOf(text(formData, 'price'));
  if (cents === null) {
    return unsent('Revisa el precio. Escribe el importe en soles, con punto para los céntimos: 1250.50.');
  }
  let { valuation } = raffle;
  if (!valuation) {
    const opened = await openValuation(caller, raffle.prize_id);
    if (!opened.ok) return refused(opened);
    valuation = { id: opened.data.valuation_id, band: opened.data.band };
    if (valuation.band !== BAND_APPROVABLE) {
      return { ok: false, message: deadEnd({ ...raffle, valuation }) ?? '', learned: { valuation } };
    }
  }
  const price = { amount: cents, currency: 'PEN' };
  const source_name = text(formData, 'source_name');
  const added = await addReference(caller, valuation.id, {
    source_name,
    source_url: text(formData, 'source_url'),
    price,
    captured_on: text(formData, 'captured_on'),
  });
  if (!added.ok) return refused(added, { valuation });
  // The database gives the same price back when it is sent twice.
  const others = (raffle.references ?? []).filter(({ id }) => id !== added.data.reference_id);
  const references = [...others, { id: added.data.reference_id, source_name, price }];
  return { ok: true, message: 'Precio añadido.', learned: { valuation, references } };
}

async function decide(caller: Caller, raffle: Raffle, formData: FormData): Promise<Known> {
  const { valuation, declared_value: declared } = raffle;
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
  const result = await approveValue(caller, valuation.id, { amount: cents, currency: 'PEN' }, text(formData, 'reason'));
  if (!result.ok) return refused(result);
  const { outcome, minimum } = result.data;
  const learned = { decision: { outcome, minimum } };
  // The service answers without an error also when the value was not approved.
  const problem = deadEnd({ ...raffle, ...learned });
  return problem ? { ok: false, message: problem, learned } : { ok: true, message: 'Aprobaste el valor del premio.', learned };
}

type Take = (caller: Caller, raffle: Raffle, formData: FormData) => Promise<Known>;

const STEPS: Record<RaffleStep, Take> = {
  async terms(caller, raffle, formData) {
    // The browser writes the lines of a form with CRLF. What goes out is what is kept.
    const terms = text(formData, 'content').replaceAll('\r\n', '\n');
    const result = await sendTerms(caller, raffle.raffle_id, terms, TERMS_TEMPLATE);
    if (result.ok) return { ok: true, message: 'Guardaste las bases.', learned: { terms } };
    // A raffle that is created again with the same data is given back, also when it was already sent.
    if (result.code === 'ERR_OPER_STATE') return { ok: false, code: result.code, message: SENT_ELSEWHERE };
    const isStillInDoubt = raffle.attempt?.step === 'terms' && SAYS_NOTHING_OF_THE_TERMS.includes(result.code);
    return isStillInDoubt ? { ...refused<Raffle>(result), fate: 'lost' } : refused(result);
  },
  async affidavit(caller, raffle, formData) {
    if (!formData.has('accepted')) return unsent(TICK_THE_BOX);
    const result = await acceptDocument(caller, {
      ...evidenceOf(TITLE_AFFIDAVIT),
      client_id: raffle.organizer,
      scope_raffle_id: raffle.raffle_id,
    });
    return result.ok
      ? { ok: true, message: 'Aceptaste la declaración jurada.', learned: { affidavit: true } }
      : refused(result);
  },
  submit: (caller, raffle) =>
    moveOn(raffle, 'submit', submitRaffle(caller, raffle.raffle_id), 'PENDING_VALUATION', 'Enviaste el sorteo a revisión.'),
  reference: addPrice,
  decision: decide,
  valuation_gate: (caller, raffle) =>
    moveOn(raffle, 'valuation_gate', passGate(caller, raffle.raffle_id, 'valuation-gate'), 'PENDING_LEGAL', 'El sorteo pasó a revisión legal.'),
  legal: (caller, raffle) =>
    moveOn(raffle, 'legal', passGate(caller, raffle.raffle_id, 'legal-gate'), 'PENDING_APPROVAL', 'La revisión legal está pasada.'),
  publish: (caller, raffle) =>
    moveOn(raffle, 'publish', publishRaffle(caller, raffle.raffle_id, raffle.terms, raffle.decision?.minimum), 'ACTIVE', 'Publicaste el sorteo. Ya vende boletos.'),
};

export async function takeRaffleStep(step: RaffleStep, raffle: Raffle, formData: FormData): Promise<Known> {
  const acting = await actingPerson(formData);
  if (!Object.hasOwn(STEPS, step)) notFound();
  if (!acting.ok) return unsent(acting.message);

  return STEPS[step]({ actor: acting.person.id, trace: raffle.trace_id }, raffle, formData);
}

type Bought = StepResult<Purchase>;
type Buy = (actor: string, raffle: Raffle, purchase: Purchase, formData: FormData) => Promise<Bought>;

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
      const refusal = refused<Purchase>(result);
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
    const refusal = refused<Purchase>(result);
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
  raffle: Raffle,
  purchase: Purchase,
  formData: FormData,
): Promise<Bought> {
  const acting = await actingPerson(formData);
  if (!Object.hasOwn(PURCHASE_STEPS, step)) notFound();
  if (!acting.ok) return unsent(acting.message);

  return PURCHASE_STEPS[step](acting.person.id, raffle, purchase, formData);
}
