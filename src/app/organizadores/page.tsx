import { ChevronRight } from 'lucide-react';
import Link from '@/components/link';
import { ServiceFailure } from '@/components/organizers/page-parts';
import { StatusBadge } from '@/components/organizers/status-badge';
import { buttonVariants } from '@/components/ui/button';
import { fetchOrganizers, type Organizer } from '@/lib/organizers/api';
import { clientStatusCopy, kybStatusCopy, reviewPage, ticketsPage } from '@/lib/organizers/copy';
import { currentPerson, SECTION_PATH } from '@/lib/organizers/local';
import { mayReview } from '@/lib/raffles/api';
import { cn } from '@/lib/utils';

export default async function OrganizersPage() {
  const current = await currentPerson();
  if (!current.ok) return <ServiceFailure message={current.message} />;
  const { person } = current.data;
  const [organizers, isReviewer] = await Promise.all([fetchOrganizers(), mayReview(person)]);
  if (!organizers.ok) return <ServiceFailure message={organizers.message} />;

  return (
    <div className="grid gap-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <h1 className="text-h1">Organizadores</h1>
        <div className="flex w-full flex-wrap gap-3 sm:w-auto">
          {/* The staff buys nothing. */}
          {!person.staff && (
            <Link href={ticketsPage()} className={cn(buttonVariants({ variant: 'outline' }), 'w-full sm:w-auto')}>
              Mis boletos
            </Link>
          )}
          {isReviewer && (
            <Link href={reviewPage()} className={cn(buttonVariants(), 'w-full sm:w-auto')}>
              Sorteos por revisar
            </Link>
          )}
          <Link
            href={`${SECTION_PATH}/nuevo`}
            className={cn(buttonVariants({ variant: isReviewer ? 'outline' : 'default' }), 'w-full sm:w-auto')}
          >
            Dar de alta un organizador
          </Link>
        </div>
      </div>
      {organizers.data.length > 0 ? (
        <ul className="divide-y divide-border rounded-lg bg-card shadow-decision">
          {organizers.data.map((organizer) => (
            <OrganizerRow key={organizer.client_id} organizer={organizer} />
          ))}
        </ul>
      ) : (
        <EmptyList staff={person.staff} />
      )}
    </div>
  );
}

function OrganizerRow({ organizer }: { organizer: Organizer }) {
  return (
    <li className="group relative grid gap-3 p-4 transition-colors first:rounded-t-lg last:rounded-b-lg hover:bg-muted/60 has-focus-visible:bg-muted/60 sm:grid-cols-[minmax(0,1fr)_auto_1.25rem] sm:items-center sm:gap-6 sm:px-6">
      <Link
        href={`${SECTION_PATH}/${organizer.client_id}`}
        className="text-h3 wrap-anywhere after:absolute after:inset-0 after:rounded-lg focus-visible:outline-none focus-visible:after:outline-2 focus-visible:after:-outline-offset-2 focus-visible:after:outline-ring active:text-primary"
      >
        {organizer.display_name}
      </Link>
      <dl className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,7rem),1fr))] gap-4 sm:grid-cols-[8.5rem_8.5rem]">
        <div className="grid justify-items-start gap-1">
          <dt className="text-caption text-muted-foreground">Organizador</dt>
          <dd>
            <StatusBadge status={clientStatusCopy(organizer.status)} />
          </dd>
        </div>
        <div className="grid justify-items-start gap-1">
          <dt className="text-caption text-muted-foreground">Expediente</dt>
          <dd>
            <StatusBadge status={kybStatusCopy(organizer.kyb_status)} />
          </dd>
        </div>
      </dl>
      <ChevronRight
        aria-hidden="true"
        className="hidden size-5 text-muted-foreground transition-transform group-hover:translate-x-0.5 sm:block"
      />
    </li>
  );
}

function EmptyList({ staff }: { staff: boolean }) {
  return (
    <div className="grid gap-1.5 rounded-lg border-2 border-dashed border-border px-6 py-12 text-center">
      <h2 className="text-h2">
        {staff ? 'Todavía no hay organizadores' : 'Todavía no tienes un organizador'}
      </h2>
      <p className="text-secondary-foreground">
        {staff
          ? 'Aparecerán aquí cuando un titular dé de alta el suyo.'
          : 'Dalo de alta con el botón de arriba. Primero verificarás tu identidad.'}
      </p>
    </div>
  );
}
