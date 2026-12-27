import { describe, expect, it } from 'vitest';
import { raffleStatusCopy } from '@/lib/organizers/copy';
import { limaDateTime, limaTime, typedSoles } from '@/lib/organizers/raffle-draft';
import {
  attemptAfter,
  canAccept,
  currentStep,
  deadEnd,
  enoughPrices,
  forSale,
  isDone,
  isLive,
  isSelling,
  outcomeOf,
  purchasePath,
  rafflePath,
  takesPayment,
  whoseTurn,
  whyBlocked,
  type Order,
  type PendingDocument,
  type Raffle,
  type Reference,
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
const OPEN: Valuation = { valuation_id: 'v1', band: 'V1', outcome: 'PENDING', deviation_bp: null, approved_value: null, references: [] };
const APPROVED: Valuation = { ...OPEN, outcome: 'APPROVED', deviation_bp: 0, approved_value: pen('50000') };
const PRICE: Reference = {
  reference_id: 'x1', source_name: 'Comercio Uno', source_url: 'https://uno.test/bici', price: pen('125050'), captured_on: '2026-12-27', author_party: 'LIBOX',
};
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

describe('raffleStatusCopy', () => {
  it.each([
    'DRAFT', 'PENDING_VALUATION', 'PENDING_LEGAL', 'PENDING_APPROVAL', 'SCHEDULED', 'ACTIVE', 'PAUSED', 'SUSPENDED_MARKET', 'SOLD_OUT', 'ENDED_TIME',
    'THRESHOLD_REACHED', 'THRESHOLD_FAILED', 'MILESTONE_REACHED', 'READY_TO_DRAW', 'POOL_FROZEN', 'DRAW_EXECUTED', 'IN_RESOLUTION', 'DELIVERY_ATTESTED',
    'SETTLED', 'CLOSED', 'CANCELLED', 'REJECTED',
  ])('says %s in Spanish', (status) => {
    expect(raffleStatusCopy(status).text).not.toMatch(/_|^[A-Z]+$/);
  });
});

describe('rafflePath', () => {
  const states = (known: Partial<Raffle>) => rafflePath({ ...DRAFT, affidavit_accepted: true, ...known }).map(({ state }) => state);

  it('keeps both steps of the valuation in one', () => {
    expect(states({ affidavit_accepted: false })).toEqual(['done', 'current', 'todo', 'todo', 'todo', 'todo', 'todo']);
    expect(states({ status: 'PENDING_VALUATION' })).toEqual(['done', 'done', 'done', 'done', 'current', 'todo', 'todo']);
    expect(states({ status: 'PENDING_VALUATION', valuation: APPROVED }))
      .toEqual(['done', 'done', 'done', 'done', 'current', 'todo', 'todo']);
  });

  it('is all behind once it was published, whatever came later', () => {
    expect(states(PUBLISHED)).toEqual(Array(7).fill('done'));
    expect(states({ ...PUBLISHED, status: 'CANCELLED' })).toEqual(Array(7).fill('done'));
  });

  it('does not say that the affidavit is done while it is not', () => {
    const waiting = { status: 'PENDING_APPROVAL', affidavit_accepted: false };
    expect(states(waiting)).toEqual(['done', 'done', 'current', 'done', 'done', 'done', 'current']);
    expect(states({ ...waiting, status: 'PENDING_VALUATION', valuation: { ...OPEN, band: 'V2' } }))
      .toEqual(['done', 'done', 'todo', 'done', 'current', 'todo', 'todo']);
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

  it('has the value as approved only for the amount that was sent', () => {
    const approved = { ...DRAFT, status: 'PENDING_VALUATION', valuation: APPROVED };
    expect(isDone('decision', approved, { approved_value: '500' })).toBe(true);
    expect(isDone('decision', { ...approved, status: 'PENDING_LEGAL' }, { approved_value: '500.00' })).toBe(true);
    expect(isDone('decision', approved, { approved_value: '400' })).toBe(false);
    expect(isDone('decision', { ...approved, valuation: OPEN }, { approved_value: '500' })).toBe(false);
    // Whoever cannot read the valuation is not told that it was that amount.
    expect(isDone('decision', { ...approved, status: 'PENDING_LEGAL', valuation: null }, { approved_value: '500' })).toBe(false);
  });

  it('has a price as added only when the very same one is in the list', () => {
    const priced = { ...DRAFT, valuation: { ...OPEN, references: [PRICE] } };
    const sent = { source_name: ' Comercio Uno ', source_url: 'https://uno.test/bici', price: '1,250.50', captured_on: '2026-12-27' };
    expect(isDone('reference', priced, sent)).toBe(true);
    for (const other of [{ source_name: 'Comercio Dos' }, { source_url: 'https://uno.test/otra' }, { price: '1250' }, { captured_on: '2026-12-26' }]) {
      expect(isDone('reference', priced, { ...sent, ...other })).toBe(false);
    }
    expect(isDone('reference', { ...priced, valuation: { ...OPEN, references: [{ ...PRICE, author_party: 'CLIENT' }] } }, sent)).toBe(false);
    expect(isDone('reference', DRAFT, sent)).toBe(false);
  });
});

describe('enoughPrices', () => {
  it('counts the prices of Libox, and not those of the organizer', () => {
    const own = { ...PRICE, author_party: 'CLIENT' };
    expect(enoughPrices([PRICE, own, own])).toBe(false);
    expect(enoughPrices([PRICE, { ...PRICE, source_name: 'Comercio Dos' }, own])).toBe(true);
  });
});

describe('forSale', () => {
  it('leaves out what a buyer may not know', () => {
    expect(forSale({ ...DRAFT, ...PUBLISHED, terms: TERMS })).toEqual({
      raffle_id: 'r1', client_id: 'c1', title: 'Sorteo de una bicicleta', status: 'ACTIVE',
    });
  });
});

const ORDER: Order = {
  order_id: 'o1', quantity: 2, status: 'PENDING_PAYMENT', purchase_state: 'RESERVED', cash_amount: pen('2000'), reserved_until: '2026-12-27T20:00:00Z',
  order_trace_id: 't', payment_reference: null, payment_status: null, ticket_numbers: [], tickets_in_force: 0,
};
const RULES: PendingDocument = { document_code: 'RAFFLE_RULES', title: 'Reglamento', version_id: 'v1', body_hash: 'h1', reason: 'NO_ACEPTADA' };

describe('isSelling', () => {
  const now = new Date('2026-12-27T20:00:00Z');
  const sells = (status: string, ends_at = '2027-01-05T23:00:00Z') => isSelling({ status, ends_at }, now);

  it('goes on once the minimum is reached, and stops with the status or with the hour', () => {
    expect(['ACTIVE', 'THRESHOLD_REACHED'].map((status) => sells(status))).toEqual([true, true]);
    expect(['PAUSED', 'SOLD_OUT', 'ENDED_TIME', 'SUSPENDED_MARKET', 'CANCELLED'].some((status) => sells(status))).toBe(false);
    expect(sells('ACTIVE', '2026-12-27T20:00:00Z')).toBe(false);
  });
});

describe('takesPayment', () => {
  const now = new Date('2026-12-27T19:00:00Z');
  const raffle = { status: 'ACTIVE', ends_at: '2027-01-05T23:00:00Z', tickets_available: 2 as number | null };
  const late = { reserved_until: '2026-12-27T18:00:00Z' };
  const over = { ends_at: '2026-12-27T19:00:00Z' };
  it.each<[string, Partial<typeof raffle>, Partial<Order>, boolean]>([
    ['a raffle that sells', {}, {}, true],
    ['its minimum reached', { status: 'THRESHOLD_REACHED' }, {}, true],
    ['a pause', { status: 'PAUSED' }, late, true],
    ['the sale over and the reservation in time', { status: 'ENDED_TIME' }, {}, true],
    ['the hour gone and the reservation in time', over, {}, true],
    ['the sale over and the reservation late', { status: 'SOLD_OUT' }, late, false],
    ['the hour gone and the reservation late', over, late, false],
    ['the hour gone in a pause', { status: 'PAUSED', ...over }, late, false],
    ['the sale over and a reservation without an end', { status: 'ENDED_TIME' }, { reserved_until: null }, false],
    ['a reservation that is late but was not let go', { tickets_available: 0 }, late, true],
    ['a reservation let go, and room for it', {}, { status: 'EXPIRED', ...late }, true],
    ['a reservation let go, and no room for it', { tickets_available: 1 }, { status: 'EXPIRED', ...late }, false],
    ['an order that was cancelled', {}, { status: 'CANCELLED' }, false],
    ['the market suspended', { status: 'SUSPENDED_MARKET' }, {}, false],
    ['the raffle cancelled', { status: 'CANCELLED' }, {}, false],
    ['the raffle drawn', { status: 'DRAW_EXECUTED' }, {}, false],
  ])('knows whether there would be tickets with %s', (_name, known, order, takes) => {
    expect(takesPayment({ ...raffle, ...known }, { ...ORDER, ...order }, now)).toBe(takes);
  });
});

describe('isLive', () => {
  it('is an order that can still be paid', () => {
    const live = ['RESERVED', 'PAYMENT_OPEN', 'CHARGED_WITHOUT_TICKETS', 'PAID', 'RESERVATION_EXPIRED', 'CLOSED']
      .filter((purchase_state) => isLive({ ...ORDER, purchase_state }));
    expect(live).toEqual(['RESERVED', 'PAYMENT_OPEN']);
  });
});

describe('outcomeOf', () => {
  it.each([
    ['PAID', true, 'Pago recibido'],
    ['CHARGED_WITHOUT_TICKETS', false, 'No pagues otra vez'],
    ['RESERVATION_EXPIRED', false, 'no se cobró nada'],
    ['CLOSED', false, 'cerrada'],
    ['PAYMENT_OPEN', false, 'no se cobrará dos veces'],
    ['RESERVED', false, 'no se cobrará dos veces'],
  ])('says what the database has of an order that is %s', (purchase_state, ok, message) => {
    expect(outcomeOf({ ...ORDER, purchase_state })).toMatchObject({ ok, message: expect.stringContaining(message) });
  });

  it.each(['REFUNDED', 'CHARGEBACK'])('does not say that nothing was charged when the money was given back: %s', (payment_status) => {
    expect(outcomeOf({ ...ORDER, purchase_state: 'RESERVATION_EXPIRED', payment_status }).message).toContain('se devolvió');
  });
});

describe('a document that is missing', () => {
  it.each<[string, Partial<PendingDocument>, string | null]>([
    ['was never accepted', {}, null],
    ['changed since', { reason: 'REACEPTACION_REQUERIDA' }, null],
    ['has no version', { reason: 'SIN_VERSION_VIGENTE', version_id: null, body_hash: null }, 'versión vigente'],
    ['was revoked', { reason: 'CONSENTIMIENTO_REVOCADO' }, 'Revocaste'],
    ['is missing for a reason nobody told', { reason: 'OTRA' }, 'no se puede aceptar'],
  ])('that %s', (_name, known, blocked) => {
    const document = { ...RULES, ...known };
    expect(canAccept(document)).toBe(blocked === null);
    if (blocked) expect(whyBlocked(document)).toContain(blocked);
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
  it.each<[string, boolean, boolean, boolean, string[]]>([
    ['nobody has proved who they are', false, false, false, ['current', 'todo', 'todo', 'todo']],
    ['a document is missing', true, false, false, ['done', 'current', 'todo', 'todo']],
    ['nothing is missing', true, true, false, ['done', 'done', 'current', 'todo']],
    ['there is an order to pay', true, true, true, ['done', 'done', 'done', 'current']],
    ['a document changed after reserving', true, false, true, ['done', 'done', 'done', 'current']],
  ])('when %s', (_name, verified, accepted, reserved, states) => {
    expect(purchasePath({ verified, accepted, reserved }).map(({ state }) => state)).toEqual(states);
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
