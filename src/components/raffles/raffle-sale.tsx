import Link from 'next/link';
import { buttonVariants } from '@/components/ui/button';
import { publicPage } from '@/lib/organizers/copy';
import { limaDateTime } from '@/lib/organizers/raffle-draft';
import { saleHour, whyNotForSale, type PublishedRaffle } from '@/lib/raffles/raffle';
import { cn } from '@/lib/utils';
import { TicketsSold } from './tickets-sold';

/** How the sale goes, for those who manage the raffle. They may not buy: they are given the page to share. */
export function RaffleSale({ raffle, now }: { raffle: PublishedRaffle; now: Date }) {
  const closing = saleHour(raffle, now);
  const notForSale = whyNotForSale(raffle, now);
  return (
    <section aria-labelledby="venta" className="grid gap-4">
      <h2 id="venta" className="text-h2">
        Venta
      </h2>
      <TicketsSold sold={raffle.tickets_sold} total={raffle.total_tickets} />
      <div className="grid gap-1 text-secondary-foreground">
        {notForSale && <p>{notForSale}</p>}
        {closing && (
          <p>
            {closing} el {limaDateTime(raffle.ends_at)}.
          </p>
        )}
        {raffle.minimum_reached && raffle.status !== 'CANCELLED' && <p>Ya se alcanzó el mínimo para que se sortee.</p>}
      </div>
      <Link href={publicPage(raffle.slug)} className={cn(buttonVariants({ variant: 'outline' }), 'w-full sm:w-auto sm:justify-self-start')}>
        Ver la página pública
      </Link>
    </section>
  );
}
