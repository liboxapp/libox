import { redirect } from 'next/navigation';
import { AccountForm } from '@/components/sign-up/account-form';
import { Notice } from '@/components/organizers/form-parts';
import { fetchSession } from '@/lib/auth';
import { refuseOutsideLocal } from '@/lib/organizers/local';
import { limaToday } from '@/lib/organizers/raffle-draft';
import { returnPath } from '@/lib/sign-in';
import { NONE_PENDING } from '@/lib/sign-up';
import { fetchRequirements } from '@/lib/sign-up-api';

export default async function SignUpPage({ searchParams }: PageProps<'/crear-cuenta'>) {
  await refuseOutsideLocal();
  const { volver, cuenta } = await searchParams;
  const back = returnPath(volver?.toString() ?? '');
  const [session, needed] = await Promise.all([fetchSession(), fetchRequirements()]);
  if (session.ok) redirect(back);
  return (
    <div className="grid max-w-[26rem] gap-6">
      <h1 className="text-h1">Crea tu cuenta</h1>
      {cuenta === NONE_PENDING && (
        <Notice>En este navegador no hay ninguna cuenta por confirmar. Si ya confirmaste tu correo, ingresa; si no, créala otra vez.</Notice>
      )}
      {needed.ok ? (
        <AccountForm back={back} minAge={needed.data.min_age_years} documents={needed.data.documents} today={limaToday(new Date())} />
      ) : (
        <Notice>{needed.message}</Notice>
      )}
    </div>
  );
}
