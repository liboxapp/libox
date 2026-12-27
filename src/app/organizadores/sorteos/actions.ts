'use server';

import { createHash } from 'node:crypto';
import { notFound } from 'next/navigation';
import { CODE_UNREACHABLE, type Failure, type Result } from '@/lib/organizers/api';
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

const TICK_THE_BOX = 'Marca la casilla para aceptarlo.';

type Known = StepResult<Raffle>;

function refused({ code, message }: Failure, learned?: Partial<Raffle>): Known {
  return { ok: false, code, message: code === CODE_UNREACHABLE ? MAYBE_DONE : message, learned };
}

/** A change of status. If the answer to it was lost before, finding it made is a success. */
async function moveOn(
  raffle: Raffle,
  step: RaffleStep,
  call: Promise<Result<{ status: RaffleStatus }>>,
  next: RaffleStatus,
  message: string,
): Promise<Known> {
  const result = await call;
  const wasMade = !result.ok && raffle.unsure === step && ALREADY_MOVED.includes(result.code);
  if (result.ok || wasMade) {
    return { ok: true, message, learned: { status: result.ok ? result.data.status : next } };
  }
  return refused(result, maybeDone(result) ? { unsure: step } : undefined);
}

async function addPrice(caller: Caller, raffle: Raffle, formData: FormData): Promise<Known> {
  const cents = centsOf(text(formData, 'price'));
  if (cents === null) {
    return { ok: false, message: 'Revisa el precio. Escribe el importe en soles, con punto para los céntimos: 1250.50.' };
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
  const cents = centsOf(text(formData, 'approved_value'));
  if (cents === null) {
    return { ok: false, message: 'Revisa el valor. Escribe el importe en soles, con punto para los céntimos: 1250.50.' };
  }
  if (BigInt(cents) < BigInt(declared.amount) && !formData.has('confirm_lower')) {
    return {
      ok: false,
      code: 'CONFIRM_LOWER',
      message: `Es menos de lo declarado, ${solesOf(declared)}. Baja el mínimo del sorteo, puede impedir publicarlo y no se podrá cambiar.`,
    };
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
    return result.ok ? { ok: true, message: 'Guardaste las bases.', learned: { terms } } : refused(result);
  },
  async affidavit(caller, raffle, formData) {
    if (!formData.has('accepted')) return { ok: false, message: TICK_THE_BOX };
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
  if (!acting.ok) return acting;

  const result = await STEPS[step]({ actor: acting.person.id, trace: raffle.trace_id }, raffle, formData);
  return result.ok ? { ...result, learned: { ...result.learned, unsure: null } } : result;
}

type Bought = StepResult<Purchase>;
type Buy = (actor: string, raffle: Raffle, purchase: Purchase, formData: FormData) => Promise<Bought>;

const PURCHASE_STEPS: Record<PurchaseStep, Buy> = {
  async rules(actor, _raffle, _purchase, formData) {
    if (!formData.has('accepted')) return { ok: false, message: TICK_THE_BOX };
    const result = await acceptDocument({ actor }, evidenceOf(RAFFLE_RULES));
    if (!result.ok && result.code !== 'ERR_LEGAL_ALREADY_ACCEPTED') {
      return { ok: false, code: result.code, message: result.message };
    }
    return { ok: true, message: 'Aceptaste el reglamento.', learned: { rules: true } };
  },

  async reserve(actor, raffle, { attempt }) {
    if (!attempt) notFound();
    const { key, trace, quantity } = attempt;
    if (!/^[1-9]\d{0,5}$/.test(quantity)) {
      return { ok: false, message: 'Escribe cuántos boletos quieres, con un número entero.', learned: { attempt: null } };
    }
    const result = await createOrder({ actor, trace }, key, raffle.raffle_id, Number(quantity));
    if (!result.ok) {
      if (maybeDone(result)) {
        return {
          ok: false,
          code: result.code,
          message: 'El servicio no responde, y puede que la reserva ya exista. Vuelve a enviar la misma compra: no se hará dos veces.',
        };
      }
      return { ok: false, code: result.code, message: result.message, learned: { attempt: null } };
    }
    const { order_id, cash_amount, reserved_until } = result.data;
    const order = { order_id, quantity: result.data.quantity, cash_amount, reserved_until, trace };
    return { ok: true, message: 'Reservaste tus boletos.', learned: { order, attempt: null } };
  },

  async pay(actor, _raffle, { order, reference: opened }) {
    if (!order) notFound();
    const caller = { actor, trace: order.trace };
    let reference = opened;
    if (!reference) {
      const payment = await openPayment(caller, order.order_id);
      if (!payment.ok) return { ok: false, code: payment.code, message: payment.message };
      reference = payment.data.provider_reference;
    }
    const result = await approvePayment(caller, reference, order.cash_amount);
    if (!result.ok) return { ok: false, code: result.code, message: result.message, learned: { reference } };
    const { applied, rejection_code, ticket_ids } = result.data;
    return {
      ok: applied,
      message: applied
        ? 'Pago recibido.'
        : 'El pago entró, pero no se emitieron los boletos. No pagues otra vez.',
      learned: { reference, settled: { applied, rejection_code, ticket_ids } },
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
  if (!acting.ok) return acting;

  return PURCHASE_STEPS[step](acting.person.id, raffle, purchase, formData);
}
