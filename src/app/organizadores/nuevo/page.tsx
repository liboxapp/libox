import type { Metadata } from 'next';
import { BackToList, ServiceFailure } from '@/components/organizers/page-parts';
import { IdentityForm, SignUpForm } from '@/components/organizers/sign-up-forms';
import { currentPerson } from '@/lib/organizers/local';

export const metadata: Metadata = { title: 'Dar de alta un organizador' };

export default async function NewOrganizerPage() {
  const current = await currentPerson();
  if (!current.ok) return <ServiceFailure message={current.message} />;
  const { person } = current.data;

  return (
    <div className="grid max-w-xl gap-6">
      <div className="grid gap-2">
        <BackToList />
        <h1 className="text-3xl font-extrabold">Dar de alta un organizador</h1>
        <p className="text-muted-foreground">
          {person.verified
            ? 'Paso 2 de 2. Tu identidad está verificada: ponle nombre al organizador.'
            : 'Paso 1 de 2. Verifica tu identidad; después le pondrás nombre al organizador.'}
        </p>
      </div>
      {/* The key drops the answer given to one person when another one takes over. */}
      {person.verified ? <SignUpForm key={person.id} /> : <IdentityForm key={person.id} />}
    </div>
  );
}
