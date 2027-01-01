import { isOverTheLimit } from '@/lib/raffles/raffle';
import { centsOf, limaInstant, limaToday, slugFrom, type DraftFields } from './raffle-draft';

/*
 * What is wrong with what was typed, for each field to say its own, and all at once. The service checks
 * it again and has the last word: it stops at the first thing it finds, and does not say where it is.
 */

/** By the name of the field. */
export type Problems = Partial<Record<string, string>>;

/** The ones of the service, in characters, and in bytes the last one. A test compares them. */
export const LIMITS = {
  maxTitleRunes: 140,
  maxPrizeTitleRunes: 160,
  maxDescriptionRunes: 2000,
  maxSlugBytes: 160,
  maxShopRunes: 120,
  maxURLBytes: 2000,
  maxReasonRunes: 2000,
  maxNameRunes: 120,
  maxTermsBytes: 32 << 10,
};

/** Only what is wrong. `null` when nothing is. */
export function found(checked: Problems): Problems | null {
  const wrong = Object.entries(checked).filter(([, problem]) => problem);
  return wrong.length > 0 ? Object.fromEntries(wrong) : null;
}

/** For the whole form. What is wrong with only one field, that field already says. */
export function summaryOf(problems: Problems): string {
  const all = Object.values(problems);
  return all.length === 1 ? all[0]! : `No se envió: hay ${all.length} campos por corregir.`;
}

/** What the service refuses because of one field. */
const FIELD_OF = new Map([
  ['ERR_RAFFLE_SLUG_TAKEN', 'slug'],
  ['ERR_CLIENT_REASON_REQUIRED', 'reason'],
  ['ERR_RAFFLE_REASON_REQUIRED', 'reason'],
  ['ERR_KYB_EXPIRY_NOT_FUTURE', 'expires_on'],
  ['ERR_PRIZE_VALUATION_INVALID', 'approved_value'],
  ['ERR_ORDER_INSUFFICIENT_INVENTORY', 'quantity'],
  ['ERR_LIMIT_CONCENTRATION', 'quantity'],
  ['ERR_LIMIT_SELF_IMPOSED', 'quantity'],
]);

/** Only if the form that was sent has it: otherwise nobody would say what happened. */
export function refusedField({ code, message }: { code: string; message: string }, sent: FormData): Problems | undefined {
  const field = FIELD_OF.get(code);
  return field !== undefined && sent.has(field) ? { [field]: message } : undefined;
}

const bytesOf = (typed: string) => new TextEncoder().encode(typed).length;

const isBlank = (typed: string) => !/[^\s\p{C}\p{M}]/u.test(typed);

function textProblem(typed: string, max: number, what: string): string | undefined {
  if (isBlank(typed)) return `Escribe ${what}.`;
  return [...typed.trim()].length > max ? `Acorta ${what}: admite hasta ${max} caracteres.` : undefined;
}

function amountProblem(typed: string, what: string): string | undefined {
  if (isBlank(typed)) return `Escribe ${what}.`;
  const cents = centsOf(typed);
  if (cents === null) return 'Escribe el importe en soles, con punto para los céntimos: 1250.50.';
  return BigInt(cents) === BigInt(0) ? 'El importe tiene que ser mayor que cero.' : undefined;
}

/** The least that it admits is for the service to say. */
const reasonProblem = (typed: string) => textProblem(typed, LIMITS.maxReasonRunes, 'el motivo');

export const nameProblems = (typed: string) => found({ display_name: textProblem(typed, LIMITS.maxNameRunes, 'el nombre comercial') });

export function approvalProblems(reason: string, expiresOn: string) {
  return found({ reason: reasonProblem(reason), expires_on: expiresOn ? undefined : 'Escribe la fecha en que vence el expediente.' });
}

export const activationProblems = (reason: string) => found({ reason: reasonProblem(reason) });

export const valueProblems = (value: string, reason: string) =>
  found({ approved_value: amountProblem(value, 'el valor aprobado'), reason: reasonProblem(reason) });

export function termsProblems(content: string) {
  if (isBlank(content)) return found({ content: 'Escribe las bases del sorteo.' });
  return found({ content: bytesOf(content) > LIMITS.maxTermsBytes ? 'Acorta las bases: admiten unos 30,000 caracteres.' : undefined });
}

export function priceProblems(typed: { source_name: string; source_url: string; price: string; captured_on: string }, now: Date) {
  const isPage = /^https?:\/\//i.test(typed.source_url) && URL.canParse(typed.source_url) && bytesOf(typed.source_url) <= LIMITS.maxURLBytes;
  const isLate = typed.captured_on > limaToday(now);
  return found({
    source_name: textProblem(typed.source_name, LIMITS.maxShopRunes, 'el nombre del comercio'),
    source_url: isPage ? undefined : 'Copia la dirección completa de la página, con https://.',
    price: amountProblem(typed.price, 'el precio'),
    captured_on: !typed.captured_on ? 'Escribe el día en que viste el precio.' : isLate ? 'Elige hoy o un día anterior.' : undefined,
  });
}

function slugProblem({ slug, title }: DraftFields): string | undefined {
  const how = 'Escríbela con minúsculas, números y guiones, como en «bicicleta-de-verano».';
  if (!slug) return isBlank(title) || slugFrom(title) ? undefined : `No pudimos sacarla del título. ${how}`;
  if (slug.length > LIMITS.maxSlugBytes) return `Acorta la dirección: admite hasta ${LIMITS.maxSlugBytes} caracteres.`;
  return /^[a-z0-9]+(-[a-z0-9]+)*$/.test(slug) ? undefined : how;
}

function prizeValueProblem(typed: string): string | undefined {
  const problem = amountProblem(typed, 'el valor del premio');
  if (problem) return problem;
  // The service takes it, and the raffle would be left in its valuation without a way out.
  const isOver = isOverTheLimit({ amount: centsOf(typed)!, currency: 'PEN' });
  return isOver ? 'Con un premio de más de S/ 1,000, el sorteo no se podría publicar.' : undefined;
}

function saleEndProblem(typed: string, now: Date): string | undefined {
  const instant = limaInstant(typed);
  if (!instant) return 'Escribe el día y la hora del fin de la venta.';
  return new Date(instant) > now ? undefined : 'Elige un día y una hora que no hayan pasado.';
}

export function draftProblems(typed: DraftFields, now: Date) {
  const isLong = [...typed.prize_description.trim()].length > LIMITS.maxDescriptionRunes;
  return found({
    prize_title: textProblem(typed.prize_title, LIMITS.maxPrizeTitleRunes, 'el nombre del premio'),
    prize_value: prizeValueProblem(typed.prize_value),
    prize_description: isLong ? `Acorta la descripción: admite hasta ${LIMITS.maxDescriptionRunes} caracteres.` : undefined,
    title: textProblem(typed.title, LIMITS.maxTitleRunes, 'el título del sorteo'),
    slug: slugProblem(typed),
    ends_at: saleEndProblem(typed.ends_at, now),
    target_net: amountProblem(typed.target_net, 'lo que quieres recibir'),
    ticket_price: amountProblem(typed.ticket_price, 'el precio del boleto'),
  });
}
