import Link from '@/components/link';
import { BackLink } from '@/components/organizers/page-parts';
import { StatusBadge } from '@/components/organizers/status-badge';
import { buttonVariants } from '@/components/ui/button';
import { catalogPage, purchasePage, raffleStatusCopy } from '@/lib/organizers/copy';
import { limaDateTime, solesOf } from '@/lib/organizers/raffle-draft';
import { saleHour, shownStatus, whyNotForSale, type PublishedRaffle } from '@/lib/raffles/raffle';
import { cn } from '@/lib/utils';
import { Conditions } from './conditions';
import { TermsText } from './step-parts';
import { StubLine, Ticket } from './ticket';
import { TicketsSold } from './tickets-sold';

/** What anybody may know of a raffle. The cost and the tickets come before the way to buy (PRD, PU-03). */
export function PublicRaffle({ raffle, now }: { raffle: PublishedRaffle; now: Date }) {
  const { prize, terms } = raffle;
  const closing = saleHour(raffle, now);
  const notForSale = whyNotForSale(raffle, now);

  return (
    <article className="grid gap-8">
      <header className="grid justify-items-start gap-2">
        <BackLink href={catalogPage()}>Sorteos</BackLink>
        <h1 className="text-h1 wrap-anywhere">{raffle.title}</h1>
        {raffle.organizer && <p className="text-secondary-foreground wrap-anywhere">Lo organiza {raffle.organizer.display_name}</p>}
        <StatusBadge status={raffleStatusCopy(shownStatus(raffle, now))} testId="raffle-status" />
      </header>
      <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_20rem] lg:gap-14">
        <div className="lg:sticky lg:top-24 lg:order-last lg:self-start">
          <Ticket
            label="El boleto"
            stacked
            stub={
              <>
                {closing && <StubLine label={closing}>{limaDateTime(raffle.ends_at)}</StubLine>}
                <StubLine label="Código público" testId="raffle-code">
                  <span className="select-all">{raffle.raffle_code}</span>
                </StubLine>
              </>
            }
          >
            <p className="flex flex-wrap items-baseline gap-x-4">
              <span className="grow basis-[6.5rem] text-secondary-foreground">Precio del boleto</span>
              <span className="ml-auto text-right text-money tabular-nums">{solesOf(raffle.ticket_price)}</span>
            </p>
            <TicketsSold sold={raffle.tickets_sold} total={raffle.total_tickets} />
            {notForSale && <p className="text-secondary-foreground">{notForSale}</p>}
            <Link href={purchasePage(raffle.raffle_id)} className={cn(buttonVariants({ variant: notForSale ? 'outline' : 'default' }), 'w-full')}>
              {notForSale ? 'Ver mi compra' : 'Comprar boletos'}
            </Link>
          </Ticket>
        </div>
        <div className="grid content-start gap-8">
          {prize && (
            <section aria-labelledby="premio" className="grid gap-2">
              <h2 id="premio" className="text-h2">
                El premio
              </h2>
              <p className="text-h3 wrap-anywhere">{prize.title}</p>
              {prize.description && <p className="whitespace-pre-wrap wrap-anywhere">{prize.description}</p>}
              {prize.approved_value && (
                <p className="text-secondary-foreground">Valor aprobado por Libox: {solesOf(prize.approved_value)}</p>
              )}
            </section>
          )}
          <section aria-labelledby="condiciones" className="grid gap-3">
            <h2 id="condiciones" className="text-h2">
              Condiciones
            </h2>
            <Conditions raffle={raffle} />
          </section>
          {terms && (
            <section aria-labelledby="bases" className="grid gap-3">
              <h2 id="bases" className="text-h2">
                Bases
              </h2>
              <TermsText>{terms.content}</TermsText>
              <p className="text-caption text-secondary-foreground">
                Huella del texto (SHA-256): <span className="wrap-anywhere select-all">{terms.content_hash}</span>
              </p>
            </section>
          )}
        </div>
      </div>
    </article>
  );
}
