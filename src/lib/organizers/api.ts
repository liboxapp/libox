/*
 * HTTP client of the organizers service. Server only: it takes the actor as given, and the
 * browser never talks to the service. An answer that is not a success is a result, never a throw.
 */

const TIMEOUT_MS = 10_000;

/** Nobody knows whether the service did it. */
export const CODE_UNREACHABLE = 'ERR_UNREACHABLE';

const UNREACHABLE = 'El servicio no responde. Vuelve a intentarlo.';
const UNREADABLE = 'El servicio respondió algo que no entendemos. Vuelve a intentarlo.';

export type Person = {
  id: string;
  name: string;
  role: string;
  verified: boolean;
  staff: boolean;
};

export type Organizer = {
  client_id: string;
  display_name: string;
  kind: string;
  market: string;
  status: string;
  kyb_status: string | null;
};

export type Failure = { ok: false; status: number; code: string; message: string };
export type Result<T> = { ok: true; data: T } | Failure;

/** Cents in a string, so that no amount goes through a float. */
export type Money = { amount: string; currency: string };

export type RaffleDraft = {
  client_id: string;
  title: string;
  slug: string;
  target_net: Money;
  ticket_price: Money;
  unclaimed_route: string;
  ends_at: string;
  prize: { category: string; regime: string; title: string; description: string; declared_value: Money };
};

export type RaffleAccounts = {
  raffle_id: string;
  prize_id: string;
  raffle_code: string;
  gross_required: Money;
  libox_fee: Money;
  client_net: Money;
  total_tickets: number;
};

type Call = {
  actor?: string;
  method?: 'GET' | 'POST';
  body?: object;
  /** The service makes one up for a call that has none. */
  trace?: string;
  /** Idempotency key: the database gives back what it already made with it. */
  key?: string;
};

export async function request<T>(path: string, { actor, method = 'GET', body, trace, key }: Call): Promise<Result<T>> {
  const headers = new Headers();
  if (actor) headers.set('X-Libox-Local-Actor', actor);
  if (body) headers.set('Content-Type', 'application/json');
  if (trace) headers.set('X-Trace-Id', trace);
  if (key) headers.set('Idempotency-Key', key);

  let response: Response;
  try {
    response = await fetch(`${process.env.LIBOX_API_URL}/api/v2${path}`, {
      method,
      headers,
      body: body && JSON.stringify(body),
      cache: 'no-store',
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
  } catch {
    return { ok: false, status: 0, code: CODE_UNREACHABLE, message: UNREACHABLE };
  }

  const { status } = response;
  const answer = await response.json().catch(() => null);
  if (response.ok && answer) return { ok: true, data: answer as T };
  if (!response.ok && answer?.error?.message) {
    return { ok: false, status, code: answer.error.code, message: answer.error.message };
  }
  return { ok: false, status, code: 'ERR_UNREADABLE', message: UNREADABLE };
}

const pathOf = (organizerId: string) => `/clients/${encodeURIComponent(organizerId)}`;

export async function fetchPeople(): Promise<Result<Person[]>> {
  const result = await request<{ people: Person[] }>('/local/people', {});
  return result.ok ? { ok: true, data: result.data.people } : result;
}

export async function fetchOrganizers(actor: string): Promise<Result<Organizer[]>> {
  const result = await request<{ clients: Organizer[] }>('/clients', { actor });
  return result.ok ? { ok: true, data: result.data.clients } : result;
}

export function fetchOrganizer(actor: string, id: string) {
  return request<Organizer>(pathOf(id), { actor });
}

export function registerIdentity(actor: string, result: string) {
  return request<{ verified: boolean }>('/local/identity-verifications', {
    actor,
    method: 'POST',
    body: { result },
  });
}

/** The service only takes natural persons from Peru for now. */
export function createOrganizer(actor: string, displayName: string) {
  return request<{ client_id: string }>('/clients', {
    actor,
    method: 'POST',
    body: { kind: 'NATURAL', market: 'PE', display_name: displayName },
  });
}

export function submitKyb(actor: string, id: string) {
  return request<{ status: string }>(`${pathOf(id)}/kyb`, { actor, method: 'POST' });
}

export function approveKyb(actor: string, id: string, reason: string, expiresOn: string) {
  return request<{ status: string }>(`${pathOf(id)}/kyb/decisions`, {
    actor,
    method: 'POST',
    body: { outcome: 'APPROVED', reason, expires_on: expiresOn },
  });
}

export function sendRaffleDraft(actor: string, draft: RaffleDraft) {
  return request<RaffleAccounts & { trace_id: string }>('/raffles', { actor, method: 'POST', body: draft });
}

export function activateOrganizer(actor: string, id: string, reason: string) {
  return request<{ status: string }>(`${pathOf(id)}/activation`, {
    actor,
    method: 'POST',
    body: { reason },
  });
}
