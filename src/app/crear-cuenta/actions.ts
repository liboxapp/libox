'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { leaveSession } from '@/lib/auth';
import { refuseOutsideLocal, text } from '@/lib/organizers/local';
import { summaryOf, type Problems } from '@/lib/organizers/problems';
import { RETURN_FIELD, returnPath, signInPage } from '@/lib/sign-in';
import {
  acceptanceOf, ACCOUNT_FIELD, accountProblems, codeProblems, CONFIRM_PATH, CONFIRMED, MARK_FIELD, NONE_PENDING, phoneOf, SIGN_UP_PATH,
} from '@/lib/sign-up';
import {
  DOCUMENTS_CHANGED, forgetSignUp, holdSignUp, markOf, pendingSignUp, register, resendContact, UNDERAGE, verifyContact, WRONG_CODE,
} from '@/lib/sign-up-api';

/** What was typed does not come back: the form keeps it. */
export type AccountState = { message: string; problems?: Problems } | null;
export type ConfirmState = AccountState;
export type ResendState = { ok: boolean; message: string } | null;

const backOf = (formData: FormData) => returnPath(text(formData, RETURN_FIELD));

export async function createAccount(_previous: AccountState, formData: FormData): Promise<AccountState> {
  await refuseOutsideLocal();
  const email = text(formData, 'email').trim();
  const [phone, birthDate, password] = ['phone', 'birth_date', 'password'].map((name) => text(formData, name));
  const documents = formData.getAll('document').map((code) => ({ code: String(code), accepted: text(formData, acceptanceOf(String(code))) }));

  const problems = accountProblems({ email, phone, birthDate, password }, documents, new Date());
  if (problems) return { message: summaryOf(problems), problems };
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
    // The page is read again, with the documents of now, and nobody has accepted the new ones.
    if (DOCUMENTS_CHANGED.includes(code)) revalidatePath(SIGN_UP_PATH);
    return { message, problems: code === UNDERAGE ? { birth_date: message } : undefined };
  }
  await holdSignUp(created.data.challenge_id);
  redirect(signInPage(backOf(formData), CONFIRM_PATH));
}

const OTHER_SIGN_UP = 'Después de esta cuenta empezaste otra en este navegador. Recarga la página para confirmar la última.';

/** The sign-up of this browser, or none if the page is for another one. Whoever has none starts one. */
async function signUpOf(formData: FormData): Promise<string | null> {
  await refuseOutsideLocal();
  const held = await pendingSignUp();
  if (!held) redirect(`${signInPage(backOf(formData), SIGN_UP_PATH)}&${ACCOUNT_FIELD}=${NONE_PENDING}`);
  return markOf(held) === text(formData, MARK_FIELD) ? held : null;
}

export async function confirmEmail(_previous: ConfirmState, formData: FormData): Promise<ConfirmState> {
  const challenge = await signUpOf(formData);
  if (!challenge) return { message: OTHER_SIGN_UP };
  const code = text(formData, 'code').replace(/\s/g, '');
  const problems = codeProblems(code);
  if (problems) return { message: summaryOf(problems), problems };
  const confirmed = await verifyContact(challenge, code);
  if (!confirmed.ok) {
    const { message } = confirmed;
    return { message, problems: confirmed.code === WRONG_CODE ? { code: message } : undefined };
  }
  await forgetSignUp();
  // Somebody else may be in: the page to sign in would go on with them.
  await leaveSession();
  redirect(`${signInPage(backOf(formData))}&${ACCOUNT_FIELD}=${CONFIRMED}`);
}

/** Nobody is told whether there was an account to confirm. */
export async function sendAnotherCode(_previous: ResendState, formData: FormData): Promise<ResendState> {
  const challenge = await signUpOf(formData);
  if (!challenge) return { ok: false, message: OTHER_SIGN_UP };
  const sent = await resendContact(challenge);
  if (!sent.ok) return { ok: false, message: sent.message };
  await holdSignUp(challenge); // for as long as the new code lasts
  return { ok: true, message: 'Si tu cuenta está por confirmar, te llegará otro código. Usa solo el último.' };
}
