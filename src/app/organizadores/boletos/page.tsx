import type { Metadata } from 'next';
import Link from 'next/link';
import { Notice } from '@/components/organizers/form-parts';
import { BackToList, ServiceFailure } from '@/components/organizers/page-parts';
import { StatusBadge } from '@/components/organizers/status-badge';
import { StubLine, Ticket, TicketNumbers } from '@/components/raffles/ticket';
import { buttonVariants } from '@/components/ui/button';
import { purchasePage, raffleStatusCopy, ticketsPage } from '@/lib/organizers/copy';
import { currentPerson } from '@/lib/organizers/local';
import { limaDateTime } from '@/lib/organizers/raffle-draft';
import { fetchHoldings } from '@/lib/raffles/api';
import type { Holding } from '@/lib/raffles/raffle';
import { cn } from '@/lib/utils';

export const metadata: Metadata = { title: 'Mis boletos' };

const pageLink = cn(buttonVariants({ variant: 'outline' }), 'w-full border-muted-foreground/40 bg-card sm:w-auto');

export default async function TicketsPage({ searchParams }: PageProps<'/organizadores/boletos'>) {
  const { desde } = await searchParams;
  const cursor = typeof desde === 'string' ? desde : undefined;
  const current = await currentPerson();
  if (!current.ok) return <ServiceFailure message={current.message} />;
  const found = await fetchHoldings(current.data.person.id, cursor);
  if (!found.ok && !(cursor && found.status === 400)) return <ServiceFailure message={found.message} />;
  const { items, next_cursor: next } = found.ok ? found.data : { items: [], next_cursor: null };

  return (
    <div className="grid max-w-3xl gap-6">
      <div className="grid gap-2">
        <BackToList />
        <h1 className="text-3xl font-extrabold">Mis boletos</h1>
      </div>
      {!found.ok && <Notice>Esta página de la lista no existe. Vuelve al principio.</Notice>}
      {found.ok && items.length === 0 && (
        <p className="text-muted-foreground">
          {cursor ? 'No hay más boletos.' : 'Todavía no tienes boletos. Aparecerán aquí cuando pagues una compra.'}
        </p>
      )}
      {items.map((holding) => (
        <HoldingTicket key={holding.raffle_id} holding={holding} />
      ))}
      {(cursor || next) && (
        <nav aria-label="Páginas de boletos" className="flex flex-wrap gap-3">
          {cursor && (
            <Link href={ticketsPage()} className={pageLink}>
              Ver los más recientes
            </Link>
          )}
          {next && (
            <Link href={ticketsPage(next)} className={pageLink}>
              Ver los anteriores
            </Link>
          )}
        </nav>
      )}
    </div>
  );
}

function HoldingTicket({ holding }: { holding: Holding }) {
  const { tickets, own_tickets, own_tickets_in_force } = holding;
  const numbersThat = (...statuses: string[]) =>
    tickets.filter(({ status }) => statuses.includes(status)).map(({ ticket_number }) => ticket_number);
  const isCut = own_tickets > tickets.length;
  return (
    <Ticket
      label={holding.title}
      stub={
        <>
          <StubLine label="Boletos en juego" testId="tickets-in-force">
            {own_tickets_in_force}
          </StubLine>
          <StubLine label="Código del sorteo">
            <span className="select-all">{holding.raffle_code}</span>
          </StubLine>
        </>
      }
    >
      <div className="grid justify-items-start gap-2">
        <h2 className="text-xl font-bold wrap-anywhere">
          <Link
            href={purchasePage(holding.raffle_id)}
            className="rounded-sm underline-offset-4 outline-none hover:underline focus-visible:ring-3 focus-visible:ring-ring/50 active:text-primary"
          >
            {holding.title}
          </Link>
        </h2>
        <StatusBadge status={raffleStatusCopy(holding.status)} />
      </div>
      <TicketNumbers label="Tus números" numbers={numbersThat('ISSUED')} />
      <TicketNumbers label="Anulados, ya no participan" numbers={numbersThat('VOIDED')} />
      <TicketNumbers label="Devueltos, ya no participan" numbers={numbersThat('REFUNDED')} />
      <p className="text-sm text-muted-foreground">
        Cierre de la venta: {limaDateTime(holding.ends_at)}.
        {isCut && ` Aquí se ven ${tickets.length} de tus ${own_tickets} boletos.`}
      </p>
    </Ticket>
  );
}
