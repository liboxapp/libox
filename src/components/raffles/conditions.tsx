import { ticketsText, type PublishedRaffle } from '@/lib/raffles/raffle';

/** What a person has to know before paying. What the prize costs to receive is not known, and that is said. */
export function Conditions({ raffle }: { raffle: PublishedRaffle }) {
  const { total_tickets, tickets_sold, tickets_available: free, minimum_tickets: minimum, claim_sla_days: claim, delivery_sla_days: delivery } = raffle;
  const days = (count: number) => `${count} ${count === 1 ? 'día' : 'días'}`;
  const facts = [
    [
      'Boletos',
      `${total_tickets} en total, ${tickets_sold} ${tickets_sold === 1 ? 'vendido' : 'vendidos'}.` +
        // Not the total without the sold ones: others may have some reserved.
        (free === null ? '' : free === 0 ? ' No queda ninguno por reservar ahora.' : ` ${free === 1 ? 'Queda' : 'Quedan'} ${free} por reservar.`),
    ],
    ...(minimum === null ? [] : [['Mínimo', `${ticketsText(minimum)}. ${raffle.minimum_reached ? 'Ya se alcanzó.' : 'Con menos, el sorteo se cancela.'}`]]),
    ['Si ganas', `Tienes ${days(claim)} para reclamar el premio. La entrega puede tardar ${days(delivery)}.`],
    ['Si nadie lo reclama', raffle.unclaimed_route === 'REDRAW' ? 'Se sortea otra vez.' : 'El sorteo se cancela.'],
    ['Envío', raffle.shipping_paid_by === 'CLIENT' ? 'Lo paga el organizador.' : 'Lo paga quien gana. Aquí todavía no se informa cuánto cuesta.'],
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
