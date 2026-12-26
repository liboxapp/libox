'use server';

import { revalidatePath } from 'next/cache';
import { cookies } from 'next/headers';
import { notFound, redirect } from 'next/navigation';
import {
  activateOrganizer,
  approveKyb,
  createOrganizer,
  registerIdentity,
  submitKyb,
  type Result,
} from '@/lib/organizers/api';
import { ACTOR_COOKIE, currentPerson, SECTION_PATH } from '@/lib/organizers/local';

/* Every action starts with `currentPerson()`, which refuses outside the local environment. */

export type IdentityState = { message: string } | null;
export type SignUpState = { message: string; displayName: string } | null;
export type StepState = {
  step: string;
  ok: boolean;
  message: string;
  /** What was last sent in the form of each step, so that a rejection does not erase it. */
  typed: Partial<Record<string, { reason: string; expiresOn: string }>>;
} | null;

const IDENTITY_FAILED =
  'La verificación no pasó. Sin ella no se puede dar de alta un organizador. Vuelve a intentarlo.';

type StepCall = (
  actor: string,
  organizerId: string,
  reason: string,
  expiresOn: string,
) => Promise<Result<unknown>>;

const STEPS = new Map<string, { call: StepCall; done: string }>([
  ['submit', { call: submitKyb, done: 'Presentaste el expediente.' }],
  ['approve', { call: approveKyb, done: 'Aprobaste el expediente.' }],
  ['activate', { call: activateOrganizer, done: 'Activaste al organizador.' }],
]);

function text(formData: FormData, name: string): string {
  const value = formData.get(name);
  return typeof value === 'string' ? value : '';
}

function refresh() {
  revalidatePath(SECTION_PATH, 'layout');
}

export async function chooseActor(personId: string): Promise<void> {
  const current = await currentPerson();
  if (current.ok && current.data.people.some((person) => person.id === personId)) {
    (await cookies()).set(ACTOR_COOKIE, personId, {
      httpOnly: true,
      sameSite: 'lax',
      path: SECTION_PATH,
    });
  }
  refresh();
}

export async function registerIdentityResult(
  _previous: IdentityState,
  formData: FormData,
): Promise<IdentityState> {
  const current = await currentPerson();
  if (!current.ok) return { message: current.message };

  const result = await registerIdentity(current.data.person.id, text(formData, 'result'));
  if (!result.ok) return { message: result.message };
  if (!result.data.verified) return { message: IDENTITY_FAILED };
  refresh();
  return null;
}

export async function signUp(_previous: SignUpState, formData: FormData): Promise<SignUpState> {
  const displayName = text(formData, 'display_name');
  const current = await currentPerson();
  if (!current.ok) return { message: current.message, displayName };

  const result = await createOrganizer(current.data.person.id, displayName);
  if (!result.ok) return { message: result.message, displayName };
  redirect(`${SECTION_PATH}/${result.data.client_id}`);
}

/** Takes one step of the path. Whether the person may take it is for the service to say. */
export async function takeStep(previous: StepState, formData: FormData): Promise<StepState> {
  const step = text(formData, 'step');
  const reason = text(formData, 'reason');
  const expiresOn = text(formData, 'expires_on');
  const current = await currentPerson();
  const taken = STEPS.get(step);
  if (!taken) notFound();

  const result = current.ok
    ? await taken.call(current.data.person.id, text(formData, 'organizer'), reason, expiresOn)
    : current;
  // Also after a rejection: the page shows what the database has.
  refresh();
  return {
    step,
    ok: result.ok,
    message: result.ok ? taken.done : result.message,
    typed: { ...previous?.typed, [step]: { reason, expiresOn } },
  };
}
