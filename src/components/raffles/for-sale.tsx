'use client';

import { useEffect } from 'react';
import { purchasePage } from '@/lib/organizers/copy';
import type { RaffleForSale } from '@/lib/raffles/raffle';
import { keepForSale, offeredTo, useTabRaffles } from '@/lib/raffles/tab';
import { RaffleRows } from './raffle-rows';

/** Whoever opens a raffle leaves in the tab the way to buy it. */
export function KeepForSale({ raffle, buyer }: { raffle: RaffleForSale; buyer?: string }) {
  useEffect(() => keepForSale({ ...raffle, buyer }), [raffle, buyer]);
  return null;
}

/** The way of a buyer to the raffles: there is no catalog yet. */
export function TabRaffles({ person, own }: { person: string; own: string[] }) {
  const raffles = offeredTo(useTabRaffles(), person, own);
  if (!raffles.length) return null;
  return (
    <section className="grid gap-3">
      <h2 className="text-lg font-bold">Comprar en los sorteos de esta pestaña</h2>
      <RaffleRows raffles={raffles} hrefOf={purchasePage} />
    </section>
  );
}
