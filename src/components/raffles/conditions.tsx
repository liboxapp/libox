import { formatCount } from '@/lib/format';
import { ticketsText, type PublishedRaffle } from '@/lib/raffles/raffle';

/** What a person has to know before paying. What the prize costs to receive is not known, and that is said. */
export function Conditions({ raffle }: { raffle: PublishedRaffle }) {
  const { total_tickets, tickets_sold, tickets_available: free, minimum_tickets: minimum, claim_sla_days: claim, delivery_sla_days: delivery } = raffle;
  const days = (count: number) => `${count} ${count === 1 ? 'día' : 'días'}`;
  const isCancelled = raffle.status === 'CANCELLED';
  // Not the total without the sold ones: others may have some reserved.
  const left = (count: number) => (count === 0 ? ' No queda ninguno por reservar ahora.' : ` ${count === 1 ? 'Queda' : 'Quedan'} ${formatCount(count)} por reservar.`);
  const facts = [
    [
      'Boletos',
      `${formatCount(total_tickets)} en total, ${formatCount(tickets_sold)} ${tickets_sold === 1 ? 'vendido' : 'vendidos'}.` +
        (free === null || !raffle.sale_open ? '' : left(free)),
    ],
    ...(minimum === null ? [] : [['Mínimo', `${ticketsText(minimum)}. ${raffle.minimum_reached ? 'Ya se alcanzó.' : isCancelled ? 'No se alcanzó.' : 'Con menos, el sorteo se cancela.'}`]]),
    ...(isCancelled ? [] : [
      ['Si ganas', `Tienes ${days(claim)} para reclamar el premio. La entrega puede tardar ${days(delivery)}.`],
      ['Si nadie lo reclama', raffle.unclaimed_route === 'REDRAW' ? 'Se sortea otra vez.' : 'El sorteo se cancela.'],
      ['Envío', raffle.shipping_paid_by === 'CLIENT' ? 'Lo paga el organizador.' : 'Lo paga quien gana. Aquí todavía no se informa cuánto cuesta.'],
    ]),
  ];
  return (
    <dl className="grid gap-3 text-caption sm:grid-cols-2 sm:gap-x-6">
      {facts.map(([name, fact]) => (
        <div key={name}>
          <dt className="text-muted-foreground">{name}</dt>
          <dd className="font-medium">{fact}</dd>
        </div>
      ))}
    </dl>
  );
}
