import type { Metadata } from 'next';
import { Notice } from '@/components/organizers/form-parts';
import { BackToList, ServiceFailure } from '@/components/organizers/page-parts';
import { PageLink } from '@/components/raffles/catalog';
import { RaffleRows } from '@/components/raffles/raffle-rows';
import { rafflePage, reviewPage } from '@/lib/organizers/copy';
import { currentPerson } from '@/lib/organizers/local';
import { limaDateTime } from '@/lib/organizers/raffle-draft';
import { fetchWaiting } from '@/lib/raffles/api';
import type { WaitingRaffle } from '@/lib/raffles/raffle';

export const metadata: Metadata = { title: 'Sorteos por revisar' };

/** What waits for a review. Nothing is decided here: each raffle has its own page for that. */
export default async function ReviewPage({ searchParams }: PageProps<'/organizadores/revision'>) {
  const { desde } = await searchParams;
  const cursor = desde?.toString() || undefined;
  const current = await currentPerson();
  if (!current.ok) return <ServiceFailure message={current.message} />;
  const found = await fetchWaiting(current.data.person.id, cursor);
  if (!found.ok && !(cursor && found.status === 400)) return <ServiceFailure message={found.message} />;
  const { items, next_cursor: next } = found.ok ? found.data : { items: [], next_cursor: null };

  return (
    <div className="grid max-w-3xl gap-6">
      <div className="grid gap-2">
        <BackToList />
        <h1 className="text-h1">Sorteos por revisar</h1>
        {items.length > 0 && <p className="text-secondary-foreground">Primero los que llevan más tiempo esperando.</p>}
      </div>
      {!found.ok && <Notice>Esta página de la lista no existe. Vuelve al principio.</Notice>}
      {found.ok && items.length === 0 && (
        <p className="text-secondary-foreground">{cursor ? 'No hay más sorteos por revisar.' : 'No hay sorteos por revisar.'}</p>
      )}
      {items.length > 0 && <RaffleRows raffles={items} hrefOf={rafflePage} detailOf={waitingLines} />}
      {(cursor || next) && (
        <nav aria-label="Páginas de sorteos por revisar" className="flex flex-wrap gap-3">
          {cursor && <PageLink href={reviewPage()}>Ver desde el principio</PageLink>}
          {next && <PageLink href={reviewPage(next)}>Ver los siguientes</PageLink>}
        </nav>
      )}
    </div>
  );
}

function waitingLines({ client_name, waiting_since }: WaitingRaffle) {
  return (
    <>
      <p className="wrap-anywhere text-secondary-foreground">{client_name}</p>
      <p className="text-caption text-muted-foreground">Espera desde el {limaDateTime(waiting_since)}</p>
    </>
  );
}
