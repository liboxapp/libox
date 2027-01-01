import { redirect } from 'next/navigation';
import { SignInForm } from '@/components/sign-in/sign-in-form';
import { CODE_NEEDED, fetchSession, fetchTestAccounts } from '@/lib/auth';
import { refuseOutsideLocal } from '@/lib/organizers/local';
import { CODE_PATH, returnPath, signInPage } from '@/lib/sign-in';
import { CONFIRMED } from '@/lib/sign-up';

export default async function SignInPage({ searchParams }: PageProps<'/ingresar'>) {
  await refuseOutsideLocal();
  const { volver, cuenta } = await searchParams;
  const back = returnPath(volver?.toString() ?? '');
  const [session, accounts] = await Promise.all([fetchSession(), fetchTestAccounts()]);
  if (session.ok) redirect(back);
  if (session.code === CODE_NEEDED) redirect(signInPage(back, CODE_PATH));
  return <SignInForm back={back} accounts={accounts.ok ? accounts.data : null} isConfirmed={cuenta === CONFIRMED} />;
}
