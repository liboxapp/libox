import type { ReactNode } from 'react';
import { solesOf } from '@/lib/organizers/raffle-draft';
import type { Raffle } from '@/lib/raffles/raffle';
import { cn } from '@/lib/utils';

/** A ticket: the body, and beyond the perforation the stub with what identifies it. */
export function Ticket({
  label,
  stacked = false,
  stub,
  children,
}: {
  label: string;
  /** The stub goes below at any width. */
  stacked?: boolean;
  stub: ReactNode;
  children: ReactNode;
}) {
  return (
    <section
      aria-label={label}
      className={cn('grid rounded-lg bg-card shadow-decision', !stacked && 'sm:grid-cols-[minmax(0,1fr)_15rem]')}
    >
      <div className="grid content-start gap-5 p-5 sm:p-6">{children}</div>
      <dl
        className={cn(
          'grid content-start gap-5 border-t-2 border-dashed border-border p-5 sm:p-6',
          !stacked && 'sm:border-t-0 sm:border-l-2',
        )}
      >
        {stub}
      </dl>
    </section>
  );
}

export function StubLine({ label, testId, children }: { label: string; testId?: string; children: ReactNode }) {
  return (
    <div className="grid gap-1">
      <dt className="text-caption text-muted-foreground">{label}</dt>
      <dd data-testid={testId} className="text-h3 tabular-nums">
        {children}
      </dd>
    </div>
  );
}

/** The numbers somebody plays with. There can be a thousand. */
export function TicketNumbers({ label, numbers }: { label: string; numbers: number[] }) {
  if (numbers.length === 0) return null;
  return (
    <div className="grid gap-2">
      <h3 className="text-caption font-medium text-muted-foreground">{label}</h3>
      <ul
        aria-label={label}
        tabIndex={numbers.length > MANY ? 0 : undefined}
        className="flex max-h-48 flex-wrap gap-2 overflow-y-auto rounded-md"
      >
        {numbers.map((number) => (
          <li key={number} className="min-w-11 rounded-md bg-muted px-2.5 py-1.5 text-center font-bold tabular-nums">
            {number}
          </li>
        ))}
      </ul>
    </div>
  );
}
/** From here on the list may scroll, and the keyboard has to reach it. */
const MANY = 12;

/**
 * The accounts as the database worked them out. They are the ones of collecting what the organizer
 * asked for. The raffle can go on with less, and selling every ticket can bring more, as tickets
 * are rounded up.
 */
export function RaffleAccounts({ raffle }: { raffle: Raffle }) {
  return (
    <Ticket
      label="Cuentas del sorteo"
      stacked
      stub={
        <>
          <StubLine label="Código público" testId="raffle-code">
            <span className="select-all">{raffle.raffle_code}</span>
          </StubLine>
          <StubLine label="Boletos" testId="raffle-tickets">
            {raffle.total_tickets}
          </StubLine>
        </>
      }
    >
      <dl data-testid="raffle-accounts" className="grid gap-3">
        <Amount label="Recaudación que hace falta">{solesOf(raffle.gross_required)}</Amount>
        <Amount label="Comisión de Libox">{solesOf(raffle.libox_fee)}</Amount>
        <Amount label="Con esa recaudación, recibe el organizador" strong>
          {solesOf(raffle.client_net)}
        </Amount>
      </dl>
      <p className="text-caption text-secondary-foreground">Si se vende menos, recibe menos.</p>
    </Ticket>
  );
}

/** The amount goes below when both do not fit on a line: the room of the label grows with the text, for no word to break. */
function Amount({ label, strong = false, children }: { label: string; strong?: boolean; children: ReactNode }) {
  return (
    <div className={cn('flex flex-wrap items-baseline gap-x-4', strong && 'border-t border-border pt-3 font-bold')}>
      <dt className={cn('grow basis-[6.5rem]', !strong && 'text-secondary-foreground')}>{label}</dt>
      <dd className="ml-auto text-right tabular-nums">{children}</dd>
    </div>
  );
}
