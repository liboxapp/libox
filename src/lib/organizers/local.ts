import { cache } from 'react';
import { cookies, headers } from 'next/headers';
import { notFound } from 'next/navigation';
import { fetchPeople, type Person, type Result } from './api';
import { personLabel } from './copy';

export { SECTION_PATH } from './copy';

export const ACTOR_COOKIE = 'libox_local_actor';

/** Read on every request: the build runs without the variable. */
export function isLocal(): boolean {
  return process.env.LIBOX_ENV === 'local' && !process.env.VERCEL;
}

/** A page of another site can point its own name at this machine. Its Host gives it away. */
async function askedAsLocalhost(): Promise<boolean> {
  const host = (await headers()).get('host') ?? '';
  return /^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/.test(host);
}

/** The layout and the page of one request share a single read. */
const loadPeople = cache(fetchPeople);

/**
 * Who acts: the person in the cookie or, without one that is known, the first of the staff, who
 * sees every organizer from the start.
 * There is no person outside the local environment, so whatever asks for one ends in a 404.
 */
export async function currentPerson(): Promise<Result<{ person: Person; people: Person[] }>> {
  if (!isLocal() || !(await askedAsLocalhost())) notFound();
  const id = (await cookies()).get(ACTOR_COOKIE)?.value;
  const people = await loadPeople();
  if (!people.ok) return people;
  const person =
    people.data.find((candidate) => candidate.id === id) ??
    people.data.find((candidate) => candidate.staff) ??
    people.data[0];
  return { ok: true, data: { person, people: people.data } };
}

export function text(formData: FormData, name: string): string {
  const value = formData.get(name);
  return typeof value === 'string' ? value : '';
}

/**
 * Who acts is the person of the cookie, which all the tabs share. A form sent from a tab that still
 * shows somebody else is refused. The page is not read again then: it would bring the other person
 * in, and take away both the answer and what was typed.
 */
export async function actingPerson(
  formData: FormData,
): Promise<{ ok: true; person: Person } | { ok: false; message: string }> {
  const current = await currentPerson();
  if (!current.ok) return { ok: false, message: current.message };
  const { person } = current.data;
  if (text(formData, 'actor') === person.id) return { ok: true, person };
  return {
    ok: false,
    message: `Esta página ya no está al día: ahora actúa ${personLabel(person)}. No se hizo nada. Recárgala para seguir.`,
  };
}
