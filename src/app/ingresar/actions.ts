'use server';

import { redirect } from 'next/navigation';
import { closeSession, fetchFactors, requestSession, sendCode, WRONG_CREDENTIALS } from '@/lib/auth';
import type { Failure } from '@/lib/organizers/api';
import { orUnknown, refuseOutsideLocal, text } from '@/lib/organizers/local';
import { accessToken, forgetSession, saveSession } from '@/lib/session';
import { RETURN_FIELD, returnPath, SIGN_IN_PATH, signInPage } from '@/lib/sign-in';

/** The turn tells an answer from the one before, which may say the same. */
export type SignInState = { message: string; email: string; turn: number } | null;
export type CodeState = { message: string; turn: number } | null;

const turnAfter = (previous: { turn: number } | null) => (previous?.turn ?? 0) + 1;
const backOf = (formData: FormData) => returnPath(text(formData, RETURN_FIELD));

export async function signIn(previous: SignInState, formData: FormData): Promise<SignInState> {
  await refuseOutsideLocal();
  const email = text(formData, 'email');
  const granted = await requestSession(email, text(formData, 'password'));
  if (!granted.ok) {
    const isWrong = granted.code === WRONG_CREDENTIALS;
    return { message: isWrong ? 'El correo o la contraseña no son correctos.' : granted.message, email, turn: turnAfter(previous) };
  }
  // The form may have been open since before somebody else signed in.
  if (await accessToken()) await closeSession();
  await saveSession(granted.data);
  // The page asks for the code, if the account needs one.
  redirect(backOf(formData));
}

export async function submitCode(previous: CodeState, formData: FormData): Promise<CodeState> {
  await refuseOutsideLocal();
  const back = backOf(formData);
  const says = (message: string) => ({ message, turn: turnAfter(previous) });
  const refused = async (failure: Failure) => {
    const { code, status, message } = await orUnknown(failure);
    if (code === WRONG_CREDENTIALS) return says('El código no es correcto o ya venció. Escribe el que ves ahora.');
    if (status === 401) redirect(signInPage(back));
    return says(message);
  };

  const factors = await fetchFactors();
  if (!factors.ok) return refused(factors);
  const factor = factors.data.items.find(({ status }) => status === 'VERIFIED');
  if (!factor) return says('Tu cuenta todavía no tiene un segundo paso, y sin él no puedes entrar.');
  // Applications show it in two groups.
  const granted = await sendCode(factor.factor_id, text(formData, 'code').replace(/\s/g, ''));
  if (!granted.ok) return refused(granted);
  await saveSession(granted.data);
  redirect(back);
}

/** Leaves, or comes back to a page with another account. */
export async function endSession(formData: FormData): Promise<void> {
  await refuseOutsideLocal();
  // If the service does not answer, its session is over by itself when nobody uses it.
  if (await accessToken()) await closeSession();
  await forgetSession();
  redirect(formData.has(RETURN_FIELD) ? signInPage(backOf(formData)) : SIGN_IN_PATH);
}
