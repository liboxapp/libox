'use client';

import { useMemo, useSyncExternalStore } from 'react';
import type { Attempt, RaffleForSale } from './raffle';

/*
 * What only this tab knows, in its session: it survives a reload and ends when the tab is closed.
 * The raffles that were read in it, for there is no catalog yet, and the orders that were sent and
 * nobody knows whether they were made.
 */

const RAFFLES = 'libox_for_sale';
const ATTEMPTS = 'libox_attempts';

/** With whoever opened it to buy. */
export type TabRaffle = RaffleForSale & { buyers?: string[] };

const listeners = new Set<() => void>();

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

const storedRaffles = () => sessionStorage.getItem(RAFFLES) ?? '[]';
const storedAttempts = () => sessionStorage.getItem(ATTEMPTS) ?? '{}';
export const rafflesOf = (text: string) => JSON.parse(text) as TabRaffle[];
const attemptsOf = (text: string) => JSON.parse(text) as Record<string, Attempt | null>;
const keyOf = (raffle: string, person: string) => `${raffle}/${person}`;

function write(key: string, value: unknown) {
  sessionStorage.setItem(key, JSON.stringify(value));
  for (const listener of listeners) listener();
}

/** The last one that was read goes first. What other people knew of it stays. */
export function keepForSale({ buyer, ...raffle }: RaffleForSale & { buyer?: string }) {
  const list = rafflesOf(storedRaffles());
  const isIt = ({ raffle_id }: RaffleForSale) => raffle_id === raffle.raffle_id;
  const known = list.find(isIt);
  const buyers = [...new Set([...(known?.buyers ?? []), ...(buyer ? [buyer] : [])])];
  write(RAFFLES, [{ ...known, ...raffle, buyers }, ...list.filter((other) => !isIt(other))]);
}

/** Nobody buys from their own organizers. */
export const offeredTo = (raffles: TabRaffle[], person: string, own: string[]) =>
  raffles.filter(({ client_id, buyers }) => (client_id === undefined ? buyers?.includes(person) : !own.includes(client_id)));

/** Of one person in one raffle. `null` lets it go. */
export function keepAttempt(raffle: string, person: string, attempt: Attempt | null) {
  write(ATTEMPTS, { ...attemptsOf(storedAttempts()), [keyOf(raffle, person)]: attempt });
}

export const attemptOf = (text: string, raffle: string, person: string) => attemptsOf(text)[keyOf(raffle, person)] ?? null;

/** Empty until the browser has taken over the page: the server knows nothing about the tab. */
export function useTabRaffles(): TabRaffle[] {
  const text = useSyncExternalStore(subscribe, storedRaffles, () => '[]');
  return useMemo(() => rafflesOf(text), [text]);
}

export function useAttempt(raffle: string, person: string): Attempt | null {
  const text = useSyncExternalStore(subscribe, storedAttempts, () => '{}');
  return useMemo(() => attemptOf(text, raffle, person), [text, raffle, person]);
}
