import { formatPEN } from '@/lib/format';
import type { Money } from './api';

/* What a person types for a raffle, and what the service takes. Nothing here works out money. */

export const DRAFT_FIELDS = [
  'title',
  'slug',
  'prize_title',
  'prize_description',
  'prize_value',
  'regime',
  'target_net',
  'ticket_price',
  'ends_at',
  'unclaimed_route',
] as const;

export type DraftFields = Record<(typeof DRAFT_FIELDS)[number], string>;

const MAX_SLUG = 160;
const SOLES = /^(\d+|\d{1,3}(?:,\d{3})+)(?:\.(\d{1,2}))?$/;

/**
 * An amount in soles, as it is written in Peru, in cents. `null` if it can be read in two ways, as
 * «1.000», or is not an amount. The digits are only moved: an amount never goes through a float.
 */
export function centsOf(text: string): string | null {
  const [, soles, cents = ''] = SOLES.exec(text.trim()) ?? [];
  if (!soles) return null;
  return `${soles.replaceAll(',', '')}${cents.padEnd(2, '0')}`.replace(/^0+(?=\d)/, '');
}

export function solesOf({ amount }: Money): string {
  return formatPEN(Number(amount));
}

/** An amount as a person would type it, for a field. The digits are only moved, as in `centsOf`. */
export function typedSoles({ amount }: Money): string {
  return amount.padStart(3, '0').replace(/\d{2}$/, '.$&');
}

/** An instant, as the hour of the day in Lima. */
export function limaTime(instant: string): string {
  return new Date(instant).toLocaleTimeString('en-GB', { timeZone: 'America/Lima', hour: '2-digit', minute: '2-digit' });
}

/** An instant, as the day and the hour in Lima. */
export function limaDateTime(instant: string): string {
  const day = new Date(instant).toLocaleDateString('es-PE', { timeZone: 'America/Lima', day: 'numeric', month: 'long' });
  return `${day} a las ${limaTime(instant)}`;
}

/** Today in Lima, as YYYY-MM-DD. */
export function limaToday(now: Date): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Lima' }).format(now);
}

/** The address of a raffle, from its title. Empty if the title has nothing to make it with. */
export function slugFrom(title: string): string {
  return title
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .slice(0, MAX_SLUG)
    .replace(/^-+|-+$/g, '');
}

/** What a `datetime-local` gives, as an instant. Peru has no summer time. */
export function limaInstant(text: string): string | null {
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(text)) return null;
  const parsed = new Date(`${text}:00Z`);
  const isReal = !Number.isNaN(parsed.getTime()) && parsed.toISOString().startsWith(text);
  return isReal ? `${text}:00-05:00` : null;
}

/** Two weeks from today in Lima, at eight in the evening, for a `datetime-local`. */
export function defaultSaleEnd(now: Date): string {
  const end = new Date(`${limaToday(now)}T00:00:00Z`);
  end.setUTCDate(end.getUTCDate() + 14);
  return `${end.toISOString().slice(0, 10)}T20:00`;
}
