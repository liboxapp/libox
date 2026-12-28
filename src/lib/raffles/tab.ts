'use client';

import { useMemo, useSyncExternalStore } from 'react';
import type { Attempt } from './raffle';

/*
 * What only this tab knows, in its session: it survives a reload and ends when the tab is closed.
 * The orders that were sent and nobody knows whether they were made.
 */

const ATTEMPTS = 'libox_attempts';

const listeners = new Set<() => void>();

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

const storedAttempts = () => sessionStorage.getItem(ATTEMPTS) ?? '{}';
const attemptsOf = (text: string) => JSON.parse(text) as Record<string, Attempt | null>;
const keyOf = (raffle: string, person: string) => `${raffle}/${person}`;

/** Of one person in one raffle. `null` lets it go. */
export function keepAttempt(raffle: string, person: string, attempt: Attempt | null) {
  const attempts = { ...attemptsOf(storedAttempts()), [keyOf(raffle, person)]: attempt };
  sessionStorage.setItem(ATTEMPTS, JSON.stringify(attempts));
  for (const listener of listeners) listener();
}

export const attemptOf = (text: string, raffle: string, person: string) => attemptsOf(text)[keyOf(raffle, person)] ?? null;

/** None until the browser has taken over the page: the server knows nothing about the tab. */
export function useAttempt(raffle: string, person: string): Attempt | null {
  const text = useSyncExternalStore(subscribe, storedAttempts, () => '{}');
  return useMemo(() => attemptOf(text, raffle, person), [text, raffle, person]);
}
