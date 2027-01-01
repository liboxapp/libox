import { formatCount } from '@/lib/format';
import type { Money } from '@/lib/organizers/api';
import type { PathStep } from '@/lib/organizers/copy';
import type { Problems } from '@/lib/organizers/problems';
import { centsOf } from '@/lib/organizers/raffle-draft';

/*
 * A raffle and a purchase as the service reads them, and what comes next. The database checks again
 * everything that goes back to it.
 */

export type Minimum = { tickets: number; amount: Money };
export type Reference = {
  reference_id: string;
  source_name: string;
  source_url: string;
  price: Money;
  captured_on: string;
  /** `LIBOX` or `CLIENT`: the organizer can bring prices too. */
  author_party: string;
};

export type Valuation = {
  valuation_id: string;
  band: string;
  outcome: string;
  /** How far the value is from the prices. Without it nobody has decided yet. */
  deviation_bp: number | null;
  approved_value: Money | null;
  references: Reference[];
};

/** What the service gives of a raffle to those who manage it. */
export type Management = {
  raffle_id: string;
  raffle_code: string;
  /** One for the whole raffle: its steps go with it. */
  raffle_trace_id: string;
  client_id: string;
  title: string;
  status: string;
  ticket_price: Money;
  total_tickets: number;
  gross_required: Money;
  libox_fee: Money;
  client_net: Money;
  ends_at: string;
  published_at: string | null;
  prize: { prize_id: string; title: string; description: string; declared_value: Money };
  valuation_id: string | null;
  affidavit_accepted: boolean;
  /** Byte for byte as they were sent: publishing compares them. */
  terms: { content: string } | null;
  minimum: Minimum | null;
};

/** `valuation` is also null for whoever may read the raffle and not its valuation. */
export type Raffle = Management & { valuation: Valuation | null };

export type RaffleSummary = {
  raffle_id: string;
  title: string;
  status: string;
  published_at: string | null;
  total_tickets: number;
  tickets_sold: number;
};

/** A raffle in a step of its review. */
export type WaitingRaffle = {
  raffle_id: string;
  title: string;
  status: string;
  client_name: string;
  /** When it got to the step. */
  waiting_since: string;
};

/** A raffle for sale, as the catalog has it. */
export type CatalogRaffle = {
  raffle_id: string;
  slug: string;
  title: string;
  status: string;
  ticket_price: Money;
  ends_at: string;
  prize: { title: string; approved_value: Money | null } | null;
  total_tickets: number;
  tickets_sold: number;
  /** By its trade name. `null` when it has none: the legal one is not public. */
  organizer: { display_name: string } | null;
};

/** A raffle as anybody may read it, once it is published. */
export type PublishedRaffle = CatalogRaffle & {
  raffle_code: string;
  /** By its status, its hour and its market, as the database tells. There may be no tickets left. */
  sale_open: boolean;
  /** Paying a reservation in force would give its tickets, by the status of the raffle and its market. */
  payment_open: boolean;
  market_open: boolean;
  prize: { description: string | null } | null;
  terms: { content: string; content_hash: string } | null;
  /** To reserve now. `null` when its tickets are not paid for. */
  tickets_available: number | null;
  /** Below it the raffle is cancelled. */
  minimum_tickets: number | null;
  minimum_reached: boolean | null;
  claim_sla_days: number;
  delivery_sla_days: number;
  /** When nobody claims the prize: `REDRAW` or `CANCEL`. */
  unclaimed_route: string;
  /** `WINNER` or `CLIENT`, the organizer. */
  shipping_paid_by: string;
};

export type Order = {
  order_id: string;
  quantity: number;
  status: string;
  /** Where the purchase is. `RESERVED` and `PAYMENT_OPEN` are not over: see `takesPayment`. */
  purchase_state: string;
  cash_amount: Money;
  reserved_until: string | null;
  /** The one that was sent when reserving. */
  order_trace_id: string;
  /** Of the last payment, also when it was rejected: only the one of `PAYMENT_OPEN` can be charged. */
  payment_reference: string | null;
  payment_status: string | null;
  /** Of the tickets in force, or of the first ones when there are too many. */
  ticket_numbers: number[];
  tickets_in_force: number;
};

/** A document that a person has to accept before doing something. */
export type PendingDocument = {
  document_code: string;
  title: string;
  version_id: string | null;
  body_hash: string | null;
  reason: string;
};

/** What a person has in one raffle. */
export type Holding = {
  raffle_id: string;
  raffle_code: string;
  title: string;
  status: string;
  ends_at: string;
  own_tickets: number;
  own_tickets_in_force: number;
  /** The first ones, when there are too many. */
  tickets: { ticket_id: string; ticket_number: number; status: string }[];
};

/** What waits to be done. The valuation takes two: approving the value and letting the raffle through. */
const STAGES = ['terms', 'affidavit', 'submit', 'valuation', 'valuation_gate', 'legal', 'publish'] as const;
export type Stage = (typeof STAGES)[number];
/** What a person sends. Within the valuation, a price or the decision. */
export type RaffleStep = Exclude<Stage, 'valuation'> | 'reference' | 'decision';

/** Kept before the order is sent, and until there is an answer: the same key never makes two orders. */
export type Attempt = { key: string; trace: string; quantity: string };

/** `lost`: nobody knows whether it was done. `unsent`: it never went out. Otherwise there is an answer. */
export type Fate = 'lost' | 'unsent';

export type StepResult = { ok: boolean; message: string; code?: string; fate?: Fate; problems?: Problems };

/** The most that the box takes. Whether there are so many is for the database to say. */
export const isQuantity = (typed: string) => /^[1-9]\d{0,5}$/.test(typed);

/** The attempt to keep once `now` was sent, when `before` was waiting for an answer. */
export function attemptAfter<A, B>(fate: Fate | undefined, now: A, before: B): A | NonNullable<B> | null {
  if (fate === 'lost') return now;
  return fate === 'unsent' ? (before ?? null) : null;
}

/** For a step that can be sent again as it was. */
export const MAYBE_DONE = 'Algo falló, y puede que ya esté hecho. Vuelve a enviarlo: no se hará dos veces.';

export const ALREADY_DONE = 'El paso ya consta como hecho.';

/** The database gives the same raffle back to the same request, and refuses another with its address. */
export const MAYBE_CREATED =
  'Algo falló, y puede que el sorteo ya exista. Vuelve a enviarlo sin cambiar nada.';

/** The only band that the service can approve. */
export const BAND_APPROVABLE = 'V1';
export const OVER_THE_LIMIT = 'Este premio vale más de S/ 1,000 y hoy no se puede aprobar. Hay que crear otro sorteo.';

/** The most that the band takes, in cents. */
const BAND_LIMIT = BigInt(100_000);
export const isOverTheLimit = ({ amount }: Money): boolean => BigInt(amount) > BAND_LIMIT;

/** Why a value that was measured is not approved, if it is not. */
export function whyNotApproved(outcome: string): string | null {
  switch (outcome) {
    case 'APPROVED':
      return null;
    case 'PENDING':
      return 'El valor se aleja de los precios encontrados y pide otra firma, que todavía no se puede dar aquí. Hay que crear otro sorteo.';
    case 'AUTO_REJECTED':
      return 'La valoración se rechazó: el valor se aleja demasiado de los precios encontrados. Hay que crear otro sorteo.';
    default:
      return 'El valor del premio no se aprobó. Hay que crear otro sorteo.';
  }
}

/** `null` also for a raffle that left the path. */
export function currentStep({ status, terms, affidavit_accepted, valuation }: Raffle): Stage | null {
  switch (status) {
    case 'DRAFT':
      if (!terms) return 'terms';
      return affidavit_accepted ? 'submit' : 'affidavit';
    case 'PENDING_VALUATION':
      return valuation?.outcome === 'APPROVED' ? 'valuation_gate' : 'valuation';
    case 'PENDING_LEGAL':
      return 'legal';
    case 'PENDING_APPROVAL':
      return 'publish';
    default:
      return null;
  }
}

/** Why this raffle cannot go on, if it cannot. */
export function deadEnd(raffle: Raffle): string | null {
  const { valuation, published_at } = raffle;
  if (published_at) return null;
  if (currentStep(raffle) === null) return 'Desde aquí, este sorteo ya no puede seguir.';
  if (!valuation) return null;
  if (valuation.band !== BAND_APPROVABLE) return OVER_THE_LIMIT;
  const isOpen = valuation.outcome === 'PENDING' && valuation.deviation_bp === null;
  return isOpen ? null : whyNotApproved(valuation.outcome);
}

/** The browser writes the lines of a form with CRLF. What goes out has them as they were typed. */
export const termsOf = (content: string) => content.replaceAll('\r\n', '\n');

const isOfLibox = ({ author_party }: Reference) => author_party === 'LIBOX';

/** Two shops at least. The database says whether they are different and recent enough. */
export const enoughPrices = (references: Reference[]) => references.filter(isOfLibox).length >= 2;

/** The fields of a form, as they were sent. */
export type Sent = Partial<Record<string, string>>;

function isSamePrice(reference: Reference, sent: Sent) {
  return (
    isOfLibox(reference) &&
    reference.price.amount === centsOf(sent.price ?? '') &&
    (['source_name', 'source_url', 'captured_on'] as const).every((field) => reference[field] === sent[field]?.trim())
  );
}

/** Whether what was sent is in the raffle that was read after it. */
export function isDone(step: RaffleStep, raffle: Raffle, sent: Sent): boolean {
  switch (step) {
    case 'terms':
      return raffle.terms?.content === termsOf(sent.content ?? '');
    case 'affidavit':
      return raffle.affidavit_accepted;
    case 'reference':
      return raffle.valuation?.references.some((reference) => isSamePrice(reference, sent)) ?? false;
    case 'decision': {
      // An approval for another amount is not the one that was sent.
      const { outcome, approved_value } = raffle.valuation ?? {};
      return outcome === 'APPROVED' && approved_value?.amount === centsOf(sent.approved_value ?? '');
    }
    default: {
      const current = currentStep(raffle);
      if (current === null) return raffle.published_at !== null;
      return STAGES.indexOf(current) > STAGES.indexOf(step);
    }
  }
}

/** The steps of the staff. The others are for the owner. */
const ROLES: Partial<Record<Stage, string>> = {
  valuation: 'Valoración',
  valuation_gate: 'Valoración',
  legal: 'Legal',
  publish: 'Moderación',
};

export const isForOwner = (stage: Stage) => !(stage in ROLES);

/** Who of the staff takes the step. Whether they may is for the service to say. */
export const whoseTurn = (stage: Stage): string | undefined => ROLES[stage];

function pathOf<Id extends string>(labels: [Id, string][], current: Id | null): PathStep<Id>[] {
  const at = current === null ? labels.length : labels.findIndex(([id]) => id === current);
  return labels.map(([id, label], index) => ({
    id,
    label,
    state: index < at ? 'done' : index === at ? 'current' : 'todo',
  }));
}

export type RafflePathId = 'draft' | Exclude<Stage, 'valuation_gate'>;

export function rafflePath(raffle: Raffle): PathStep<RafflePathId>[] {
  const step = currentStep(raffle);
  const path = pathOf<RafflePathId>(
    [
      ['draft', 'Borrador creado'],
      ['terms', 'Bases'],
      ['affidavit', 'Declaración jurada'],
      ['submit', 'Envío a revisión'],
      ['valuation', 'Valoración del premio'],
      ['legal', 'Revisión legal'],
      ['publish', 'Publicación'],
    ],
    step === 'valuation_gate' ? 'valuation' : step,
  );
  if (step !== null && raffle.status !== 'DRAFT' && !raffle.affidavit_accepted) {
    // The database takes it at any time, and does not publish without it.
    const state = deadEnd(raffle) ? 'todo' : 'current';
    return path.map((one) => (one.id === 'affidavit' ? { ...one, state } : one));
  }
  if (step !== null || raffle.published_at) return path;
  // It left the path before being published, and nobody says where.
  return path.map((one) => (one.id === 'draft' ? one : { ...one, state: 'todo' }));
}

const SELLING = ['ACTIVE', 'THRESHOLD_REACHED'];
/** The sale is over, and what is reserved in time can still be paid. */
const OVER = ['SOLD_OUT', 'ENDED_TIME', 'MILESTONE_REACHED'];

/** Why nothing can be reserved now, or null. All the tickets may be reserved, and some let go later. */
export function whyNotForSale(raffle: PublishedRaffle, now: Date): string | null {
  const status = shownStatus(raffle, now);
  if (status === 'CANCELLED') return 'Este sorteo se canceló.';
  if (status === 'SOLD_OUT') return 'Se vendieron todos los boletos.';
  if (['MARKET_CLOSED', 'SUSPENDED_MARKET'].includes(status) && !raffle.market_open) return 'Por ahora no se venden boletos en ningún sorteo de Libox.';
  if (!raffle.sale_open) return 'Este sorteo no vende boletos ahora.';
  return raffle.tickets_available === 0 ? 'Ahora no queda ningún boleto por reservar. Pueden volver a quedar si vence una reserva.' : null;
}

/**
 * The status to show: the last ticket, the hour and the market end a sale before its own status changes.
 * `MARKET_CLOSED` is of this page alone: the market may be suspended, or not open yet.
 */
export function shownStatus({ status, ends_at, sale_open, market_open, tickets_sold, total_tickets }: PublishedRaffle, now: Date): string {
  if (!SELLING.includes(status)) return status;
  if (!sale_open && (market_open || new Date(ends_at) <= now)) return 'ENDED_TIME';
  if (tickets_sold >= total_tickets) return 'SOLD_OUT';
  return sale_open ? status : 'MARKET_CLOSED';
}

/** What `ends_at` is of the sale, or null when it says nothing: in a pause it moves, and what was cancelled does not reach it. */
export function saleHour(raffle: PublishedRaffle, now: Date): string | null {
  const status = shownStatus(raffle, now);
  if (status === 'ENDED_TIME') return 'La venta cerró';
  return raffle.sale_open && status !== 'SOLD_OUT' ? 'La venta cierra' : null;
}

type Sale = Pick<PublishedRaffle, 'status' | 'ends_at' | 'payment_open'>;

export const isLate = ({ reserved_until }: Order, now: Date) => reserved_until !== null && new Date(reserved_until) <= now;

/**
 * Whether a payment would give its tickets, as far as can be known before trying: the database decides.
 * It takes no payment once the reservation ran out, not even to go on with the one that is open.
 */
export function takesPayment({ status, ends_at, payment_open }: Sale, order: Order, now: Date): boolean {
  if (order.status !== 'PENDING_PAYMENT' || !payment_open || isLate(order, now)) return false;
  const isOver = OVER.includes(status) || new Date(ends_at) <= now;
  return !isOver || order.reserved_until !== null;
}

export const NO_PAYMENTS = 'Pagar ahora no daría los boletos. No se envió nada.';

export const isLive = ({ purchase_state }: Order) => purchase_state === 'RESERVED' || purchase_state === 'PAYMENT_OPEN';
export const isStuck = ({ purchase_state }: Order) => purchase_state === 'CHARGED_WITHOUT_TICKETS';

export const RESERVED = 'Reservaste tus boletos.';
export const PAID = 'Pago recibido. Ya participas en el sorteo.';
export const STUCK = 'El pago entró, pero no se emitieron los boletos. No pagues otra vez.';

export const ticketsText = (quantity: number | string) => `${formatCount(Number(quantity))} ${Number(quantity) === 1 ? 'boleto' : 'boletos'}`;

const wasGivenBack = ({ payment_status }: Order) => payment_status === 'REFUNDED' || payment_status === 'CHARGEBACK';

const CLOSED: Record<string, string> = {
  CANCELLED: 'se canceló',
  REFUNDED: 'se devolvió',
  CHARGEBACK: 'se cerró, porque el cobro se revirtió',
};

/** A dispute that was won leaves the order closed and the money in. */
const closing = ({ status, payment_status }: Order): string | undefined =>
  payment_status === 'CHARGEBACK_REVERSED' ? 'se cerró tras una disputa del cobro, y ya no tiene boletos' : CLOSED[status];

/** What the database has of an order after trying to pay it. */
export function outcomeOf(order: Order): StepResult {
  switch (order.purchase_state) {
    case 'PAID':
      return { ok: true, message: PAID };
    case 'CHARGED_WITHOUT_TICKETS':
      return { ok: false, message: STUCK };
    case 'RESERVATION_EXPIRED':
      return { ok: false, message: wasGivenBack(order) ? 'Tu reserva venció, y lo que pagaste se devolvió.' : 'Tu reserva venció, y no se cobró nada.' };
    case 'CLOSED':
      return { ok: false, message: `Tu compra ${closing(order) ?? 'ya está cerrada'}.` };
    default:
      return { ok: false, message: 'Algo falló, y el pago todavía no consta. Vuelve a intentarlo: no se cobrará dos veces.' };
  }
}

/** How a purchase ended, when it left no tickets and there is nothing else to do with it. */
export function howItEnded(order: Order): string | null {
  const tickets = ticketsText(order.quantity);
  if (order.purchase_state === 'CLOSED') return `Tu compra de ${tickets} ${closing(order) ?? 'se cerró'}.`;
  if (order.purchase_state !== 'RESERVATION_EXPIRED') return null;
  return wasGivenBack(order)
    ? `Tu reserva de ${tickets} venció, y lo que pagaste se devolvió.`
    : `Tu reserva de ${tickets} venció sin pagarse, y no se cobró nada.`;
}

export const TITLE_AFFIDAVIT = 'TITLE_AFFIDAVIT';

type Acceptable = PendingDocument & { version_id: string; body_hash: string };

/** Accepting it is not always what is missing. */
export const canAccept = (document: PendingDocument): document is Acceptable =>
  ['NO_ACEPTADA', 'REACEPTACION_REQUERIDA'].includes(document.reason) && document.version_id !== null && document.body_hash !== null;

export function whyBlocked({ reason, title }: PendingDocument): string {
  switch (reason) {
    case 'SIN_VERSION_VIGENTE':
      return `«${title}» todavía no tiene una versión vigente. Hasta que la tenga no se puede seguir.`;
    case 'CONSENTIMIENTO_REVOCADO':
      return `Revocaste «${title}», y todavía no se puede volver a aceptar desde aquí.`;
    default:
      return `Falta «${title}», y desde aquí no se puede aceptar.`;
  }
}

export type PurchasePathId = 'identity' | 'documents' | 'reserve' | 'pay';
export type PurchaseStep = Exclude<PurchasePathId, 'identity'>;

/** What was reserved can be paid whatever changed since. */
export function purchasePath(known: { verified: boolean; accepted: boolean; reserved: boolean }): PathStep<PurchasePathId>[] {
  const step = () => {
    if (known.reserved) return 'pay';
    if (!known.verified) return 'identity';
    return known.accepted ? 'reserve' : 'documents';
  };
  return pathOf(
    [
      ['identity', 'Identidad'],
      ['documents', 'Documentos'],
      ['reserve', 'Boletos'],
      ['pay', 'Pago'],
    ],
    step(),
  );
}
