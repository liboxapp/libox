import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { BackLink, ServiceFailure } from '@/components/organizers/page-parts';
import { RaffleForm } from '@/components/organizers/raffle-form';
import { fetchOrganizer } from '@/lib/organizers/api';
import { currentPerson, SECTION_PATH } from '@/lib/organizers/local';
import { defaultSaleEnd } from '@/lib/organizers/raffle-draft';

export const metadata: Metadata = { title: 'Crear sorteo' };

export default async function NewRafflePage({ params }: PageProps<'/organizadores/[id]/sorteos/nuevo'>) {
  const { id } = await params;
  const current = await currentPerson();
  if (!current.ok) return <ServiceFailure message={current.message} />;
  const { person } = current.data;
  const found = await fetchOrganizer(person.id, id);
  if (!found.ok) {
    if (found.status === 404) notFound();
    return <ServiceFailure message={found.message} />;
  }
  const organizer = found.data;

  let refusal = '';
  if (organizer.status !== 'ACTIVE') refusal = 'Este organizador todavía no está activo. Sigue los pasos de su ficha.';
  if (person.staff) refusal = 'El sorteo lo crea el titular. Elígelo arriba, en «Quién actúa».';

  return (
    <div className="grid max-w-2xl gap-6">
      <div className="grid gap-2">
        <BackLink href={`${SECTION_PATH}/${organizer.client_id}`}>{organizer.display_name}</BackLink>
        <h1 className="text-3xl font-extrabold">Crear sorteo</h1>
        {refusal && <p className="text-muted-foreground">{refusal}</p>}
      </div>
      {!refusal && <RaffleForm organizer={organizer.client_id} saleEnd={defaultSaleEnd(new Date())} />}
    </div>
  );
}
