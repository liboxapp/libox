import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { CodeForm } from '@/components/sign-in/code-form';
import { CODE_NEEDED, fetchSession, fetchTestAccounts } from '@/lib/auth';
import { refuseOutsideLocal } from '@/lib/organizers/local';
import { returnPath, signInPage } from '@/lib/sign-in';

export const metadata: Metadata = { title: 'Código de verificación' };

/** Only for whoever has given the password and still owes the code. */
export default async function CodePage({ searchParams }: PageProps<'/ingresar/codigo'>) {
  await refuseOutsideLocal();
  const back = returnPath((await searchParams).volver?.toString() ?? '');
  const [session, accounts] = await Promise.all([fetchSession(), fetchTestAccounts()]);
  if (session.ok) redirect(back);
  if (session.status === 401 && session.code !== CODE_NEEDED) redirect(signInPage(back));
  return <CodeForm back={back} testCode={accounts.ok ? accounts.data.code : null} />;
}
