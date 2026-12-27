import Link from 'next/link';
import type { ReactNode } from 'react';
import { StatusBadge } from '@/components/organizers/status-badge';
import { raffleStatusCopy } from '@/lib/organizers/copy';

type Row = { raffle_id: string; title: string; status: string };

export function RaffleRows<Of extends Row>({
  raffles,
  hrefOf,
  detailOf,
}: {
  raffles: Of[];
  hrefOf: (id: string) => string;
  detailOf?: (raffle: Of) => ReactNode;
}) {
  return (
    <ul className="divide-y divide-border rounded-lg bg-card shadow-(--shadow-card)">
      {raffles.map((raffle) => (
        <li
          key={raffle.raffle_id}
          className="relative flex flex-wrap items-center justify-between gap-x-6 gap-y-2 p-4 sm:flex-nowrap transition-colors first:rounded-t-lg last:rounded-b-lg hover:bg-muted/60 has-focus-visible:bg-muted/60 sm:px-6"
        >
          <div className="grid gap-0.5">
            <Link
              href={hrefOf(raffle.raffle_id)}
              className="font-heading font-bold wrap-anywhere outline-none after:absolute after:inset-0 after:rounded-lg focus-visible:after:ring-3 focus-visible:after:ring-ring/50 active:text-primary"
            >
              {raffle.title}
            </Link>
            {detailOf?.(raffle)}
          </div>
          <StatusBadge status={raffleStatusCopy(raffle.status)} />
        </li>
      ))}
    </ul>
  );
}
