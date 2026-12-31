'use server';

import { revalidatePath } from 'next/cache';
import { notFound, redirect } from 'next/navigation';
import {
  activateOrganizer,
  approveKyb,
  createOrganizer,
  registerIdentity,
  sendRaffleDraft,
  submitKyb,
  type Result,
} from '@/lib/organizers/api';
import { actingPerson, SECTION_PATH, text } from '@/lib/organizers/local';
import { centsOf, DRAFT_FIELDS, limaInstant, slugFrom, type DraftFields } from '@/lib/organizers/raffle-draft';
import { maybeDone } from '@/lib/raffles/api';
import { isOverTheLimit, MAYBE_CREATED } from '@/lib/raffles/raffle';

/* Every action starts by asking who acts, which refuses outside the local environment. */

/** `result`: what was chosen, when it was not registered or nobody knows. */
export type IdentityState = { ok: boolean; message: string; result?: string } | null;
export type SignUpState = { message: string; displayName: string } | null;
export type RaffleState = { message: string; typed: DraftFields } | { created: string } | null;
export type StepState = {
  step: string;
  ok: boolean;
  message: string;
  /** Nobody knows whether it was done. */
  lost?: boolean;
  /** What was last sent in the form of each step, so that a rejection does not erase it. */
  typed: Partial<Record<string, { reason: string; expiresOn: string }>>;
} | null;

/** Goods that are new and handed over: the only category that is switched on. */
const PRIZE_CATEGORY = 'P_A';

const CODE_SLUG_TAKEN = 'ERR_RAFFLE_SLUG_TAKEN';

const IDENTITY_FAILED =
  'La verificación no pasó, y sin ella no puedes seguir. Vuelve a intentarlo.';

type StepCall = (organizerId: string, reason: string, expiresOn: string) => Promise<Result<unknown>>;

const STEPS = new Map<string, { call: StepCall; done: string }>([
  ['submit', { call: submitKyb, done: 'Presentaste el expediente.' }],
  ['approve', { call: approveKyb, done: 'Aprobaste el expediente.' }],
  ['activate', { call: activateOrganizer, done: 'Activaste al organizador.' }],
]);

function refresh() {
  revalidatePath(SECTION_PATH, 'layout');
}

export async function registerIdentityResult(
  _previous: IdentityState,
  formData: FormData,
): Promise<IdentityState> {
  const acting = await actingPerson(formData);
  const chosen = text(formData, 'result');
  if (!acting.ok) return { ...acting, result: chosen };

  const result = await registerIdentity(chosen);
  if (!result.ok) return { ok: false, message: result.message, result: chosen };
  if (!result.data.verified) return { ok: false, message: IDENTITY_FAILED };
  refresh();
  return { ok: true, message: 'Tu identidad quedó verificada.' };
}

export async function signUp(_previous: SignUpState, formData: FormData): Promise<SignUpState> {
  const displayName = text(formData, 'display_name');
  const acting = await actingPerson(formData);
  if (!acting.ok) return { message: acting.message, displayName };

  const result = await createOrganizer(displayName);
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
  // The service takes it, and the raffle would be left in its valuation without a way out.
  if (isOverTheLimit(declaredValue)) {
    return { message: 'Hoy solo se aprueban premios de hasta S/ 1,000. Con uno de más valor, el sorteo no se podría publicar.', typed };
  }
  const targetNet = amount('target_net');
  if (!targetNet) return again('lo que quieres recibir');
  const ticketPrice = amount('ticket_price');
  if (!ticketPrice) return again('el precio del boleto');
  const endsAt = limaInstant(typed.ends_at);
  if (!endsAt) return { message: 'Escribe la fecha y la hora del fin de la venta.', typed };

  const slug = typed.slug || slugFrom(typed.title);
  const result = await sendRaffleDraft({
    client_id: text(formData, 'organizer'),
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
    if (maybeDone(result)) return { message: MAYBE_CREATED, typed };
    // Only then does the person need to see an address that came from the title.
    return { message: result.message, typed: result.code === CODE_SLUG_TAKEN ? { ...typed, slug } : typed };
  }
  refresh();
  return { created: result.data.raffle_id };
}

/** Takes one step of the path. Whether the person may take it is for the service to say. */
export async function takeStep(previous: StepState, formData: FormData): Promise<StepState> {
  const step = text(formData, 'step');
  const reason = text(formData, 'reason');
  const expiresOn = text(formData, 'expires_on');
  const typed = { ...previous?.typed, [step]: { reason, expiresOn } };
  // A refusal does not say whether the time before did it.
  const lost = previous?.step === step ? previous.lost : undefined;
  const acting = await actingPerson(formData);
  const taken = STEPS.get(step);
  if (!taken) notFound();
  if (!acting.ok) return { step, ok: false, lost, message: acting.message, typed };

  const result = await taken.call(text(formData, 'organizer'), reason, expiresOn);
  // Also after a rejection: the page shows what the database has.
  refresh();
  return result.ok
    ? { step, ok: true, message: taken.done, typed }
    : { step, ok: false, lost, message: result.message, typed };
}
