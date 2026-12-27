'use client';

import { useMemo, useSyncExternalStore } from 'react';
import type { Purchase, Raffle } from './raffle';

/*
 * The raffles that this tab knows. They are kept in the session of the tab, which survives a reload
 * and ends when the tab is closed: the service cannot give them back.
 */

const KEY = 'libox_raffles';

/** The purchase in progress of each person, by the id of the person. */
export type TabRaffle = Raffle & { purchases?: Record<string, Purchase> };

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

/** The last one goes first. Creating the same raffle again gives it back, and must not erase what is known. */
export function keepRaffle(raffle: Raffle) {
  const list = raffles(stored());
  if (list.some(({ raffle_id }) => raffle_id === raffle.raffle_id)) return;
  write([raffle, ...list]);
}

export function learnOfRaffle(id: string, learned: Partial<TabRaffle>) {
  write(raffles(stored()).map((raffle) => (raffle.raffle_id === id ? { ...raffle, ...learned } : raffle)));
}

/** `null` starts the purchase again. The rules stay accepted. */
export function learnOfPurchase(id: string, person: string, learned: Purchase | null) {
  const raffle = raffles(stored()).find(({ raffle_id }) => raffle_id === id);
  const known = raffle?.purchases?.[person] ?? {};
  const purchase = learned ? { ...known, ...learned } : { rules: known.rules };
  learnOfRaffle(id, { purchases: { ...raffle?.purchases, [person]: purchase } });
}

/** `null` until the browser has taken over the page: the server knows nothing about the tab. */
export function useTabRaffles(): TabRaffle[] | null {
  const text = useSyncExternalStore(subscribe, stored, () => null);
  return useMemo(() => (text === null ? null : raffles(text)), [text]);
}
