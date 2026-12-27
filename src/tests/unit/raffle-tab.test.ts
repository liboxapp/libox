import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { RaffleForSale } from '@/lib/raffles/raffle';
import { keepForSale, learnOfPurchase } from '@/lib/raffles/tab';

const RAFFLE: RaffleForSale = {
  raffle_id: 'r1', raffle_code: 'LBX-202612-AB12C', client_id: 'c1', title: 'Sorteo de una bicicleta', status: 'ACTIVE', prize_title: 'Bicicleta',
  ticket_price: { amount: '1000', currency: 'PEN' }, ends_at: '2027-01-05T23:00:00Z', terms: 'Bases',
};
const session = new Map<string, string>();
const kept = () => JSON.parse([...session.values()][0]);

beforeEach(() => {
  session.clear();
  vi.stubGlobal('sessionStorage', {
    getItem: (key: string) => session.get(key) ?? null,
    setItem: (key: string, value: string) => session.set(key, value),
  });
  return () => vi.unstubAllGlobals();
});

describe('keepForSale', () => {
  it('goes on with what each person was buying when the raffle is read again', () => {
    const attempt = { key: 'k', trace: 't', quantity: '2' };
    keepForSale(RAFFLE);
    learnOfPurchase('r1', 'elena', { rules: true, attempt });
    keepForSale({ ...RAFFLE, status: 'SOLD_OUT' });

    expect(kept()).toEqual([{ ...RAFFLE, status: 'SOLD_OUT', purchases: { elena: { rules: true, attempt } } }]);
  });

  it('puts first the last one that was read, and each one once', () => {
    for (const id of ['r1', 'r2', 'r1']) keepForSale({ ...RAFFLE, raffle_id: id });
    expect(kept().map(({ raffle_id }: RaffleForSale) => raffle_id)).toEqual(['r1', 'r2']);
  });
});
