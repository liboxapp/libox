import { beforeEach, describe, expect, it, vi } from 'vitest';
import { attemptOf, keepAttempt } from '@/lib/raffles/tab';

const ATTEMPT = { key: 'k', trace: 't', quantity: '2' };
const session = new Map<string, string>();
const attempt = (raffle: string, person: string) => attemptOf(session.get('libox_attempts') ?? '{}', raffle, person);

beforeEach(() => {
  session.clear();
  vi.stubGlobal('sessionStorage', {
    getItem: (key: string) => session.get(key) ?? null,
    setItem: (key: string, value: string) => session.set(key, value),
  });
  return () => vi.unstubAllGlobals();
});

describe('keepAttempt', () => {
  it('is of one person in one raffle, until it is let go', () => {
    keepAttempt('r1', 'elena', ATTEMPT);
    expect(attempt('r1', 'elena')).toEqual(ATTEMPT);
    expect([attempt('r1', 'julia'), attempt('r2', 'elena')]).toEqual([null, null]);

    keepAttempt('r1', 'elena', null);
    expect(attempt('r1', 'elena')).toBeNull();
  });
});
