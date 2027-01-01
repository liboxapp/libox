import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { ConfirmForm } from '@/components/sign-up/confirm-form';
import { fetchTestAccounts } from '@/lib/auth';
import { refuseOutsideLocal } from '@/lib/organizers/local';
import { returnPath, signInPage } from '@/lib/sign-in';
import { SIGN_UP_PATH } from '@/lib/sign-up';
import { pendingSignUp } from '@/lib/sign-up-api';

export const metadata: Metadata = { title: 'Confirma tu correo' };

/** It says the same to everybody: that an account existed already is only in the email. */
export default async function ConfirmPage({ searchParams }: PageProps<'/crear-cuenta/codigo'>) {
  await refuseOutsideLocal();
  const back = returnPath((await searchParams).volver?.toString() ?? '');
  if (!(await pendingSignUp())) redirect(signInPage(back, SIGN_UP_PATH));
  const accounts = await fetchTestAccounts();
  return <ConfirmForm back={back} testCode={accounts.ok ? accounts.data.code : null} />;
}
