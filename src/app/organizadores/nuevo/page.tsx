import type { Metadata } from 'next';
import { BackToList, ServiceFailure } from '@/components/organizers/page-parts';
import { SignUpSteps } from '@/components/organizers/sign-up-forms';
import { currentPerson } from '@/lib/organizers/local';

export const metadata: Metadata = { title: 'Dar de alta un organizador' };

export default async function NewOrganizerPage() {
  const current = await currentPerson();
  if (!current.ok) return <ServiceFailure message={current.message} />;
  const { person } = current.data;

  let intro = 'Paso 1 de 2. Verifica tu identidad; después le pondrás nombre al organizador.';
  if (person.verified) intro = 'Paso 2 de 2. Tu identidad está verificada: ponle nombre al organizador.';
  // Nobody approves the file of their own organizer: one of the staff would leave it without a way on.
  if (person.staff) intro = 'El alta la hace un titular. Elígelo arriba, en «Quién actúa».';

  return (
    <div className="grid max-w-xl gap-6">
      <div className="grid gap-2">
        <BackToList />
        <h1 className="text-3xl font-extrabold">Dar de alta un organizador</h1>
        <p className="text-muted-foreground">{intro}</p>
      </div>
      {!person.staff && <SignUpSteps verified={person.verified} />}
    </div>
  );
}
