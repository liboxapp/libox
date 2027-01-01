'use server';

import { revalidatePath } from 'next/cache';
import { notFound } from 'next/navigation';
import type { Failure, Result } from '@/lib/organizers/api';
import { actingPerson, SECTION_PATH, text } from '@/lib/organizers/local';
import { priceProblems, refusedField, summaryOf, termsProblems, valueProblems, type Problems } from '@/lib/organizers/problems';
import { centsOf, solesOf } from '@/lib/organizers/raffle-draft';
import {
  acceptDocument,
  addReference,
  approvePayment,
  checkPayment,
  approveValue,
  createOrder,
  fetchManagement,
  fetchMissing,
  fetchOrders,
  fetchPublished,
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
  canAccept,
  isDone,
  isLive,
  isQuantity,
  isStuck,
  MAYBE_DONE,
  NO_PAYMENTS,
  outcomeOf,
  OVER_THE_LIMIT,
  PAID,
  RESERVED,
  STUCK,
  takesPayment,
  termsOf,
  TITLE_AFFIDAVIT,
  whyBlocked,
  whyNotApproved,
  type Attempt,
  type Order,
  type PendingDocument,
  type PurchaseStep,
  type Raffle,
  type RaffleStep,
  type Sent,
  type StepResult,
} from '@/lib/raffles/raffle';

/*
 * Each action takes one step. What the browser sends back is not trusted here: the database compares
 * the terms and the minimum, and checks who acts. A step of a raffle goes with what its page showed,
 * and then the page is read again.
 */

/** The trial template of local/seed_market.sql. [LEGAL→ABOGADO] It has no text yet. */
const TERMS_TEMPLATE = 'a3000000-0000-4000-8000-000000000005';

const TICK_THE_BOX = 'Marca la casilla para aceptarlo.';

/** There is no text to show yet, so what is accepted is the hash of the version. */
const evidenceOf = ({ version_id, body_hash }: { version_id: string; body_hash: string }) => ({
  document_version_id: version_id,
  evidence_hash: body_hash,
});

const unsent = (message: string, code?: string) => ({ ok: false, message, code, fate: 'unsent' }) as const;
const wrong = (problems: Problems, several?: string) => {
  const isAlone = Object.keys(problems).length === 1;
  return { ...unsent((!isAlone && several) || summaryOf(problems)), problems };
};

/** A failure of the service comes out as it is, for the raffle to be read before saying anything. */
type Taken = StepResult | Failure;
type Take = (caller: Caller, raffle: Raffle, formData: FormData) => Promise<Taken>;

async function send(call: Promise<Result<unknown>>, message: string): Promise<Taken> {
  const result = await call;
  return result.ok ? { ok: true, message } : result;
}

const addPrice: Take = async (caller, raffle, formData) => {
  const typed = {
    source_name: text(formData, 'source_name'),
    source_url: text(formData, 'source_url'),
    price: text(formData, 'price'),
    captured_on: text(formData, 'captured_on'),
  };
  const problems = priceProblems(typed, new Date());
  if (problems) return wrong(problems);
  let valuation = raffle.valuation?.valuation_id;
  if (!valuation) {
    const opened = await openValuation(caller, raffle.prize.prize_id);
    if (!opened.ok) return opened;
    if (opened.data.band !== BAND_APPROVABLE) return { ok: false, message: OVER_THE_LIMIT };
    valuation = opened.data.valuation_id;
  }
  const added = addReference(caller, valuation, {
    ...typed,
    price: { amount: centsOf(typed.price)!, currency: 'PEN' },
  });
  return send(added, 'Precio añadido.');
};

const decide: Take = async (caller, { valuation, prize: { declared_value: declared } }, formData) => {
  if (!valuation) notFound();
  const typed = text(formData, 'approved_value');
  const problems = valueProblems(typed, text(formData, 'reason'));
  if (problems) return wrong(problems);
  const cents = centsOf(typed)!;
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
  const now = await fetchManagement(raffle_id);
  // Nothing goes out now, but an earlier try may have got there: it is told as any other failure.
  if (!now.ok) return now;
  const content = now.data.terms?.content;
  if (content === terms?.content) return null;
  if (content === sending) return { ok: true, message: ALREADY_DONE };
  if (now.data.status !== 'DRAFT') {
    return { ok: false, message: 'El sorteo ya se envió a revisión con otras bases. Puedes leerlas en esta página.' };
  }
  return { ok: false, code: 'TERMS_CHANGED', message: `Las bases cambiaron mientras tenías esta página abierta, y ${undone}. Léelas antes de volver a intentarlo.` };
}

const STEPS: Record<RaffleStep, Take> = {
  async terms(caller, raffle, formData) {
    const content = termsOf(text(formData, 'content'));
    const problems = termsProblems(content);
    if (problems) return wrong(problems);
    const problem = await whyNotWithTheseTerms(caller, raffle, 'las tuyas no se guardaron', content);
    return problem ?? send(sendTerms(caller, raffle.raffle_id, content, TERMS_TEMPLATE), 'Guardaste las bases.');
  },
  async affidavit(caller, { client_id, raffle_id }, formData) {
    if (!formData.has('accepted')) return wrong({ accepted: TICK_THE_BOX });
    const missing = await fetchMissing('PUBLISH_RAFFLE', raffle_id);
    if (!missing.ok) return missing;
    const affidavit = missing.data.find(({ document_code }) => document_code === TITLE_AFFIDAVIT);
    if (!affidavit) return { ok: true, message: ALREADY_DONE };
    if (!canAccept(affidavit)) return { ok: false, message: whyBlocked(affidavit) };
    // What is signed is what the page showed.
    if (affidavit.version_id !== text(formData, 'version_id')) {
      return { ok: false, message: 'La declaración jurada cambió mientras tenías esta página abierta, y no se aceptó. Vuelve a leerla.' };
    }
    const document = { ...evidenceOf(affidavit), client_id, scope_raffle_id: raffle_id };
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
async function afterFailure(step: RaffleStep, raffle: Raffle, failure: Failure, formData: FormData): Promise<StepResult> {
  const { code, message } = failure;
  const isLost = maybeDone(failure);
  const now = await fetchRaffle(raffle.raffle_id);
  if (!now.ok) {
    // Reading the page again would take away what was typed.
    return isLost ? { ok: false, code, message: MAYBE_DONE, fate: 'lost' } : { ok: false, code, message, problems: refusedField(failure, formData) };
  }
  readAgain();
  if (isDone(step, now.data, Object.fromEntries(formData) as Sent)) return { ok: true, message: ALREADY_DONE };
  if (!isLost) return { ok: false, code, message, problems: refusedField(failure, formData) };
  // It may still be on its way: something else sent now could be written over.
  return { ok: false, code, message: 'Algo falló, y el paso todavía no consta como hecho. Vuelve a enviarlo tal como estaba.' };
}

export async function takeRaffleStep(step: RaffleStep, raffle: Raffle, formData: FormData): Promise<StepResult> {
  const acting = await actingPerson(formData);
  if (!Object.hasOwn(STEPS, step)) notFound();
  if (!acting.ok) return unsent(acting.message);

  const taken = await STEPS[step]({ trace: raffle.raffle_trace_id }, raffle, formData);
  if ('status' in taken) return afterFailure(step, raffle, taken, formData);
  if (taken.fate !== 'unsent') readAgain();
  return taken;
}

const NOT_CHARGED = 'Algo falló antes de pagar, y ahora no se envió ningún cobro. Vuelve a intentarlo.';

/** What the page showed when a step of the purchase was sent. */
type Shown = { raffle_id: string; documents?: PendingDocument[]; attempt?: Attempt; order_id?: string };
type Buy = (shown: Shown, formData: FormData) => Promise<StepResult>;

/**
 * Its answer was lost, or it was refused: the orders of the database say which. Without them the page
 * is left alone, for reading it again would take it away.
 */
async function ordersAfter(raffle: string): Promise<Order[] | null> {
  const now = await fetchOrders(raffle);
  if (!now.ok) return null;
  readAgain();
  return now.data;
}

const PURCHASE_STEPS: Record<PurchaseStep, Buy> = {
  async documents({ documents = [] }, formData) {
    const missing = documents.filter(canAccept);
    const unticked = missing.filter(({ version_id }) => !formData.has(version_id));
    if (unticked.length > 0) {
      return wrong(Object.fromEntries(unticked.map(({ version_id }) => [version_id, TICK_THE_BOX])), 'Marca todas las casillas para aceptarlos.');
    }
    for (const document of missing) {
      const result = await acceptDocument({}, evidenceOf(document));
      if (result.ok || result.code === 'ERR_LEGAL_ALREADY_ACCEPTED') continue;
      const { code, message } = result;
      if (maybeDone(result)) return { ok: false, code, message: MAYBE_DONE, fate: 'lost' };
      readAgain();
      return { ok: false, code, message };
    }
    readAgain();
    return { ok: true, message: missing.length === 1 ? 'Aceptaste el documento.' : 'Aceptaste los documentos.' };
  },

  async reserve({ raffle_id, attempt }, formData) {
    if (!attempt) notFound();
    const { key, trace, quantity } = attempt;
    const isMine = ({ order_trace_id }: Order) => order_trace_id === trace;
    if (!isQuantity(quantity)) {
      return wrong({ quantity: 'Escribe cuántos boletos quieres, con un número entero.' });
    }
    // The database takes two purchases of a person at once. A page that is not up to date would make the second unwanted.
    const before = await fetchOrders(raffle_id);
    if (!before.ok) return unsent(before.message);
    const reserved = (order: Order): StepResult => (isLive(order) ? { ok: true, message: RESERVED } : outcomeOf(order));
    const earlier = before.data.find(isMine);
    if (earlier) {
      readAgain();
      return reserved(earlier);
    }
    if (before.data.some((order) => isLive(order) || isStuck(order))) {
      readAgain();
      return { ok: false, message: 'Ya tienes otra compra en este sorteo, y no se hizo una nueva.' };
    }

    const result = await createOrder({ trace }, key, raffle_id, Number(quantity));
    if (result.ok || !maybeDone(result)) {
      readAgain();
      return result.ok ? { ok: true, message: RESERVED } : { ok: false, code: result.code, message: result.message, problems: refusedField(result, formData) };
    }
    const made = (await ordersAfter(raffle_id))?.find(isMine);
    if (made) return reserved(made);
    const message = 'Algo falló, y puede que la reserva ya exista. Vuelve a enviar la misma compra: no se hará dos veces.';
    return { ok: false, code: result.code, message, fate: 'lost' };
  },

  /** Goes on with the payment that is open, if there is one. The same notice can be given again: it is applied once. */
  async pay({ raffle_id, order_id }) {
    const [orders, raffle] = await Promise.all([fetchOrders(raffle_id), fetchPublished(raffle_id)]);
    if (!orders.ok) return unsent(orders.message);
    if (!raffle.ok) return unsent(raffle.message);
    const order = orders.data.find((one) => one.order_id === order_id);
    if (!order) notFound();
    if (!isLive(order)) {
      readAgain();
      return outcomeOf(order);
    }
    if (!takesPayment(raffle.data, order, new Date())) {
      readAgain();
      return { ok: false, message: NO_PAYMENTS };
    }

    const caller = { trace: order.order_trace_id };
    const ready = await readyToCharge(caller, order);
    const charged = ready.ok ? await approvePayment(caller, ready.reference, order.cash_amount) : ready;
    if (charged.ok) {
      readAgain();
      const { applied, rejection_code } = charged.data;
      return applied ? { ok: true, message: PAID } : { ok: false, code: rejection_code ?? undefined, message: STUCK };
    }
    const { code, message } = charged;
    const isLost = maybeDone(charged);
    const now = (await ordersAfter(raffle_id))?.find((one) => one.order_id === order_id);
    if (!now && !isLost) return { ok: false, code, message };
    if (!now) return ready.ok ? { ok: false, code, message: MAYBE_DONE, fate: 'lost' } : { ok: false, code, message: NOT_CHARGED };
    // Somebody else opening the payment is not a reason not to charge it.
    const isRefused = isLive(now) && !isLost && code !== 'ERR_ORDER_PAYMENT_PENDING';
    if (!isRefused) return { code, ...outcomeOf(now) };
    if (ready.ok) return { ok: false, code, message };
    // The notice of a payment that was open already may still come: only what was done now can be told.
    return { ok: false, code, message: `${message} ${now.purchase_state === 'RESERVED' ? 'No se cobró nada.' : 'Ahora no se envió ningún cobro.'}` };
  },
};

/** The reference to charge. Neither opening the payment nor checking the one that is open goes on if there would be no tickets. */
async function readyToCharge(caller: Caller, { order_id, purchase_state, payment_reference }: Order) {
  if (purchase_state === 'PAYMENT_OPEN' && payment_reference !== null) {
    const checked = await checkPayment(caller, order_id);
    return checked.ok ? { ok: true as const, reference: payment_reference } : checked;
  }
  const opened = await openPayment(caller, order_id);
  return opened.ok ? { ok: true as const, reference: opened.data.provider_reference } : opened;
}

export async function takePurchaseStep(step: PurchaseStep, shown: Shown, formData: FormData): Promise<StepResult> {
  const acting = await actingPerson(formData);
  if (!Object.hasOwn(PURCHASE_STEPS, step)) notFound();
  if (!acting.ok) return unsent(acting.message);

  return PURCHASE_STEPS[step](shown, formData);
}
