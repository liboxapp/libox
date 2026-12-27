import { request, type Failure, type Money } from '@/lib/organizers/api';
import type { Minimum, RaffleStatus } from './raffle';

/* The service, from the terms of a raffle to its first paid ticket. Server only, as organizers/api.ts. */

/** Who asks, and the trace of the raffle or of the purchase it is for. */
export type Caller = { actor: string; trace?: string };
type Moved = { status: RaffleStatus };

/**
 * Nobody knows whether it was done: only a 4xx says that it was not. A suspended market does too,
 * although it comes as a 503. A success that cannot be read is also a failure here.
 */
export function maybeDone({ code, status }: Failure): boolean {
  return (status < 400 || status >= 500) && code !== 'ERR_MARKET_SUSPENDED';
}

const post = <T>(caller: Caller, path: string, body?: object, key?: string) =>
  request<T>(path, { ...caller, method: 'POST', body, key });
const id = encodeURIComponent;

export function sendTerms(caller: Caller, raffle: string, content: string, template: string) {
  return post<unknown>(caller, `/raffles/${id(raffle)}/terms`, { content, template_version_id: template });
}

export function acceptDocument(
  caller: Caller,
  document: { document_version_id: string; evidence_hash: string; client_id?: string; scope_raffle_id?: string },
) {
  return post<unknown>(caller, '/legal/acceptances', document);
}

export function submitRaffle(caller: Caller, raffle: string) {
  return post<Moved>(caller, `/raffles/${id(raffle)}/submit`, {});
}

export function openValuation(caller: Caller, prize: string) {
  return post<{ valuation_id: string; band: string }>(caller, `/prizes/${id(prize)}/valuations`);
}

export function addReference(
  caller: Caller,
  valuation: string,
  reference: { source_name: string; source_url: string; price: Money; captured_on: string },
) {
  return post<{ reference_id: string }>(caller, `/valuations/${id(valuation)}/references`, reference);
}

export function approveValue(caller: Caller, valuation: string, value: Money, reason: string) {
  return post<{ outcome: string; minimum: Minimum | null }>(caller, `/valuations/${id(valuation)}/decisions`, {
    outcome: 'APPROVED',
    approved_value: value,
    reason,
  });
}

export function passGate(caller: Caller, raffle: string, gate: 'valuation-gate' | 'legal-gate') {
  return post<Moved>(caller, `/raffles/${id(raffle)}/${gate}/decisions`, { outcome: 'PASSED' });
}

export function publishRaffle(caller: Caller, raffle: string, terms?: string, minimum?: Minimum | null) {
  return post<Moved>(caller, `/raffles/${id(raffle)}/moderation/decisions`, {
    outcome: 'APPROVE_IMMEDIATE',
    terms,
    minimum,
  });
}

export function createOrder(caller: Caller, key: string, raffle: string, quantity: number) {
  return post<{ order_id: string; quantity: number; cash_amount: Money; reserved_until: string | null }>(
    caller,
    '/orders',
    { raffle_id: raffle, quantity },
    key,
  );
}

export function openPayment(caller: Caller, order: string) {
  return post<{ provider_reference: string }>(caller, `/local/orders/${id(order)}/payments`);
}

/** Plays the provider, which does not exist in local. */
export function approvePayment(caller: Caller, reference: string, amount: Money) {
  return post<{ applied: boolean; rejection_code: string | null; ticket_ids: string[] }>(caller, '/local/payment-approvals', {
    provider_reference: reference,
    amount,
  });
}
