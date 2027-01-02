export const SECTION_PATH = '/organizadores';

export type Tone = 'neutral' | 'waiting' | 'good' | 'bad';
export type StatusCopy = { text: string; tone: Tone };

const CLIENT_STATUS = new Map<string, StatusCopy>([
  ['PENDING_KYB', { text: 'Pendiente', tone: 'waiting' }],
  ['ACTIVE', { text: 'Activo', tone: 'good' }],
  ['SUSPENDED', { text: 'Suspendido', tone: 'bad' }],
  ['FROZEN', { text: 'Congelado', tone: 'bad' }],
  ['CLOSED', { text: 'Cerrado', tone: 'neutral' }],
]);

const KYB_STATUS = new Map<string, StatusCopy>([
  ['PENDING', { text: 'Pendiente', tone: 'waiting' }],
  ['APPROVED', { text: 'Aprobado', tone: 'good' }],
  ['REJECTED', { text: 'Rechazado', tone: 'bad' }],
  ['EXPIRED', { text: 'Vencido', tone: 'bad' }],
]);

export function clientStatusCopy(status: string): StatusCopy {
  return CLIENT_STATUS.get(status) ?? { text: status, tone: 'neutral' };
}

/** `null` is an organizer that has not submitted its file yet. */
export function kybStatusCopy(status: string | null): StatusCopy {
  if (status === null) return { text: 'Sin presentar', tone: 'neutral' };
  return KYB_STATUS.get(status) ?? { text: status, tone: 'neutral' };
}

const RAFFLE_STATUS = new Map<string, StatusCopy>([
  ['DRAFT', { text: 'Borrador', tone: 'neutral' }],
  ['PENDING_VALUATION', { text: 'En valoración', tone: 'waiting' }],
  ['PENDING_LEGAL', { text: 'En revisión legal', tone: 'waiting' }],
  ['PENDING_APPROVAL', { text: 'Por publicar', tone: 'waiting' }],
  ['SCHEDULED', { text: 'Programado', tone: 'waiting' }],
  ['ACTIVE', { text: 'A la venta', tone: 'good' }],
  ['PAUSED', { text: 'En pausa', tone: 'waiting' }],
  ['MARKET_CLOSED', { text: 'Sin venta ahora', tone: 'waiting' }],
  ['SUSPENDED_MARKET', { text: 'Suspendido', tone: 'bad' }],
  ['SOLD_OUT', { text: 'Agotado', tone: 'good' }],
  ['ENDED_TIME', { text: 'Venta terminada', tone: 'neutral' }],
  ['THRESHOLD_REACHED', { text: 'Mínimo alcanzado', tone: 'good' }],
  ['THRESHOLD_FAILED', { text: 'Mínimo no alcanzado', tone: 'bad' }],
  ['MILESTONE_REACHED', { text: 'Hito alcanzado', tone: 'good' }],
  ['READY_TO_DRAW', { text: 'Por sortear', tone: 'waiting' }],
  ['POOL_FROZEN', { text: 'Participantes cerrados', tone: 'waiting' }],
  ['DRAW_EXECUTED', { text: 'Sorteado', tone: 'good' }],
  ['IN_RESOLUTION', { text: 'En resolución', tone: 'waiting' }],
  ['DELIVERY_ATTESTED', { text: 'Premio entregado', tone: 'good' }],
  ['SETTLED', { text: 'Liquidado', tone: 'good' }],
  ['CLOSED', { text: 'Cerrado', tone: 'neutral' }],
  ['CANCELLED', { text: 'Cancelado', tone: 'bad' }],
  ['REJECTED', { text: 'Rechazado', tone: 'bad' }],
]);

export function raffleStatusCopy(status: string): StatusCopy {
  return RAFFLE_STATUS.get(status) ?? { text: status, tone: 'neutral' };
}

/** A new account has no role yet. */
export function personLabel({ name, role }: { name: string; role: string }): string {
  return role ? `${name} · ${role}` : name;
}

/** The page of a raffle, whoever acts. */
export function rafflePage(id: string): string {
  return `${SECTION_PATH}/sorteos/${encodeURIComponent(id)}`;
}

export function purchasePage(id: string): string {
  return `${rafflePage(id)}/comprar`;
}

/** What is for sale, from the first to close or from a cursor. */
export function catalogPage(cursor?: string): string {
  return `/${cursor ? `?desde=${encodeURIComponent(cursor)}` : ''}#sorteos`;
}

/** The page of a raffle for anybody. */
export function publicPage(slug: string): string {
  return `/sorteos/${encodeURIComponent(slug)}`;
}

/** What the person who acts has bought, from the last raffle or from a cursor. */
export function ticketsPage(cursor?: string): string {
  return `${SECTION_PATH}/boletos${cursor ? `?desde=${encodeURIComponent(cursor)}` : ''}`;
}

/** What waits for a review, from the first to get there or from a cursor. */
export function reviewPage(cursor?: string): string {
  return `${SECTION_PATH}/revision${cursor ? `?desde=${encodeURIComponent(cursor)}` : ''}`;
}

/** The raffles in the page of their organizer, from the last one or from a cursor. */
export function organizerRaffles(organizer: string, cursor?: string): string {
  const page = cursor ? `?sorteos=${encodeURIComponent(cursor)}` : '';
  return `${SECTION_PATH}/${encodeURIComponent(organizer)}${page}#sorteos`;
}

export type StepId = 'signup' | 'submit' | 'approve' | 'activate';
export type PathStep<Id extends string> = { id: Id; label: string; state: 'done' | 'current' | 'todo' };

/** The four steps to «Activo». Only a pending organizer has a step in progress. */
export function organizerPath(status: string, kybStatus: string | null): PathStep<StepId>[] {
  const steps: { id: StepId; label: string; done: boolean }[] = [
    { id: 'signup', label: 'Alta', done: true },
    { id: 'submit', label: 'Expediente presentado', done: kybStatus !== null },
    { id: 'approve', label: 'Expediente aprobado', done: kybStatus === 'APPROVED' },
    { id: 'activate', label: 'Activo', done: status === 'ACTIVE' },
  ];
  const current = status === 'PENDING_KYB' ? steps.find((step) => !step.done) : undefined;
  return steps.map(({ id, label, done }) => ({
    id,
    label,
    state: done ? 'done' : id === current?.id ? 'current' : 'todo',
  }));
}

/**
 * Who of the staff may take each step, by the name of their role, and first whoever it is for. It only
 * says what to show: whether they may is for the service to say.
 */
export const STEP_ROLES = { approve: ['Cumplimiento'], activate: ['Riesgo', 'Superadministradora'] };

/** One year from today in Lima, as YYYY-MM-DD. */
export function defaultExpiry(now: Date): string {
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Lima' }).format(now);
  const [year, month, day] = today.split('-');
  const monthAndDay = month === '02' && day === '29' ? '02-28' : `${month}-${day}`;
  return `${Number(year) + 1}-${monthAndDay}`;
}

/** The first day the database accepts: the one after today, which it counts in UTC. */
export function earliestExpiry(now: Date): string {
  const tomorrow = new Date(now);
  tomorrow.setUTCDate(tomorrow.getUTCDate() + 1);
  return tomorrow.toISOString().slice(0, 10);
}

/** `YYYY-MM-DD` as DD/MM/YYYY. */
export function dateLabel(date: string): string {
  return date.split('-').reverse().join('/');
}
