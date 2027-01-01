import { accessToken } from '@/lib/session';

/*
 * HTTP client of the service. Server only: the browser never talks to it. Every call goes out as
 * whoever is signed in. An answer that is not a success is a result, never a throw.
 */

const TIMEOUT_MS = 10_000;

/** Nobody knows whether the service did it. */
export const CODE_UNREACHABLE = 'ERR_UNREACHABLE';

export const CODE_EXPIRED = 'ERR_AUTH_TOKEN_EXPIRED';

const SIGNED_OUT: Failure = {
  ok: false,
  status: 401,
  code: CODE_EXPIRED,
  message: 'La sesión expiró. Ingresa nuevamente.',
};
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

type Call = {
  /** The one of the session, unless told otherwise. `null` is for what is open to anybody. */
  token?: string | null;
  method?: 'GET' | 'POST';
  body?: object;
  /** The service makes one up for a call that has none. */
  trace?: string;
  /** Idempotency key: the database gives back what it already made with it. */
  key?: string;
  /** For an answer that a page can do without. */
  timeout?: number;
  /** The headers that say who the web calls for, where the service has to know. */
  onBehalfOf?: Record<string, string>;
};

export async function request<T>(path: string, { token, method = 'GET', body, trace, key, timeout = TIMEOUT_MS, onBehalfOf }: Call): Promise<Result<T>> {
  const bearer = token === undefined ? await accessToken() : token;
  if (bearer === undefined) return SIGNED_OUT;
  const headers = new Headers(onBehalfOf);
  if (bearer) headers.set('Authorization', `Bearer ${bearer}`);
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
      signal: AbortSignal.timeout(timeout),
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

export async function fetchOrganizers(): Promise<Result<Organizer[]>> {
  const result = await request<{ clients: Organizer[] }>('/clients', {});
  return result.ok ? { ok: true, data: result.data.clients } : result;
}

export function fetchOrganizer(id: string) {
  return request<Organizer>(pathOf(id), {});
}

export function registerIdentity(result: string) {
  return request<{ verified: boolean }>('/local/identity-verifications', {
    method: 'POST',
    body: { result },
  });
}

/** The service only takes natural persons from Peru for now. */
export function createOrganizer(displayName: string) {
  return request<{ client_id: string }>('/clients', {
    method: 'POST',
    body: { kind: 'NATURAL', market: 'PE', display_name: displayName },
  });
}

export function submitKyb(id: string) {
  return request<{ status: string }>(`${pathOf(id)}/kyb`, { method: 'POST' });
}

export function approveKyb(id: string, reason: string, expiresOn: string) {
  return request<{ status: string }>(`${pathOf(id)}/kyb/decisions`, {
    method: 'POST',
    body: { outcome: 'APPROVED', reason, expires_on: expiresOn },
  });
}

export function sendRaffleDraft(draft: RaffleDraft) {
  return request<{ raffle_id: string }>('/raffles', { method: 'POST', body: draft });
}

export function activateOrganizer(id: string, reason: string) {
  return request<{ status: string }>(`${pathOf(id)}/activation`, {
    method: 'POST',
    body: { reason },
  });
}
