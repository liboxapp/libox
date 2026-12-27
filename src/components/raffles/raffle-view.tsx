'use client';

import Link from 'next/link';
import type { ReactNode } from 'react';
import { BackLink, BackToList } from '@/components/organizers/page-parts';
import { StatusBadge } from '@/components/organizers/status-badge';
import { buttonVariants } from '@/components/ui/button';
import type { Person } from '@/lib/organizers/api';
import { rafflePage, raffleStatusCopy } from '@/lib/organizers/copy';
import { useTabRaffles, type TabRaffle } from '@/lib/raffles/tab';
import { cn } from '@/lib/utils';
import { PurchasePath } from './purchase-path';
import { RafflePath } from './raffle-path';
import { TurnOf } from './step-parts';
import { RaffleAccounts } from './ticket';

type Viewer = { person: Person; people: Person[] };

/** Finds the raffle in the tab. Nothing is drawn until the browser says what the tab knows. */
function FromTab({ id, children }: { id: string; children: (raffle: TabRaffle) => ReactNode }) {
  const raffles = useTabRaffles();
  if (!raffles) return <p className="text-muted-foreground">Cargando el sorteo…</p>;
  const raffle = raffles.find(({ raffle_id }) => raffle_id === id);
  if (raffle) return children(raffle);
  return (
    <div className="grid max-w-xl gap-4">
      <BackToList />
      <h1 className="text-3xl font-extrabold">Este sorteo no está en esta pestaña</h1>
      <p className="text-muted-foreground">
        Por ahora, un sorteo solo se puede seguir en la pestaña donde se creó y mientras no se cierre.
      </p>
    </div>
  );
}

export function RaffleView({ id, person, people }: Viewer & { id: string }) {
  return (
    <FromTab id={id}>
      {(raffle) => (
        <div className="grid gap-8">
          <div className="grid justify-items-start gap-2">
            <BackToList />
            <h1 className="text-3xl font-extrabold wrap-anywhere">{raffle.title}</h1>
            <StatusBadge status={raffleStatusCopy(raffle.status)} testId="raffle-status" />
          </div>
          <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_20rem] lg:gap-14">
            <div className="grid content-start gap-8">
              <RafflePath raffle={raffle} person={person} people={people} />
              {raffle.status === 'ACTIVE' && (
                <Link
                  href={`${rafflePage(id)}/comprar`}
                  className={cn(buttonVariants(), 'w-full sm:ml-12 sm:w-auto sm:justify-self-start')}
                >
                  Comprar boletos
                </Link>
              )}
            </div>
            <div className="grid content-start gap-4 lg:sticky lg:top-10 lg:self-start">
              {/* What the organizer earns is not for a buyer. */}
              {(person.staff || person.id === raffle.owner) && <RaffleAccounts raffle={raffle} />}
              <p className="text-sm text-muted-foreground">
                Este sorteo solo se recuerda en esta pestaña. Si la cierras, no podrás seguirlo.
              </p>
            </div>
          </div>
        </div>
      )}
    </FromTab>
  );
}

export function PurchaseView({ id, person, people }: Viewer & { id: string }) {
  return (
    <FromTab id={id}>
      {(raffle) => {
        const refusal = whyNotBuy(raffle, person);
        return (
          <div className="grid max-w-2xl gap-8">
            <div className="grid gap-2">
              <BackLink href={rafflePage(id)}>{raffle.title}</BackLink>
              <h1 className="text-3xl font-extrabold">Comprar boletos</h1>
              {refusal && <p className="text-muted-foreground">{refusal}</p>}
            </div>
            {!refusal && <PurchasePath raffle={raffle} person={person} />}
            {refusal && raffle.status === 'ACTIVE' && (
              <TurnOf person={people.find(({ role }) => role === 'Compradora')} />
            )}
          </div>
        );
      }}
    </FromTab>
  );
}

function whyNotBuy(raffle: TabRaffle, person: Person): string | null {
  if (raffle.status !== 'ACTIVE') return 'Este sorteo todavía no vende boletos.';
  if (person.staff) return 'El personal de Libox no puede comprar boletos.';
  if (person.id === raffle.owner) return 'No puedes comprar boletos de tu propio sorteo.';
  return null;
}

/** The way back to the raffles of this tab. There is no other: the service gives no list of them. */
export function TabRaffles({ organizer }: { organizer?: string }) {
  const raffles = useTabRaffles()?.filter((raffle) => !organizer || raffle.organizer === organizer);
  if (!raffles?.length) return null;
  return (
    <section className="grid gap-3">
      <h2 className="text-lg font-bold">Sorteos de esta pestaña</h2>
      <ul className="divide-y divide-border rounded-lg bg-card shadow-(--shadow-card)">
        {raffles.map(({ raffle_id: id, title, status }) => (
          <li
            key={id}
            className="relative flex flex-wrap items-center justify-between gap-x-6 gap-y-2 p-4 transition-colors first:rounded-t-lg last:rounded-b-lg hover:bg-muted/60 has-focus-visible:bg-muted/60 sm:px-6"
          >
            <Link
              href={rafflePage(id)}
              className="font-heading font-bold wrap-anywhere outline-none after:absolute after:inset-0 after:rounded-lg focus-visible:after:ring-3 focus-visible:after:ring-ring/50 active:text-primary"
            >
              {title}
            </Link>
            <StatusBadge status={raffleStatusCopy(status)} />
          </li>
        ))}
      </ul>
    </section>
  );
}
