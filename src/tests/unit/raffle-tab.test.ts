import { beforeEach, describe, expect, it, vi } from 'vitest';
import { attemptOf, keepAttempt, keepForSale, offeredTo, rafflesOf } from '@/lib/raffles/tab';

const RAFFLE = { raffle_id: 'r1', client_id: 'c1', title: 'Sorteo de una bicicleta', status: 'ACTIVE' };
const ATTEMPT = { key: 'k', trace: 't', quantity: '2' };
const session = new Map<string, string>();
const kept = () => rafflesOf(session.get('libox_for_sale') ?? '[]');
const attempt = (raffle: string, person: string) => attemptOf(session.get('libox_attempts') ?? '{}', raffle, person);

beforeEach(() => {
  session.clear();
  vi.stubGlobal('sessionStorage', {
    getItem: (key: string) => session.get(key) ?? null,
    setItem: (key: string, value: string) => session.set(key, value),
  });
  return () => vi.unstubAllGlobals();
});

describe('keepForSale', () => {
  it('puts first the last one that was read, and each one once', () => {
    for (const id of ['r1', 'r2', 'r1']) keepForSale({ ...RAFFLE, raffle_id: id });
    expect(kept().map(({ raffle_id }) => raffle_id)).toEqual(['r1', 'r2']);
  });

  it('keeps the raffle as it was last read', () => {
    keepForSale(RAFFLE);
    keepForSale({ ...RAFFLE, status: 'SOLD_OUT' });
    expect(kept()).toMatchObject([{ ...RAFFLE, status: 'SOLD_OUT' }]);
  });
});

describe('offeredTo', () => {
  const { client_id, ...seen } = RAFFLE;
  const offered = (person: string, own: string[] = []) => offeredTo(kept(), person, own).length;

  it('offers a raffle to whoever does not have its organizer', () => {
    keepForSale(RAFFLE);
    expect([offered('elena'), offered('julia', [client_id])]).toEqual([1, 0]);
  });

  it('offers a raffle that a buyer opened to that buyer, for its organizer is not told', () => {
    keepForSale({ ...seen, buyer: 'elena' });
    expect([offered('elena'), offered('julia', [client_id])]).toEqual([1, 0]);
  });

  it('offers it to every buyer that opened it', () => {
    for (const buyer of ['elena', 'julia', 'elena']) keepForSale({ ...seen, buyer });
    expect([offered('elena'), offered('julia'), offered('rosa')]).toEqual([1, 1, 0]);
  });

  it('goes on knowing the organizer after a buyer opens the raffle', () => {
    keepForSale(RAFFLE);
    keepForSale({ ...seen, buyer: 'elena' });
    expect([offered('elena'), offered('rosa'), offered('julia', [client_id])]).toEqual([1, 1, 0]);
  });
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
