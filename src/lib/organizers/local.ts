import { cache } from 'react';
import { cookies, headers } from 'next/headers';
import { notFound } from 'next/navigation';
import { fetchPeople, type Person, type Result } from './api';

export const SECTION_PATH = '/organizadores';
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
