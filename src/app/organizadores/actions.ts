'use server';

import { revalidatePath } from 'next/cache';
import { cookies } from 'next/headers';
import { notFound, redirect } from 'next/navigation';
import {
  activateOrganizer,
  approveKyb,
  CODE_UNREACHABLE,
  createOrganizer,
  registerIdentity,
  sendRaffleDraft,
  submitKyb,
  type Result,
} from '@/lib/organizers/api';
import { ACTOR_COOKIE, actingPerson, currentPerson, SECTION_PATH, text } from '@/lib/organizers/local';
import { centsOf, DRAFT_FIELDS, limaInstant, slugFrom, type DraftFields } from '@/lib/organizers/raffle-draft';
import type { Raffle } from '@/lib/raffles/raffle';

/* Every action starts by asking who acts, which refuses outside the local environment. */

export type IdentityState = { ok: boolean; message: string } | null;
export type SignUpState = { message: string; displayName: string } | null;
export type RaffleState = { message: string; typed: DraftFields } | { created: Raffle } | null;
export type StepState = {
  step: string;
  ok: boolean;
  message: string;
  /** What was last sent in the form of each step, so that a rejection does not erase it. */
  typed: Partial<Record<string, { reason: string; expiresOn: string }>>;
} | null;

/** Goods that are new and handed over: the only category that is switched on. */
const PRIZE_CATEGORY = 'P_A';

const CODE_SLUG_TAKEN = 'ERR_RAFFLE_SLUG_TAKEN';

/** The database gives the same raffle back to the same request, and refuses another with its address. */
const MAYBE_CREATED =
  'El servicio no responde, y puede que el sorteo ya exista. Vuelve a enviarlo sin cambiar nada.';

const IDENTITY_FAILED =
  'La verificación no pasó, y sin ella no puedes seguir. Vuelve a intentarlo.';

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

export async function createRaffle(_previous: RaffleState, formData: FormData): Promise<RaffleState> {
  const typed = Object.fromEntries(DRAFT_FIELDS.map((name) => [name, text(formData, name)])) as DraftFields;
  const acting = await actingPerson(formData);
  if (!acting.ok) return { message: acting.message, typed };

  const amount = (name: 'prize_value' | 'target_net' | 'ticket_price') => {
    const cents = centsOf(typed[name]);
    return cents === null ? null : { amount: cents, currency: 'PEN' };
  };
  const again = (what: string) => ({
    message: `Revisa ${what}. Escribe el importe en soles, con punto para los céntimos: 1250.50.`,
    typed,
  });
  const declaredValue = amount('prize_value');
  if (!declaredValue) return again('el valor del premio');
  const targetNet = amount('target_net');
  if (!targetNet) return again('lo que quieres recibir');
  const ticketPrice = amount('ticket_price');
  if (!ticketPrice) return again('el precio del boleto');
  const endsAt = limaInstant(typed.ends_at);
  if (!endsAt) return { message: 'Escribe la fecha y la hora del fin de la venta.', typed };

  const organizer = text(formData, 'organizer');
  const slug = typed.slug || slugFrom(typed.title);
  const result = await sendRaffleDraft(acting.person.id, {
    client_id: organizer,
    title: typed.title,
    slug,
    target_net: targetNet,
    ticket_price: ticketPrice,
    unclaimed_route: typed.unclaimed_route,
    ends_at: endsAt,
    prize: {
      category: PRIZE_CATEGORY,
      regime: typed.regime,
      title: typed.prize_title,
      description: typed.prize_description,
      declared_value: declaredValue,
    },
  });
  if (!result.ok) {
    if (result.code === CODE_UNREACHABLE) return { message: MAYBE_CREATED, typed };
    // Only then does the person need to see an address that came from the title.
    return { message: result.message, typed: result.code === CODE_SLUG_TAKEN ? { ...typed, slug } : typed };
  }
  return {
    created: {
      ...result.data,
      title: typed.title,
      prize_title: typed.prize_title,
      declared_value: declaredValue,
      ticket_price: ticketPrice,
      ends_at: endsAt,
      organizer,
      owner: acting.person.id,
      status: 'DRAFT',
    },
  };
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
