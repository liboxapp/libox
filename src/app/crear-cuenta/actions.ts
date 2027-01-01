'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { refuseOutsideLocal, text } from '@/lib/organizers/local';
import { summaryOf, type Problems } from '@/lib/organizers/problems';
import { RETURN_FIELD, returnPath, signInPage } from '@/lib/sign-in';
import { acceptanceOf, ACCOUNT_FIELD, accountProblems, codeProblems, CONFIRM_PATH, CONFIRMED, phoneOf, SIGN_UP_PATH } from '@/lib/sign-up';
import {
  DOCUMENT_CHANGED, forgetSignUp, holdSignUp, pendingSignUp, register, resendContact, TOO_OFTEN, UNDERAGE, verifyContact, WRONG_CODE,
} from '@/lib/sign-up-api';

/** The password does not come back: the browser has it already. */
export type AccountState = {
  message: string;
  typed: { email: string; phone: string; birthDate: string; accepted: string[] };
  problems?: Problems;
} | null;
export type ConfirmState = { message: string; problems?: Problems } | null;
export type ResendState = { ok: boolean; message: string } | null;

const backOf = (formData: FormData) => returnPath(text(formData, RETURN_FIELD));

export async function createAccount(_previous: AccountState, formData: FormData): Promise<AccountState> {
  await refuseOutsideLocal();
  const email = text(formData, 'email').trim();
  const [phone, birthDate, password] = ['phone', 'birth_date', 'password'].map((name) => text(formData, name));
  const documents = formData.getAll('document').map((code) => ({ code: String(code), accepted: text(formData, acceptanceOf(String(code))) }));
  const typed = { email, phone, birthDate, accepted: documents.filter(({ accepted }) => accepted).map(({ code }) => code) };

  const problems = accountProblems({ email, phone, birthDate, password }, documents, new Date());
  if (problems) return { message: summaryOf(problems), typed, problems };
  const created = await register({
    email,
    phone: phoneOf(phone)!,
    birth_date: birthDate,
    password,
    accepted_documents: documents.map(({ accepted }) => {
      const [version, hash] = accepted.split(' ');
      return { document_version_id: version, evidence_hash: hash };
    }),
  });
  if (!created.ok) {
    const { code, message } = created;
    // The page is read again, with the documents of now, and nobody has accepted those.
    const isChanged = DOCUMENT_CHANGED.includes(code);
    if (isChanged) revalidatePath(SIGN_UP_PATH);
    return {
      message,
      typed: isChanged ? { ...typed, accepted: [] } : typed,
      problems: code === UNDERAGE ? { birth_date: message } : undefined,
    };
  }
  await holdSignUp(created.data.challenge_id);
  redirect(signInPage(backOf(formData), CONFIRM_PATH));
}

/** The sign-up of this browser. Whoever has none starts one. */
async function signUpOf(formData: FormData): Promise<string> {
  await refuseOutsideLocal();
  return (await pendingSignUp()) ?? redirect(signInPage(backOf(formData), SIGN_UP_PATH));
}

export async function confirmEmail(_previous: ConfirmState, formData: FormData): Promise<ConfirmState> {
  const challenge = await signUpOf(formData);
  const code = text(formData, 'code').replace(/\s/g, '');
  const problems = codeProblems(code);
  if (problems) return { message: summaryOf(problems), problems };
  const confirmed = await verifyContact(challenge, code);
  if (!confirmed.ok) {
    const { message } = confirmed;
    return { message, problems: confirmed.code === WRONG_CODE ? { code: message } : undefined };
  }
  await forgetSignUp();
  redirect(`${signInPage(backOf(formData))}&${ACCOUNT_FIELD}=${CONFIRMED}`);
}

/** Nobody is told whether there was an account to confirm. */
export async function sendAnotherCode(_previous: ResendState, formData: FormData): Promise<ResendState> {
  const sent = await resendContact(await signUpOf(formData));
  if (sent.ok) return { ok: true, message: 'Si tu cuenta está por confirmar, te llegará otro código. Usa solo el último.' };
  const isSoon = sent.code === TOO_OFTEN;
  return { ok: false, message: isSoon ? 'Espera un minuto antes de pedir otro código. Se pueden pedir 5 por hora.' : sent.message };
}
