'use client';

import { useMemo, useSyncExternalStore } from 'react';
import type { Purchase, RaffleForSale } from './raffle';

/*
 * The raffles for sale that this tab knows, with what each person is buying. A buyer cannot read a
 * raffle nor an order yet, so they are kept in the session of the tab, which survives a reload and
 * ends when the tab is closed.
 */

const KEY = 'libox_for_sale';

/** The purchase in progress of each person, by the id of the person. */
export type TabRaffle = RaffleForSale & { purchases?: Record<string, Purchase> };

const listeners = new Set<() => void>();

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

const stored = () => sessionStorage.getItem(KEY) ?? '[]';
const raffles = (text: string) => JSON.parse(text) as TabRaffle[];

function write(list: TabRaffle[]) {
  sessionStorage.setItem(KEY, JSON.stringify(list));
  for (const listener of listeners) listener();
}

/** The last one that was read goes first. What was being bought of it stays. */
export function keepForSale(raffle: RaffleForSale) {
  const list = raffles(stored());
  const isIt = ({ raffle_id }: RaffleForSale) => raffle_id === raffle.raffle_id;
  write([{ ...list.find(isIt), ...raffle }, ...list.filter((other) => !isIt(other))]);
}

/** `null` starts the purchase again. The rules stay accepted. */
export function learnOfPurchase(id: string, person: string, learned: Purchase | null) {
  write(
    raffles(stored()).map((raffle) => {
      if (raffle.raffle_id !== id) return raffle;
      const known = raffle.purchases?.[person] ?? {};
      const purchase = learned ? { ...known, ...learned } : { rules: known.rules };
      return { ...raffle, purchases: { ...raffle.purchases, [person]: purchase } };
    }),
  );
}

/** `null` until the browser has taken over the page: the server knows nothing about the tab. */
export function useTabRaffles(): TabRaffle[] | null {
  const text = useSyncExternalStore(subscribe, stored, () => null);
  return useMemo(() => (text === null ? null : raffles(text)), [text]);
}
