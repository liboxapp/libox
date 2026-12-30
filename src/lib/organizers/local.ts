import { cache } from 'react';
import { headers } from 'next/headers';
import { notFound, redirect } from 'next/navigation';
import { CODE_NEEDED, fetchSession } from '@/lib/auth';
import { isLocal } from '@/lib/env';
import { CODE_PATH, returnPath, SESSION_OVER, signInPage } from '@/lib/sign-in';
import type { Person, Result } from './api';
import { personLabel } from './copy';

export { SECTION_PATH } from './copy';

/** Which page is asked for. The proxy writes it, over whatever the browser sent. */
export const PATH_HEADER = 'x-libox-path';

/** A page of another site can point its own name at this machine. Its Host gives it away. */
async function askedAsLocalhost(): Promise<boolean> {
  const host = (await headers()).get('host') ?? '';
  return /^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/.test(host);
}

/** All of this is for the local environment only, for now. */
export async function refuseOutsideLocal(): Promise<void> {
  if (!isLocal() || !(await askedAsLocalhost())) notFound();
}

/** The layout and the page of one request share a single read. */
const loadSession = cache(fetchSession);

/** Who is signed in. Whoever is not goes to do it, and comes back to the page. */
export async function currentPerson(): Promise<Result<{ person: Person }>> {
  await refuseOutsideLocal();
  const session = await loadSession();
  if (session.ok) return { ok: true, data: { person: session.data } };
  if (session.status !== 401) return session;
  const back = returnPath((await headers()).get(PATH_HEADER) ?? '');
  redirect(session.code === CODE_NEEDED ? signInPage(back, CODE_PATH) : signInPage(back));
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
    message: `Esta página ya no está al día: ahora actúa ${personLabel(person)}. No se hizo nada. Recárgala para seguir.`,
  };
}
