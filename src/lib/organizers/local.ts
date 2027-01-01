import { cache } from 'react';
import { headers } from 'next/headers';
import { notFound, redirect } from 'next/navigation';
import { CODE_NEEDED, fetchSession, PUBLIC_TIMEOUT_MS } from '@/lib/auth';
import { hasTestPeople } from '@/lib/env';
import { ACCESS_UNKNOWN, CODE_PATH, SESSION_OVER, signInPage } from '@/lib/sign-in';
import { CODE_EXPIRED, type Failure, type Person, type Result } from './api';
import { personLabel } from './copy';

export { SECTION_PATH } from './copy';

/** Which page is asked for. The proxy writes it, over whatever the browser sent. */
export const PATH_HEADER = 'x-libox-path';
/** That the session could not be renewed, and not because it is over. The proxy writes it too. */
export const RENEWAL_HEADER = 'x-libox-renewal';

/** A page of another site can point its own name at this machine. Its Host gives it away. */
async function askedAsLocalhost(): Promise<boolean> {
  const host = (await headers()).get('host') ?? '';
  return /^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/.test(host);
}

/** All of this is for the local environment only, and the sandbox, which is one behind a door. */
export async function refuseOutsideLocal(): Promise<void> {
  if (!hasTestPeople() || !(await askedAsLocalhost())) notFound();
}

/** A token that nobody could renew ends, and the session may go on. */
export async function orUnknown(failure: Failure): Promise<Failure> {
  const isUnknown = failure.code === CODE_EXPIRED && (await headers()).has(RENEWAL_HEADER);
  return isUnknown ? { ok: false, status: 503, code: 'ERR_AUTH_UNAVAILABLE', message: ACCESS_UNKNOWN } : failure;
}

/** The layout and the page of one request share a single read. */
export const loadSession = cache(async (): Promise<Result<Person>> => {
  const session = await fetchSession();
  return session.ok ? session : orUnknown(session);
});

/** Who is signed in. Whoever is not goes to do it, and comes back to the page. */
export async function currentPerson(): Promise<Result<{ person: Person }>> {
  await refuseOutsideLocal();
  const session = await loadSession();
  if (session.ok) return { ok: true, data: { person: session.data } };
  if (session.status !== 401) return session;
  const back = (await headers()).get(PATH_HEADER) ?? '';
  redirect(session.code === CODE_NEEDED ? signInPage(back, CODE_PATH) : signInPage(back));
}

/** Who is signed in, for a page that anybody reads: it sends nobody to sign in, and does not wait long. */
export async function visitor(): Promise<Person | null> {
  if (!hasTestPeople() || !(await askedAsLocalhost())) return null;
  const session = await fetchSession(PUBLIC_TIMEOUT_MS);
  return session.ok ? session.data : null;
}

export function text(formData: FormData, name: string): string {
  const value = formData.get(name);
  return typeof value === 'string' ? value : '';
}

/**
 * All the tabs share the session. A form sent from a tab that still shows somebody else is refused.
 * The page is not read again then, nor when the session is over: it would take away both the answer
 * and what was typed.
 */
export async function actingPerson(
  formData: FormData,
): Promise<{ ok: true; person: Person } | { ok: false; message: string }> {
  await refuseOutsideLocal();
  const session = await loadSession();
  if (!session.ok) return { ok: false, message: session.status === 401 ? SESSION_OVER : session.message };
  const person = session.data;
  if (text(formData, 'actor') === person.id) return { ok: true, person };
  return {
    ok: false,
    message: `Esta página ya no está al día: ahora actúa ${personLabel(person)}. Este envío no se hizo. Recárgala para seguir.`,
  };
}
