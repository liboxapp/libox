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
  type Person,
  type Result,
} from '@/lib/organizers/api';
import { personLabel } from '@/lib/organizers/copy';
import { ACTOR_COOKIE, currentPerson, SECTION_PATH } from '@/lib/organizers/local';

/* Every action starts by asking who acts, which refuses outside the local environment. */

export type IdentityState = { ok: boolean; message: string } | null;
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

/**
 * Who acts is the person of the cookie, which all the tabs share. A form sent from a tab that still
 * shows somebody else is refused. The page is not read again then: it would bring the other person
 * in, and take away both the answer and what was typed.
 */
async function actingPerson(
  formData: FormData,
): Promise<{ ok: true; person: Person } | { ok: false; message: string }> {
  const current = await currentPerson();
  if (!current.ok) return { ok: false, message: current.message };
  const { person } = current.data;
  if (text(formData, 'actor') === person.id) return { ok: true, person };
  return {
    ok: false,
    message: `Quien actúa cambió en otra pestaña: ahora es ${personLabel(person)}. No se hizo nada. Recarga la página para seguir.`,
  };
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
  const acting = await actingPerson(formData);
  if (!acting.ok) return acting;

  const result = await registerIdentity(acting.person.id, text(formData, 'result'));
  if (!result.ok) return { ok: false, message: result.message };
  if (!result.data.verified) return { ok: false, message: IDENTITY_FAILED };
  refresh();
  return { ok: true, message: 'Tu identidad quedó verificada.' };
}

export async function signUp(_previous: SignUpState, formData: FormData): Promise<SignUpState> {
  const displayName = text(formData, 'display_name');
  const acting = await actingPerson(formData);
  if (!acting.ok) return { message: acting.message, displayName };

  const result = await createOrganizer(acting.person.id, displayName);
  if (!result.ok) return { message: result.message, displayName };
  redirect(`${SECTION_PATH}/${result.data.client_id}`);
}

/** Takes one step of the path. Whether the person may take it is for the service to say. */
export async function takeStep(previous: StepState, formData: FormData): Promise<StepState> {
  const step = text(formData, 'step');
  const reason = text(formData, 'reason');
  const expiresOn = text(formData, 'expires_on');
  const typed = { ...previous?.typed, [step]: { reason, expiresOn } };
  const acting = await actingPerson(formData);
  const taken = STEPS.get(step);
  if (!taken) notFound();
  if (!acting.ok) return { step, ok: false, message: acting.message, typed };

  const result = await taken.call(acting.person.id, text(formData, 'organizer'), reason, expiresOn);
  // Also after a rejection: the page shows what the database has.
  refresh();
  return { step, ok: result.ok, message: result.ok ? taken.done : result.message, typed };
}
