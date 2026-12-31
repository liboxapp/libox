import Link from 'next/link';
import type { ReactNode } from 'react';
import { buttonVariants } from '@/components/ui/button';
import { catalogPage, publicPage } from '@/lib/organizers/copy';
import { limaDateTime, solesOf } from '@/lib/organizers/raffle-draft';
import type { CatalogRaffle } from '@/lib/raffles/raffle';
import { cn } from '@/lib/utils';
import { TicketsSold } from './tickets-sold';

/** What is for sale. The order is the one of the database, and it is said (PRD, RN-188). */
export function Catalog({ raffles, next, isFirst }: { raffles: CatalogRaffle[]; next: string | null; isFirst: boolean }) {
  return (
    <CatalogSection>
      {raffles.length > 0 ? (
        <>
          <p className="text-secondary-foreground">Primero los que cierran antes.</p>
          <ul className="mt-6 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
            {raffles.map((raffle) => (
              <RaffleTicket key={raffle.raffle_id} raffle={raffle} />
            ))}
          </ul>
        </>
      ) : (
        <p className="text-secondary-foreground">{isFirst ? 'Ahora no hay sorteos a la venta.' : 'No hay más sorteos.'}</p>
      )}
      {(next || !isFirst) && (
        <nav aria-label="Más sorteos" className="mt-8 flex flex-wrap gap-3">
          {!isFirst && <PageLink href={catalogPage()}>Ver desde el principio</PageLink>}
          {next && <PageLink href={catalogPage(next)}>Ver más sorteos</PageLink>}
        </nav>
      )}
    </CatalogSection>
  );
}

export function CatalogSection({ children }: { children: ReactNode }) {
  return (
    <section id="sorteos" aria-labelledby="sorteos-titulo" className="mx-auto w-full max-w-6xl px-4">
      <h2 id="sorteos-titulo" className="text-h1">
        Sorteos a la venta
      </h2>
      {children}
    </section>
  );
}

export function PageLink({ href, children }: { href: string; children: ReactNode }) {
  return (
    <Link href={href} className={cn(buttonVariants({ variant: 'outline' }), 'w-full sm:w-auto')}>
      {children}
    </Link>
  );
}

/** A raffle as a ticket of it: the prize on the face, and what it costs on the stub. */
function RaffleTicket({ raffle }: { raffle: CatalogRaffle }) {
  const { prize } = raffle;
  return (
    <li className="group relative flex flex-col overflow-hidden rounded-lg bg-card shadow-card transition hover:bg-muted hover:shadow-hover has-focus-visible:bg-muted has-focus-visible:shadow-hover">
      <div className="flex min-h-50 flex-col justify-between gap-6 bg-(image:--gradient-hero) p-5 text-white forced-color-adjust-none">
        <p className="line-clamp-3 text-h1 wrap-anywhere">{prize?.title ?? raffle.title}</p>
        {prize?.approved_value && <p className="text-caption">Valor aprobado: {solesOf(prize.approved_value)}</p>}
      </div>
      <Perforation />
      <div className="flex grow flex-col gap-4 p-5">
        <h3 className="text-h3">
          <Link
            href={publicPage(raffle.slug)}
            className="wrap-anywhere after:absolute after:inset-0 after:rounded-lg focus-visible:outline-none focus-visible:after:outline-2 focus-visible:after:-outline-offset-2 focus-visible:after:outline-ring"
          >
            {raffle.title}
          </Link>
        </h3>
        {raffle.organizer && (
          <p className="-mt-3 text-caption text-muted-foreground wrap-anywhere">Lo organiza {raffle.organizer.display_name}</p>
        )}
        <TicketsSold sold={raffle.tickets_sold} total={raffle.total_tickets} />
        <dl className="mt-auto flex flex-wrap items-end gap-x-4 gap-y-2">
          <div>
            <dt className="text-caption text-muted-foreground">Boleto</dt>
            <dd className="text-money tabular-nums">{solesOf(raffle.ticket_price)}</dd>
          </div>
          <div className="grow basis-[6.5rem] text-right text-caption">
            <dt className="text-muted-foreground">Cierra</dt>
            <dd className="font-medium">{limaDateTime(raffle.ends_at)}</dd>
          </div>
        </dl>
      </div>
    </li>
  );
}

/** Where the stub comes off, with a bite of the page at each side. */
function Perforation() {
  return (
    <div aria-hidden="true" className="relative mx-4 border-t-2 border-dashed border-border">
      <span className="absolute -top-2.5 -left-6.5 size-5 rounded-full bg-background" />
      <span className="absolute -top-2.5 -right-6.5 size-5 rounded-full bg-background" />
    </div>
  );
}
