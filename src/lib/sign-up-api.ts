import { createHash } from 'node:crypto';
import { cookies, headers } from 'next/headers';
import { isLocal } from './env';
import { request } from './organizers/api';
import { SIGN_UP_PATH } from './sign-up';

/* The part of the service that creates accounts. Server only, as organizers/api.ts. */

export const WRONG_CODE = 'ERR_AUTH_INVALID_CREDENTIALS';
export const UNDERAGE = 'ERR_IDENTITY_UNDERAGE';
/** The documents on the screen are not the ones in force any more. */
export const DOCUMENTS_CHANGED = ['ERR_LEGAL_NOT_EFFECTIVE', 'ERR_LEGAL_EVIDENCE_MISMATCH', 'ERR_LEGAL_ACCEPTANCE_REQUIRED'];

export type LegalDocument = { code: string; title: string; version: number; document_version_id: string; evidence_hash: string };
export type Requirements = { min_age_years: number; market_timezone: string; documents: LegalDocument[] };

export type NewAccount = {
  email: string;
  phone: string;
  birth_date: string;
  password: string;
  accepted_documents: { document_version_id: string; evidence_hash: string }[];
};

/** Who is on the other side: it goes with what they accept, as proof. */
async function personBehind() {
  const sent = await headers();
  return { 'X-Forwarded-For': sent.get('x-forwarded-for') ?? '', 'User-Agent': sent.get('user-agent') ?? '' };
}

export function fetchRequirements() {
  return request<Requirements>('/auth/register/requirements', { token: null });
}

export async function register(account: NewAccount) {
  return request<{ challenge_id: string }>('/auth/register', { token: null, method: 'POST', body: account, onBehalfOf: await personBehind() });
}

export function verifyContact(challenge: string, code: string) {
  return request<unknown>('/auth/verify-contact', { token: null, method: 'POST', body: { challenge_id: challenge, token: code } });
}

export function resendContact(challenge: string) {
  return request<unknown>('/auth/resend-contact', { token: null, method: 'POST', body: { challenge_id: challenge } });
}

/** Which sign-up this browser is confirming. It opens nothing without the code, and no script has any use for it. */
const SIGN_UP_COOKIE = 'libox_signup';
const HOUR = 60 * 60;

/** Tells one sign-up from another, and not which one it is. */
export const markOf = (challenge: string) => createHash('sha256').update(challenge).digest('hex').slice(0, 12);

/** Anybody can write a cookie. */
export async function pendingSignUp(): Promise<string | undefined> {
  const held = (await cookies()).get(SIGN_UP_COOKIE)?.value;
  return held && /^[\da-f-]{36}$/.test(held) ? held : undefined;
}

export async function holdSignUp(challenge: string): Promise<void> {
  const options = { httpOnly: true, sameSite: 'lax', path: SIGN_UP_PATH, secure: !isLocal(), maxAge: HOUR } as const;
  (await cookies()).set({ name: SIGN_UP_COOKIE, value: challenge, ...options });
}

export async function forgetSignUp(): Promise<void> {
  (await cookies()).delete({ name: SIGN_UP_COOKIE, path: SIGN_UP_PATH });
}
