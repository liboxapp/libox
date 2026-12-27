import Link from 'next/link';
import { Notice } from '@/components/organizers/form-parts';
import { buttonVariants } from '@/components/ui/button';
import { organizerRaffles, rafflePage } from '@/lib/organizers/copy';
import { fetchRaffles } from '@/lib/raffles/api';
import type { RaffleSummary } from '@/lib/raffles/raffle';
import { cn } from '@/lib/utils';
import { RaffleRows } from './raffle-rows';

const pageLink = cn(buttonVariants({ variant: 'outline' }), 'w-full border-muted-foreground/40 bg-card sm:w-auto');

/** The raffles of an organizer, the last ones first. A cursor leads to the ones before. */
export async function OrganizerRaffles({ actor, organizer, cursor }: { actor: string; organizer: string; cursor?: string }) {
  const found = await fetchRaffles(actor, organizer, cursor);
  const { raffles, next_cursor: next } = found.ok ? found.data : { raffles: [], next_cursor: null };
  return (
    <section id="sorteos" aria-label="Sorteos" className="grid scroll-mt-6 gap-3">
      <h2 className="text-lg font-bold">Sorteos</h2>
      {!found.ok && (
        <Notice>
          {cursor && found.status === 400 ? 'Esta página de la lista no existe. Vuelve al principio.' : found.message}
        </Notice>
      )}
      {found.ok && raffles.length === 0 && (
        <p className="text-muted-foreground">{cursor ? 'No hay más sorteos.' : 'Todavía no hay sorteos.'}</p>
      )}
      {raffles.length > 0 && <RaffleRows raffles={raffles} hrefOf={rafflePage} detailOf={soldLine} />}
      {(cursor || next) && (
        <nav aria-label="Páginas de sorteos" className="flex flex-wrap gap-3">
          {cursor && (
            <Link href={organizerRaffles(organizer)} className={pageLink}>
              Ver los más recientes
            </Link>
          )}
          {next && (
            <Link href={organizerRaffles(organizer, next)} className={pageLink}>
              Ver los anteriores
            </Link>
          )}
        </nav>
      )}
    </section>
  );
}

function soldLine({ published_at, tickets_sold, total_tickets }: RaffleSummary) {
  if (!published_at) return null;
  return (
    <p className="text-sm text-muted-foreground tabular-nums">
      {tickets_sold} de {total_tickets} boletos vendidos
    </p>
  );
}
