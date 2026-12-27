import { describe, expect, it } from 'vitest';
import { limaDateTime, limaTime, typedSoles } from '@/lib/organizers/raffle-draft';
import {
  attemptAfter,
  currentStep,
  deadEnd,
  isDone,
  purchasePath,
  rafflePath,
  whoseTurn,
  type Purchase,
  type Raffle,
  type RaffleStep,
  type Valuation,
} from '@/lib/raffles/raffle';

const pen = (amount: string) => ({ amount, currency: 'PEN' });

const DRAFT: Raffle = {
  raffle_id: 'r1', raffle_code: 'LBX-202612-AB12C', raffle_trace_id: 't1', client_id: 'c1', title: 'Sorteo de una bicicleta',
  gross_required: pen('100000'), libox_fee: pen('20000'), client_net: pen('80000'), total_tickets: 100, ticket_price: pen('1000'),
  ends_at: '2027-01-05T23:00:00Z', published_at: null, status: 'DRAFT', affidavit_accepted: false, terms: null, minimum: null,
  prize: { prize_id: 'p1', title: 'Bicicleta', declared_value: pen('50000') }, valuation_id: null, valuation: null,
};
const TERMS = { content: 'Bases' };
const OPEN: Valuation = { valuation_id: 'v1', band: 'V1', outcome: 'PENDING', deviation_bp: null, references: [] };
const APPROVED: Valuation = { ...OPEN, outcome: 'APPROVED', deviation_bp: 0 };
const PUBLISHED = { status: 'ACTIVE', published_at: '2026-12-27T20:00:00Z' };

describe('currentStep', () => {
  it.each<[string, Partial<Raffle>, string | null]>([
    ['the terms come first', {}, 'terms'],
    ['then the affidavit', { terms: TERMS }, 'affidavit'],
    ['then it is sent', { terms: TERMS, affidavit_accepted: true }, 'submit'],
    ['then it is valued', { status: 'PENDING_VALUATION' }, 'valuation'],
    ['an open valuation is still to be decided', { status: 'PENDING_VALUATION', valuation: OPEN }, 'valuation'],
    ['an approved value still has to go through', { status: 'PENDING_VALUATION', valuation: APPROVED }, 'valuation_gate'],
    ['then Legal', { status: 'PENDING_LEGAL' }, 'legal'],
    ['then it is published', { status: 'PENDING_APPROVAL' }, 'publish'],
    ['nothing is left once it is published', PUBLISHED, null],
    ['nor in a status that is not of the path', { status: 'SOLD_OUT' }, null],
  ])('%s', (_name, known, step) => {
    expect(currentStep({ ...DRAFT, ...known })).toBe(step);
  });
});

describe('rafflePath', () => {
  const states = (known: Partial<Raffle>) => rafflePath({ ...DRAFT, ...known }).map(({ state }) => state);

  it('keeps both steps of the valuation in one', () => {
    expect(states({})).toEqual(['done', 'current', 'todo', 'todo', 'todo', 'todo', 'todo']);
    expect(states({ status: 'PENDING_VALUATION' })).toEqual(['done', 'done', 'done', 'done', 'current', 'todo', 'todo']);
    expect(states({ status: 'PENDING_VALUATION', valuation: APPROVED }))
      .toEqual(['done', 'done', 'done', 'done', 'current', 'todo', 'todo']);
  });

  it('is all behind once it was published, whatever came later', () => {
    expect(states(PUBLISHED)).toEqual(Array(7).fill('done'));
    expect(states({ ...PUBLISHED, status: 'CANCELLED' })).toEqual(Array(7).fill('done'));
  });

  it('does not make up the steps of a raffle that left the path before that', () => {
    expect(states({ status: 'REJECTED' })).toEqual(['done', ...Array(6).fill('todo')]);
  });
});

describe('deadEnd', () => {
  const valued = (known: Partial<Valuation>) => deadEnd({ ...DRAFT, status: 'PENDING_VALUATION', valuation: { ...OPEN, ...known } });

  it('is a prize over the limit, or a value that was not approved', () => {
    expect(deadEnd(DRAFT)).toBeNull();
    expect(valued({ outcome: 'APPROVED', deviation_bp: 0 })).toBeNull();
    expect(valued({ band: 'V2' })).toContain('S/ 1,000');
    expect(valued({ outcome: 'AUTO_REJECTED', deviation_bp: 6000 })).toContain('rechazó');
  });

  it('tells a valuation nobody decided from one that was measured and needs another signature', () => {
    expect(valued({})).toBeNull();
    expect(valued({ deviation_bp: 3000 })).toContain('otra firma');
  });

  it('is a raffle that left the path without being published', () => {
    expect(deadEnd({ ...DRAFT, status: 'REJECTED' })).toContain('no puede seguir');
    expect(deadEnd({ ...DRAFT, ...PUBLISHED, status: 'CANCELLED' })).toBeNull();
  });
});

describe('isDone', () => {
  it.each<[RaffleStep, Partial<Raffle>, Partial<Raffle>]>([
    ['affidavit', {}, { affidavit_accepted: true }],
    ['submit', { terms: TERMS, affidavit_accepted: true }, { status: 'PENDING_VALUATION' }],
    ['decision', { status: 'PENDING_VALUATION', valuation: OPEN }, { status: 'PENDING_VALUATION', valuation: APPROVED }],
    ['valuation_gate', { status: 'PENDING_VALUATION', valuation: APPROVED }, { status: 'PENDING_LEGAL', valuation: APPROVED }],
    ['legal', { status: 'PENDING_LEGAL' }, { status: 'PENDING_APPROVAL' }],
    ['publish', { status: 'PENDING_APPROVAL' }, PUBLISHED],
  ])('%s is told from what the database has', (step, before, after) => {
    expect(isDone(step, { ...DRAFT, ...before }, {})).toBe(false);
    expect(isDone(step, { ...DRAFT, ...after }, {})).toBe(true);
  });

  it('has the terms as done only with the very text that was sent', () => {
    const saved = { ...DRAFT, terms: { content: 'A\nB' } };
    expect(isDone('terms', saved, { content: 'A\r\nB' })).toBe(true);
    expect(isDone('terms', saved, { content: 'A' })).toBe(false);
  });

  it('never says that a price is there', () => {
    expect(isDone('reference', { ...DRAFT, valuation: OPEN }, {})).toBe(false);
  });
});

describe('attemptAfter', () => {
  const now = { step: 'submit' };
  const before = { step: 'terms' };

  it('keeps what was sent only while nobody knows whether it was done', () => {
    expect(attemptAfter('lost', now, null)).toBe(now);
    expect(attemptAfter(undefined, now, before)).toBeNull();
  });

  it('leaves everything as it was when it never went out', () => {
    expect(attemptAfter('unsent', now, before)).toBe(before);
    expect(attemptAfter('unsent', now, undefined)).toBeNull();
  });
});

describe('whoseTurn', () => {
  const person = (id: string, role: string) => ({ id, name: id, role, verified: true, staff: role !== 'Titular' });
  const people = [person('julia', 'Titular'), person('patricia', 'Valoración'), person('hugo', 'Legal'), person('nadia', 'Moderación')];

  it('is whoever has the role, and nobody in particular when it is the owner', () => {
    const turns = (['terms', 'affidavit', 'submit', 'valuation', 'valuation_gate', 'legal', 'publish'] as const)
      .map((step) => whoseTurn(step, people)?.id);

    expect(turns).toEqual([undefined, undefined, undefined, 'patricia', 'patricia', 'hugo', 'nadia']);
  });
});

describe('purchasePath', () => {
  it.each<[boolean, Purchase, string[]]>([
    [false, {}, ['current', 'todo', 'todo', 'todo']],
    [true, {}, ['done', 'current', 'todo', 'todo']],
    [true, { rules: true }, ['done', 'done', 'current', 'todo']],
    [true, { rules: true, order: { order_id: 'o1', quantity: 1, cash_amount: pen('1000'), reserved_until: null, trace: 't' } },
      ['done', 'done', 'done', 'current']],
  ])('with the identity verified %s and %o', (verified, purchase, states) => {
    expect(purchasePath(verified, purchase).map(({ state }) => state)).toEqual(states);
  });
});

describe('typedSoles', () => {
  it.each([['50000', '500.00'], ['5', '0.05'], ['123456789012345678901', '1234567890123456789.01']])(
    'writes %s cents as %s, without a float', (amount, typed) => {
      expect(typedSoles(pen(amount))).toBe(typed);
    },
  );
});

describe('limaTime', () => {
  it('is the hour of Lima, wherever it is read', () => {
    expect(limaTime('2026-12-27T23:32:10Z')).toBe('18:32');
    expect(limaDateTime('2027-01-06T01:00:00Z')).toBe('5 de enero a las 20:00');
  });
});
