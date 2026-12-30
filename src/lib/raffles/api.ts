import { request, type Failure, type Money, type Person, type Result } from '@/lib/organizers/api';
import type {
  CatalogRaffle,
  Holding,
  Management,
  Minimum,
  Order,
  PendingDocument,
  PublishedRaffle,
  Raffle,
  RaffleSummary,
  Valuation,
  WaitingRaffle,
} from './raffle';

/* The service, from the terms of a raffle to its first paid ticket. Server only, as organizers/api.ts. */

/** Who asks, and the trace of the raffle or of the purchase it is for. */
export type Caller = { actor: string; trace?: string };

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

export function fetchManagement(actor: string, raffle: string) {
  return request<Management>(`/raffles/${id(raffle)}/management`, { actor });
}

/** The raffle with its valuation. Whoever may not read the valuation is not told which one it is. */
export async function fetchRaffle(actor: string, raffle: string): Promise<Result<Raffle>> {
  const managed = await fetchManagement(actor, raffle);
  if (!managed.ok) return managed;
  const { valuation_id } = managed.data;
  if (!valuation_id) return { ok: true, data: { ...managed.data, valuation: null } };
  const valuation = await request<Valuation>(`/valuations/${id(valuation_id)}`, { actor });
  return valuation.ok ? { ok: true, data: { ...managed.data, valuation: valuation.data } } : valuation;
}

/** The last ones, or the page that a cursor leads to. */
export function fetchRaffles(actor: string, organizer: string, cursor?: string) {
  const page = cursor === undefined ? '' : `?cursor=${id(cursor)}`;
  return request<{ raffles: RaffleSummary[]; next_cursor: string | null }>(`/clients/${id(organizer)}/raffles${page}`, { actor });
}

/** What waits for a review, the first to get there first, or the page that a cursor leads to. */
export function fetchWaiting(actor: string, cursor?: string) {
  const page = cursor === undefined ? '' : `?cursor=${id(cursor)}`;
  return request<{ items: WaitingRaffle[]; next_cursor: string | null }>(`/staff/raffles/pending${page}`, { actor });
}

/** Whether to lead them to the queue. Only the service knows, and a failure is not a no. */
export async function mayReview({ id: actor, staff }: Person): Promise<boolean> {
  if (!staff) return false;
  const asked = await request('/staff/raffles/pending?limit=1', { actor, timeout: 2_000 });
  return asked.ok || asked.status !== 403;
}

/** What is for sale, the first to close first, or the page that a cursor leads to. Nobody has to say who they are. */
export function fetchCatalog(cursor?: string) {
  const page = cursor === undefined ? '' : `?cursor=${id(cursor)}`;
  return request<{ items: CatalogRaffle[]; next_cursor: string | null }>(`/raffles${page}`, {});
}

/** Any raffle that was published, by its id or by its address. */
export function fetchPublished(raffle: string) {
  return request<PublishedRaffle>(`/raffles/${id(raffle)}`, {});
}

/** Those of a person in a raffle, the last one first. All of them: the one to go on with can be behind others. */
export async function fetchOrders(actor: string, raffle: string): Promise<Result<Order[]>> {
  const orders: Order[] = [];
  let cursor: string | null = null;
  do {
    const after: string = cursor === null ? '' : `&cursor=${id(cursor)}`;
    const page: Result<{ items: Order[]; next_cursor: string | null }> = await request(`/me/orders/${id(raffle)}?limit=100${after}`, { actor });
    if (!page.ok) return page;
    orders.push(...page.data.items);
    cursor = page.data.next_cursor;
  } while (cursor !== null);
  return { ok: true, data: orders };
}

/** The raffles where a person has tickets, or the page that a cursor leads to. */
export function fetchHoldings(actor: string, cursor?: string) {
  const page = cursor === undefined ? '' : `?cursor=${id(cursor)}`;
  return request<{ items: Holding[]; next_cursor: string | null }>(`/me/tickets${page}`, { actor });
}

/** What a person has to accept before doing something with a raffle. */
export async function fetchMissing(actor: string, action: 'PURCHASE' | 'PUBLISH_RAFFLE', raffle: string): Promise<Result<PendingDocument[]>> {
  const gate = await request<{ missing: PendingDocument[] }>(`/legal/gate?action=${action}&raffle_id=${id(raffle)}`, { actor });
  return gate.ok ? { ok: true, data: gate.data.missing } : gate;
}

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
  return post<unknown>(caller, `/raffles/${id(raffle)}/submit`, {});
}

export function openValuation(caller: Caller, prize: string) {
  return post<{ valuation_id: string; band: string }>(caller, `/prizes/${id(prize)}/valuations`);
}

export function addReference(
  caller: Caller,
  valuation: string,
  reference: { source_name: string; source_url: string; price: Money; captured_on: string },
) {
  return post<unknown>(caller, `/valuations/${id(valuation)}/references`, reference);
}

export function approveValue(caller: Caller, valuation: string, value: Money, reason: string) {
  return post<{ outcome: string }>(caller, `/valuations/${id(valuation)}/decisions`, {
    outcome: 'APPROVED',
    approved_value: value,
    reason,
  });
}

export function passGate(caller: Caller, raffle: string, gate: 'valuation-gate' | 'legal-gate') {
  return post<unknown>(caller, `/raffles/${id(raffle)}/${gate}/decisions`, { outcome: 'PASSED' });
}

export function publishRaffle(caller: Caller, raffle: string, terms?: string, minimum?: Minimum | null) {
  return post<unknown>(caller, `/raffles/${id(raffle)}/moderation/decisions`, {
    outcome: 'APPROVE_IMMEDIATE',
    terms,
    minimum,
  });
}

export function createOrder(caller: Caller, key: string, raffle: string, quantity: number) {
  return post<unknown>(caller, '/orders', { raffle_id: raffle, quantity }, key);
}

export function openPayment(caller: Caller, order: string) {
  return post<{ provider_reference: string }>(caller, `/local/orders/${id(order)}/payments`);
}

/** For a payment that is open since a while ago: whether paying it now would still give the tickets. */
export function checkPayment(caller: Caller, order: string) {
  return post<unknown>(caller, `/local/orders/${id(order)}/payment-checks`);
}

/** Plays the provider, which does not exist in local. */
export function approvePayment(caller: Caller, reference: string, amount: Money) {
  return post<{ applied: boolean; rejection_code: string | null }>(caller, '/local/payment-approvals', {
    provider_reference: reference,
    amount,
  });
}
