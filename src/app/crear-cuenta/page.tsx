import { redirect } from 'next/navigation';
import { AccountForm } from '@/components/sign-up/account-form';
import { Notice } from '@/components/organizers/form-parts';
import { fetchSession } from '@/lib/auth';
import { refuseOutsideLocal } from '@/lib/organizers/local';
import { limaToday } from '@/lib/organizers/raffle-draft';
import { returnPath } from '@/lib/sign-in';
import { fetchRequirements } from '@/lib/sign-up-api';

export default async function SignUpPage({ searchParams }: PageProps<'/crear-cuenta'>) {
  await refuseOutsideLocal();
  const back = returnPath((await searchParams).volver?.toString() ?? '');
  const [session, needed] = await Promise.all([fetchSession(), fetchRequirements()]);
  if (session.ok) redirect(back);
  return (
    <div className="grid max-w-[26rem] gap-6">
      <h1 className="text-h1">Crea tu cuenta</h1>
      {needed.ok ? (
        <AccountForm back={back} minAge={needed.data.min_age_years} documents={needed.data.documents} today={limaToday(new Date())} />
      ) : (
        <Notice>{needed.message}</Notice>
      )}
    </div>
  );
}
