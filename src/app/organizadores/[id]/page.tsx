import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { OrganizerSteps } from '@/components/organizers/organizer-steps';
import { BackToList, ServiceFailure } from '@/components/organizers/page-parts';
import { StatusBadge } from '@/components/organizers/status-badge';
import { fetchOrganizer } from '@/lib/organizers/api';
import { clientStatusCopy, defaultExpiry, kybStatusCopy } from '@/lib/organizers/copy';
import { currentPerson } from '@/lib/organizers/local';

/* Without the name: the title must not tell what the person may not see. */
export const metadata: Metadata = { title: 'Organizador' };

export default async function OrganizerPage({ params }: PageProps<'/organizadores/[id]'>) {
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

  return (
    <div className="grid gap-8 lg:grid-cols-[18rem_minmax(0,1fr)] lg:gap-14">
      <div className="grid content-start gap-5 lg:sticky lg:top-10 lg:self-start">
        <div className="grid gap-2">
          <BackToList />
          <h1 className="text-3xl font-extrabold wrap-anywhere">{organizer.display_name}</h1>
        </div>
        <dl className="grid grid-cols-2 gap-4 lg:grid-cols-1">
          <div className="grid justify-items-start gap-1">
            <dt className="text-sm text-muted-foreground">Organizador</dt>
            <dd>
              <StatusBadge status={clientStatusCopy(organizer.status)} testId="client-status" />
            </dd>
          </div>
          <div className="grid justify-items-start gap-1">
            <dt className="text-sm text-muted-foreground">Expediente</dt>
            <dd>
              <StatusBadge status={kybStatusCopy(organizer.kyb_status)} testId="kyb-status" />
            </dd>
          </div>
        </dl>
      </div>
      {/* The key drops the answer given to one person when another one takes over. */}
      <OrganizerSteps key={person.id} organizer={organizer} defaultExpiry={defaultExpiry(new Date())} />
    </div>
  );
}
