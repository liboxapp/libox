import { request, type Person, type Result } from './organizers/api';
import { accessToken, forgetSession, type Grant } from './session';

/* The part of the service that signs people in. Server only, as organizers/api.ts. */

export const CODE_NEEDED = 'ERR_AUTH_MFA_REQUIRED';
export const WRONG_CREDENTIALS = 'ERR_AUTH_INVALID_CREDENTIALS';

/** What everybody signs in with in local, where nothing is real. */
export type TestAccounts = {
  people: { name: string; role: string; email: string; staff: boolean }[];
  password: string;
  code: string;
};

export function fetchTestAccounts() {
  return request<TestAccounts>('/local/people', { token: null });
}

export function requestSession(email: string, password: string) {
  return request<Grant>('/auth/login', { token: null, method: 'POST', body: { email, password } });
}

/** Every page waits for it. */
const RENEWAL_TIMEOUT_MS = 5000;
/** What is public can do without knowing who reads it, and waits less for each call about that. */
export const PUBLIC_TIMEOUT_MS = 2000;

/** The old token, good or not, tells the service which session to close if this one was used twice. */
export function renewSession(refresh: string, access: string | undefined, timeout = RENEWAL_TIMEOUT_MS) {
  return request<Grant>('/auth/refresh', {
    token: access ?? null, method: 'POST', body: { refresh_token: refresh }, timeout,
  });
}

export async function fetchSession(timeout?: number): Promise<Result<Person>> {
  const session = await request<{ user_id: string } & Omit<Person, 'id'>>('/auth/session', { timeout });
  if (!session.ok) return session;
  const { user_id: id, name, role, staff, verified } = session.data;
  return { ok: true, data: { id, name, role, staff, verified } };
}

export function fetchFactors() {
  return request<{ items: { factor_id: string; status: string }[] }>('/auth/mfa/factors', {});
}

export function sendCode(factor: string, code: string) {
  return request<Grant>('/auth/mfa/challenge', { method: 'POST', body: { factor_id: factor, code } });
}

export function closeSession() {
  return request<unknown>('/auth/sessions/revoke', { method: 'POST', body: { scope: 'CURRENT' } });
}

/** If the service does not answer, its session is over by itself when nobody uses it. */
export async function leaveSession(): Promise<void> {
  if (await accessToken()) await closeSession();
  await forgetSession();
}
