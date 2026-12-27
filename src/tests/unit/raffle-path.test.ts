import { describe, expect, it } from 'vitest';
import { limaDateTime, limaTime, typedSoles } from '@/lib/organizers/raffle-draft';
import {
  attemptAfter,
  currentStep,
  deadEnd,
  purchasePath,
  rafflePath,
  whoseTurn,
  type Purchase,
  type Raffle,
} from '@/lib/raffles/raffle';

const pen = (amount: string) => ({ amount, currency: 'PEN' });

const DRAFT: Raffle = {
  raffle_id: 'r1', prize_id: 'p1', raffle_code: 'LBX-202612-AB12C', trace_id: 't1',
  gross_required: pen('100000'), libox_fee: pen('20000'), client_net: pen('80000'), total_tickets: 100,
  title: 'Sorteo de una bicicleta', prize_title: 'Bicicleta', declared_value: pen('50000'), ticket_price: pen('1000'),
  ends_at: '2027-01-05T18:00:00-05:00', organizer: 'c1', owner: 'julia', status: 'DRAFT',
};
const APPROVED = { outcome: 'APPROVED', minimum: { tickets: 63, amount: pen('62500') } };

describe('currentStep', () => {
  it.each<[string, Partial<Raffle>, string | null]>([
    ['the terms come first', {}, 'terms'],
    ['then the affidavit', { terms: 'Bases' }, 'affidavit'],
    ['then it is sent', { terms: 'Bases', affidavit: true }, 'submit'],
    ['then it is valued', { status: 'PENDING_VALUATION' }, 'valuation'],
    ['an approved value still has to go through', { status: 'PENDING_VALUATION', decision: APPROVED }, 'valuation_gate'],
    ['then Legal', { status: 'PENDING_LEGAL' }, 'legal'],
    ['then it is published', { status: 'PENDING_APPROVAL' }, 'publish'],
    ['and nothing is left', { status: 'ACTIVE' }, null],
  ])('%s', (_name, known, step) => {
    expect(currentStep({ ...DRAFT, ...known })).toBe(step);
  });
});

describe('rafflePath', () => {
  it('keeps both steps of the valuation in one', () => {
    const states = (known: Partial<Raffle>) => rafflePath({ ...DRAFT, ...known }).map(({ state }) => state);

    expect(states({})).toEqual(['done', 'current', 'todo', 'todo', 'todo', 'todo', 'todo']);
    expect(states({ status: 'PENDING_VALUATION' })).toEqual(['done', 'done', 'done', 'done', 'current', 'todo', 'todo']);
    expect(states({ status: 'PENDING_VALUATION', decision: APPROVED }))
      .toEqual(['done', 'done', 'done', 'done', 'current', 'todo', 'todo']);
    expect(states({ status: 'ACTIVE' })).toEqual(Array(7).fill('done'));
  });
});

describe('deadEnd', () => {
  it('is a prize over the limit, or a value that was not approved', () => {
    expect(deadEnd(DRAFT)).toBeNull();
    expect(deadEnd({ ...DRAFT, valuation: { id: 'v1', band: 'V1' }, decision: APPROVED })).toBeNull();
    expect(deadEnd({ ...DRAFT, valuation: { id: 'v1', band: 'V2' } })).toContain('S/ 1,000');
    expect(deadEnd({ ...DRAFT, decision: { outcome: 'AUTO_REJECTED', minimum: null } })).toContain('rechazó');
    expect(deadEnd({ ...DRAFT, decision: { outcome: 'PENDING', minimum: null } })).toContain('otra firma');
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

describe('terms whose answer was lost', () => {
  it('stop the raffle there: publishing needs the text that the database has', () => {
    const signed: Raffle = { ...DRAFT, terms: 'A', affidavit: true };
    expect(currentStep(signed)).toBe('submit');
    expect(currentStep({ ...signed, attempt: { step: 'terms', fields: { content: 'B' } } })).toBe('terms');
  });
});

describe('whoseTurn', () => {
  const person = (id: string, role: string) => ({ id, name: id, role, verified: true, staff: role !== 'Titular' });
  const people = [person('rosa', 'Titular'), person('julia', 'Titular'), person('patricia', 'Valoración'),
    person('hugo', 'Legal'), person('nadia', 'Moderación')];

  it('is the owner of this raffle, or whoever has the role', () => {
    const turns = (['terms', 'affidavit', 'submit', 'valuation', 'valuation_gate', 'legal', 'publish'] as const)
      .map((step) => whoseTurn(step, DRAFT, people)?.id);

    expect(turns).toEqual(['julia', 'julia', 'julia', 'patricia', 'patricia', 'hugo', 'nadia']);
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
