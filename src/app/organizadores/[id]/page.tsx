import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import Link from '@/components/link';
import { OrganizerSteps } from '@/components/organizers/organizer-steps';
import { BackToList, ServiceFailure } from '@/components/organizers/page-parts';
import { StatusBadge } from '@/components/organizers/status-badge';
import { OrganizerRaffles } from '@/components/raffles/organizer-raffles';
import { buttonVariants } from '@/components/ui/button';
import { fetchOrganizer } from '@/lib/organizers/api';
import { clientStatusCopy, defaultExpiry, earliestExpiry, kybStatusCopy } from '@/lib/organizers/copy';
import { currentPerson, SECTION_PATH } from '@/lib/organizers/local';
import { cn } from '@/lib/utils';

/* Without the name: the title must not tell what the person may not see. */
export const metadata: Metadata = { title: 'Organizador' };

export default async function OrganizerPage({ params, searchParams }: PageProps<'/organizadores/[id]'>) {
  const { id } = await params;
  const { sorteos: cursor } = await searchParams;
  const current = await currentPerson();
  if (!current.ok) return <ServiceFailure message={current.message} />;
  const { person } = current.data;
  const found = await fetchOrganizer(id);
  if (!found.ok) {
    if (found.status === 404) notFound();
    return <ServiceFailure message={found.message} />;
  }
  const organizer = found.data;
  const now = new Date();

  return (
    <div className="grid gap-8 lg:grid-cols-[18rem_minmax(0,1fr)] lg:gap-14">
      <div className="grid content-start gap-5 lg:sticky lg:top-10 lg:self-start">
        <div className="grid gap-2">
          <BackToList />
          <h1 className="text-h1 wrap-anywhere">{organizer.display_name}</h1>
        </div>
        <dl className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,7rem),1fr))] gap-4 lg:grid-cols-1">
          <div className="grid justify-items-start gap-1">
            <dt className="text-caption text-muted-foreground">Organizador</dt>
            <dd>
              <StatusBadge status={clientStatusCopy(organizer.status)} testId="client-status" />
            </dd>
          </div>
          <div className="grid justify-items-start gap-1">
            <dt className="text-caption text-muted-foreground">Expediente</dt>
            <dd>
              <StatusBadge status={kybStatusCopy(organizer.kyb_status)} testId="kyb-status" />
            </dd>
          </div>
        </dl>
        {organizer.status === 'ACTIVE' && !person.staff && (
          <Link
            href={`${SECTION_PATH}/${organizer.client_id}/sorteos/nuevo`}
            className={cn(buttonVariants(), 'w-full sm:w-auto sm:justify-self-start')}
          >
            Crear sorteo
          </Link>
        )}
      </div>
      <div className="grid content-start gap-10">
        <OrganizerSteps
          organizer={organizer}
          person={person}
          defaultExpiry={defaultExpiry(now)}
          earliestExpiry={earliestExpiry(now)}
        />
        {organizer.status !== 'PENDING_KYB' && (
          <OrganizerRaffles organizer={organizer.client_id} cursor={cursor?.toString() || undefined} />
        )}
      </div>
    </div>
  );
}
