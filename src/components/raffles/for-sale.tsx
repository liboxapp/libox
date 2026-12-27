'use client';

import { useEffect } from 'react';
import { BackToList } from '@/components/organizers/page-parts';
import type { Person } from '@/lib/organizers/api';
import { purchasePage } from '@/lib/organizers/copy';
import { hasPurchase, type RaffleForSale } from '@/lib/raffles/raffle';
import { keepForSale, useTabRaffles } from '@/lib/raffles/tab';
import { PurchasePath } from './purchase-path';
import { RaffleRows } from './raffle-rows';

/** Whoever reads a raffle leaves in the tab what a buyer needs of it. */
export function KeepForSale({ raffle }: { raffle: RaffleForSale }) {
  useEffect(() => keepForSale(raffle), [raffle]);
  return null;
}

/** Buying a raffle that the tab knows. Nothing is drawn until the browser says what it knows. */
export function TabPurchase({ id, person }: { id: string; person: Person }) {
  const raffles = useTabRaffles();
  if (!raffles) return <p className="text-muted-foreground">Cargando el sorteo…</p>;
  const raffle = raffles.find(({ raffle_id }) => raffle_id === id);
  if (!raffle) {
    return (
      <div className="grid max-w-xl gap-4">
        <BackToList />
        <h1 className="text-3xl font-extrabold">Este sorteo no está en esta pestaña</h1>
        <p className="text-muted-foreground">
          Quien compra todavía no puede abrir un sorteo por su cuenta. Ábrelo antes en esta pestaña como su titular o como
          personal de Libox, y vuelve a comprar.
        </p>
      </div>
    );
  }
  const isOnSale = raffle.status === 'ACTIVE';
  const isShown = isOnSale || hasPurchase(raffle.purchases?.[person.id]);
  return (
    <div className="grid max-w-2xl gap-8">
      <div className="grid gap-2">
        <BackToList />
        <h1 className="text-3xl font-extrabold">Comprar boletos</h1>
        {isShown && <p className="wrap-anywhere text-muted-foreground">{raffle.title}</p>}
        {!isOnSale && <p className="text-muted-foreground">Este sorteo no vende boletos ahora.</p>}
      </div>
      {isShown && (
        <>
          <PurchasePath raffle={raffle} person={person} />
          <p className="text-sm text-muted-foreground">
            Tu compra solo se recuerda en esta pestaña. Si la cierras, no podrás seguirla.
          </p>
        </>
      )}
    </div>
  );
}

/** The way of a buyer to the raffles: there is no catalog yet. Nobody buys from their own organizers. */
export function TabRaffles({ own }: { own: string[] }) {
  const raffles = useTabRaffles()?.filter(({ client_id }) => !own.includes(client_id));
  if (!raffles?.length) return null;
  return (
    <section className="grid gap-3">
      <h2 className="text-lg font-bold">Comprar en los sorteos de esta pestaña</h2>
      <RaffleRows raffles={raffles} hrefOf={purchasePage} />
    </section>
  );
}
