import { createHash } from 'node:crypto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { takePurchaseStep, takeRaffleStep } from '@/app/organizadores/sorteos/actions';
import type { Purchase, Raffle, RaffleStep } from '@/lib/raffles/raffle';

const { jar, request } = vi.hoisted(() => ({
  jar: { get: vi.fn(), set: vi.fn() },
  request: { host: '' },
}));

vi.mock('next/headers', () => ({ cookies: async () => jar, headers: async () => new Headers(request) }));
vi.mock('next/navigation', () => ({
  notFound: () => {
    throw new Error('NOT_FOUND');
  },
}));

const JULIA = 'a1000000-0000-4000-8000-000000000009';
const TITLE_AFFIDAVIT = 'a3000000-0000-4000-8000-000000000004';
const RAFFLE_RULES = 'a3000000-0000-4000-8000-000000000003';
const TERMS_TEMPLATE = 'a3000000-0000-4000-8000-000000000005';
const PEOPLE = { people: [{ id: JULIA, name: 'Julia Ccori', role: 'Titular', verified: true, staff: false }] };

const pen = (amount: string) => ({ amount, currency: 'PEN' });
const sha256 = (text: string) => createHash('sha256').update(text).digest('hex');

const RAFFLE: Raffle = {
  raffle_id: 'r1', prize_id: 'p1', raffle_code: 'LBX-202612-AB12C', trace_id: 'trace-of-the-raffle',
  gross_required: pen('100000'), libox_fee: pen('20000'), client_net: pen('80000'), total_tickets: 100,
  title: 'Sorteo de una bicicleta', prize_title: 'Bicicleta', declared_value: pen('50000'), ticket_price: pen('1000'),
  ends_at: '2027-01-05T18:00:00-05:00', organizer: 'c1', owner: JULIA, status: 'DRAFT',
};

const fetchMock = vi.fn<typeof fetch>();

/** The service answers who the people are, and then each of these to the action. */
const answers = (...list: [number, unknown][]) => {
  fetchMock.mockResolvedValueOnce(Response.json(PEOPLE));
  for (const [status, body] of list) fetchMock.mockResolvedValueOnce(Response.json(body, { status }));
};
const rejection = (status: number, code: string): [number, unknown] => [status, { error: { code, message: 'No se puede.', trace_id: 't' } }];

const form = (fields: Record<string, string> = {}) => {
  const data = new FormData();
  data.set('actor', JULIA);
  for (const [name, value] of Object.entries(fields)) data.set(name, value);
  return data;
};

/** What went to the service, without the question of who the people are. */
const sent = () => fetchMock.mock.calls.slice(1).map(([url, init]) => {
  const headers = new Headers(init?.headers);
  return {
    path: String(url).replace('http://127.0.0.1:9999/api/v2', ''),
    body: init?.body ? JSON.parse(String(init.body)) : undefined,
    actor: headers.get('X-Libox-Local-Actor'),
    trace: headers.get('X-Trace-Id'),
    key: headers.get('Idempotency-Key'),
  };
});

beforeEach(() => {
  vi.stubEnv('LIBOX_ENV', 'local');
  vi.stubEnv('VERCEL', '');
  vi.stubEnv('LIBOX_API_URL', 'http://127.0.0.1:9999');
  vi.stubGlobal('fetch', fetchMock);
  jar.get.mockReturnValue({ value: JULIA });
  request.host = 'localhost:3000';
});

afterEach(() => {
  vi.resetAllMocks();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe('who may ask', () => {
  it.each([
    ['takeRaffleStep', () => takeRaffleStep('submit', RAFFLE, form())],
    ['takePurchaseStep', () => takePurchaseStep('rules', RAFFLE, {}, form({ accepted: 'on' }))],
  ])('%s refuses outside the local environment, without calling the service', async (_name, act) => {
    vi.stubEnv('LIBOX_ENV', 'production');
    await expect(act()).rejects.toThrow('NOT_FOUND');
    vi.stubEnv('LIBOX_ENV', 'local');
    request.host = 'evil.example:3000';
    await expect(act()).rejects.toThrow('NOT_FOUND');
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it.each([
    ['takeRaffleStep', () => takeRaffleStep('submit', RAFFLE, form({ actor: 'somebody-else' }))],
    ['takePurchaseStep', () => takePurchaseStep('rules', RAFFLE, {}, form({ actor: 'somebody-else', accepted: 'on' }))],
  ])('%s does nothing from a tab that shows somebody else', async (_name, act) => {
    answers();
    expect(await act()).toEqual({ ok: false, fate: 'unsent', message: expect.stringContaining('ya no está al día') });
    expect(sent()).toEqual([]);
  });

  it('refuses a step it does not know', async () => {
    answers();
    await expect(takeRaffleStep('close' as RaffleStep, RAFFLE, form())).rejects.toThrow('NOT_FOUND');
    expect(sent()).toEqual([]);
  });
});

describe('preparing a raffle', () => {
  it('sends the terms and remembers the very text it sent, whatever the browser does to its lines', async () => {
    answers([201, { terms_id: 'x' }]);

    const result = await takeRaffleStep('terms', RAFFLE, form({ content: 'Bases.\r\nEntrega en Lima.  \r\n' }));

    const content = 'Bases.\nEntrega en Lima.  \n';
    expect(sent()).toEqual([{
      path: '/raffles/r1/terms', body: { content, template_version_id: TERMS_TEMPLATE }, actor: JULIA,
      trace: 'trace-of-the-raffle', key: null,
    }]);
    expect(result).toEqual({ ok: true, message: expect.any(String), learned: { terms: content } });
  });

  it('signs the affidavit for this raffle, and only when it is accepted', async () => {
    answers();
    expect(await takeRaffleStep('affidavit', RAFFLE, form())).toMatchObject({ ok: false, message: expect.stringContaining('casilla') });
    expect(sent()).toEqual([]);

    fetchMock.mockReset();
    answers([201, { acceptance_id: 'x' }]);
    expect(await takeRaffleStep('affidavit', RAFFLE, form({ accepted: 'on' }))).toMatchObject({ ok: true, learned: { affidavit: true } });
    expect(sent()).toMatchObject([{
      path: '/legal/acceptances',
      body: { client_id: 'c1', document_version_id: TITLE_AFFIDAVIT, evidence_hash: sha256(TITLE_AFFIDAVIT), scope_raffle_id: 'r1' },
    }]);
  });

  it.each<[RaffleStep, string, object, string]>([
    ['submit', '/raffles/r1/submit', {}, 'PENDING_VALUATION'],
    ['valuation_gate', '/raffles/r1/valuation-gate/decisions', { outcome: 'PASSED' }, 'PENDING_LEGAL'],
    ['legal', '/raffles/r1/legal-gate/decisions', { outcome: 'PASSED' }, 'PENDING_APPROVAL'],
  ])('%s moves the raffle on, and keeps the status it was given', async (step, path, body, status) => {
    answers([200, { status }]);

    expect(await takeRaffleStep(step, RAFFLE, form())).toMatchObject({ ok: true, learned: { status } });
    expect(sent()).toMatchObject([{ path, body }]);
  });

  it('publishes with the terms and the minimum it was given, untouched', async () => {
    const minimum = { tickets: 63, amount: pen('62500') };
    answers([201, { status: 'ACTIVE' }]);

    const raffle = { ...RAFFLE, terms: 'Bases  \n', decision: { outcome: 'APPROVED', minimum } };
    expect(await takeRaffleStep('publish', raffle, form())).toMatchObject({ ok: true, learned: { status: 'ACTIVE' } });
    expect(sent()).toMatchObject([{
      path: '/raffles/r1/moderation/decisions', body: { outcome: 'APPROVE_IMMEDIATE', terms: 'Bases  \n', minimum },
    }]);
  });
});

describe('an answer that is lost', () => {
  const moved = rejection(409, 'ERR_RAFFLE_INVALID_TRANSITION');
  const attempt = (step: RaffleStep) => ({ step, fields: {} });

  it.each<[string, () => void]>([
    ['there is no answer', () => fetchMock.mockRejectedValueOnce(new Error('timeout'))],
    ['the service broke', () => fetchMock.mockResolvedValueOnce(Response.json(rejection(500, 'ERR_INTERNAL')[1], { status: 500 }))],
    ['the answer came cut', () => fetchMock.mockResolvedValueOnce(new Response('{"stat', { status: 200 }))],
  ])('may have been done when %s, and is said so', async (_name, lose) => {
    answers();
    lose();

    expect(await takeRaffleStep('submit', RAFFLE, form())).toMatchObject({
      ok: false, fate: 'lost', message: expect.stringContaining('puede que ya esté hecho'),
    });
  });

  it.each([rejection(409, 'ERR_CONFLICT'), rejection(503, 'ERR_MARKET_SUSPENDED')])('is not one that refuses with %i', async (...answer) => {
    answers(answer);

    const result = await takeRaffleStep('submit', RAFFLE, form());
    expect(result).toMatchObject({ ok: false, message: 'No se puede.' });
    expect(result.fate).toBeUndefined();
  });

  it('is not one that never went out', async () => {
    fetchMock.mockRejectedValueOnce(new Error('the service is down'));

    expect(await takeRaffleStep('submit', RAFFLE, form())).toMatchObject({ ok: false, fate: 'unsent' });
  });

  it('counts as done when the raffle has moved since', async () => {
    answers(moved);

    expect(await takeRaffleStep('submit', { ...RAFFLE, attempt: attempt('submit') }, form())).toEqual({
      ok: true, message: expect.any(String), learned: { status: 'PENDING_VALUATION' },
    });
  });

  it.each([['nothing was lost', undefined], ['it was the answer of another step', attempt('legal')]])(
    'is not made up when %s', async (_name, before) => {
      answers(moved);

      const result = await takeRaffleStep('submit', { ...RAFFLE, attempt: before }, form());
      expect(result).toMatchObject({ ok: false, code: 'ERR_RAFFLE_INVALID_TRANSITION', message: 'No se puede.' });
      expect(result.learned).toBeUndefined();
    },
  );

  it.each(['ERR_MARKET_SUSPENDED', 'ERR_RAFFLE_ORGANIZER_NOT_ACTIVE'])(
    'leaves the terms in doubt when sending them again is refused with %s', async (code) => {
      // It refuses before looking at the text: the first time may have got through.
      const content = { content: 'Bases' };
      answers(rejection(409, code));
      expect(await takeRaffleStep('terms', { ...RAFFLE, attempt: { step: 'terms', fields: content } }, form(content)))
        .toMatchObject({ ok: false, fate: 'lost', message: 'No se puede.' });

      fetchMock.mockReset();
      answers(rejection(409, code));
      expect((await takeRaffleStep('terms', RAFFLE, form(content))).fate).toBeUndefined();
    },
  );

  it('does not tell to write the terms of a raffle that was already sent', async () => {
    answers(rejection(409, 'ERR_OPER_STATE'));

    expect(await takeRaffleStep('terms', RAFFLE, form({ content: 'Bases' }))).toMatchObject({
      ok: false, message: expect.stringContaining('ya se envió a revisión'),
    });
  });
});

describe('the valuation', () => {
  const PRICE = { source_name: 'Comercio uno', source_url: 'https://uno.test/bici', price: '1,250.50', captured_on: '2026-12-27' };
  const valuation = { id: 'v1', band: 'V1' };

  it('opens with the first price', async () => {
    answers([201, { valuation_id: 'v1', band: 'V1' }], [201, { reference_id: 'x1' }]);

    const result = await takeRaffleStep('reference', RAFFLE, form(PRICE));

    expect(sent()).toMatchObject([
      { path: '/prizes/p1/valuations' },
      { path: '/valuations/v1/references', body: { ...PRICE, price: pen('125050') } },
    ]);
    expect(result).toMatchObject({
      ok: true, learned: { valuation, references: [{ id: 'x1', source_name: 'Comercio uno', price: pen('125050') }] },
    });
  });

  it('keeps the valuation it opened when the price is refused', async () => {
    answers([201, { valuation_id: 'v1', band: 'V1' }], rejection(400, 'ERR_REQUEST_INVALID'));

    expect(await takeRaffleStep('reference', RAFFLE, form(PRICE))).toMatchObject({ ok: false, message: 'No se puede.', learned: { valuation } });
  });

  it('does not open it again, and does not count the same price twice', async () => {
    const first = { id: 'x1', source_name: 'Comercio uno', price: pen('125050') };
    answers([201, { reference_id: 'x1' }]);

    const result = await takeRaffleStep('reference', { ...RAFFLE, valuation, references: [first] }, form(PRICE));

    expect(sent()).toHaveLength(1);
    expect(result.learned).toMatchObject({ references: [first] });
  });

  it('adds no price to a prize that cannot be approved', async () => {
    answers([201, { valuation_id: 'v1', band: 'V2' }]);

    expect(await takeRaffleStep('reference', RAFFLE, form(PRICE))).toMatchObject({ ok: false, learned: { valuation: { id: 'v1', band: 'V2' } } });
    expect(sent()).toHaveLength(1);
  });

  it('asks again for a price that can be read in two ways', async () => {
    answers();
    expect(await takeRaffleStep('reference', RAFFLE, form({ ...PRICE, price: '1.250' }))).toMatchObject({ ok: false, message: expect.stringContaining('el precio') });
    expect(sent()).toEqual([]);
  });

  const valued = { ...RAFFLE, valuation };
  const DECISION = { approved_value: '500', reason: 'Precio contrastado en dos comercios' };

  it('approves the value, and keeps the minimum for publishing', async () => {
    const minimum = { tickets: 63, amount: pen('62500') };
    answers([201, { outcome: 'APPROVED', minimum }]);

    expect(await takeRaffleStep('decision', valued, form(DECISION))).toMatchObject({ ok: true, learned: { decision: { outcome: 'APPROVED', minimum } } });
    expect(sent()).toMatchObject([{
      path: '/valuations/v1/decisions', body: { outcome: 'APPROVED', approved_value: pen('50000'), reason: DECISION.reason },
    }]);
  });

  it.each(['PENDING', 'AUTO_REJECTED'])('does not call an answer of %s a success', async (outcome) => {
    answers([201, { outcome, minimum: null }]);

    expect(await takeRaffleStep('decision', valued, form(DECISION))).toMatchObject({ ok: false, learned: { decision: { outcome, minimum: null } } });
  });

  it('asks before approving less than what was declared', async () => {
    answers();
    expect(await takeRaffleStep('decision', valued, form({ ...DECISION, approved_value: '499.99' }))).toMatchObject({ ok: false, code: 'CONFIRM_LOWER', fate: 'unsent' });
    expect(sent()).toEqual([]);

    fetchMock.mockReset();
    answers([201, { outcome: 'APPROVED', minimum: null }]);
    await takeRaffleStep('decision', valued, form({ ...DECISION, approved_value: '499.99', confirm_lower: '499.99' }));
    expect(sent()).toMatchObject([{ body: { approved_value: pen('49999') } }]);
  });

  it('asks again when the value changes after it was confirmed', async () => {
    answers();
    expect(await takeRaffleStep('decision', valued, form({ ...DECISION, approved_value: '40', confirm_lower: '400' }))).toMatchObject({ ok: false, code: 'CONFIRM_LOWER' });
    expect(sent()).toEqual([]);
  });
});

describe('buying', () => {
  const attempt = { key: 'key-1', trace: 'trace-of-the-purchase', quantity: '2' };
  const order = { order_id: 'o1', quantity: 2, cash_amount: pen('2000'), reserved_until: '2026-12-27T20:00:00Z' };

  it('accepts the rules, also when they already were', async () => {
    answers();
    expect(await takePurchaseStep('rules', RAFFLE, {}, form())).toMatchObject({ ok: false, message: expect.stringContaining('casilla') });

    for (const answer of [[201, { acceptance_id: 'x' }], rejection(409, 'ERR_LEGAL_ALREADY_ACCEPTED')] as [number, unknown][]) {
      fetchMock.mockReset();
      answers(answer);
      expect(await takePurchaseStep('rules', RAFFLE, {}, form({ accepted: 'on' }))).toMatchObject({ ok: true, learned: { rules: true } });
      expect(sent()).toMatchObject([{ path: '/legal/acceptances', body: { document_version_id: RAFFLE_RULES, evidence_hash: sha256(RAFFLE_RULES) } }]);
    }
  });

  it('reserves with the key and the trace of the attempt', async () => {
    answers([201, { ...order, created: true }]);

    expect(await takePurchaseStep('reserve', RAFFLE, { attempt }, form())).toMatchObject({
      ok: true, learned: { order: { ...order, trace: attempt.trace } },
    });
    expect(sent()).toEqual([{
      path: '/orders', body: { raffle_id: 'r1', quantity: 2 }, actor: JULIA, trace: 'trace-of-the-purchase', key: 'key-1',
    }]);
  });

  it.each(['', '0', '1.5', 'dos', '-1'])('sends no order of «%s» tickets', async (quantity) => {
    answers();
    expect(await takePurchaseStep('reserve', RAFFLE, { attempt: { ...attempt, quantity } }, form())).toMatchObject({
      ok: false, message: expect.stringContaining('cuántos boletos'), fate: 'unsent',
    });
    expect(sent()).toEqual([]);
  });

  it('keeps the attempt only while nobody knows whether the order exists', async () => {
    answers();
    fetchMock.mockRejectedValueOnce(new Error('timeout'));
    const lost = await takePurchaseStep('reserve', RAFFLE, { attempt }, form());
    expect(lost).toMatchObject({ ok: false, message: expect.stringContaining('misma compra'), fate: 'lost' });

    for (const answer of [rejection(409, 'ERR_ORDER_INSUFFICIENT_INVENTORY'), rejection(503, 'ERR_MARKET_SUSPENDED')]) {
      fetchMock.mockReset();
      answers(answer);
      const refused = await takePurchaseStep('reserve', RAFFLE, { attempt }, form());
      expect(refused).toMatchObject({ ok: false, message: 'No se puede.' });
      expect(refused.fate).toBeUndefined();
    }
  });

  const reserved: Purchase = { order: { ...order, trace: attempt.trace } };
  const settled = { applied: true, rejection_code: null, ticket_ids: ['b1', 'b2'] };

  const opened: Purchase = { ...reserved, reference: 'LOCAL-1' };

  it('opens the payment without charging, for its reference to be kept first', async () => {
    answers([201, { provider_reference: 'LOCAL-1' }]);

    expect(await takePurchaseStep('open', RAFFLE, reserved, form())).toMatchObject({ ok: true, learned: { reference: 'LOCAL-1' } });
    expect(sent()).toMatchObject([{ path: '/local/orders/o1/payments', trace: attempt.trace }]);
  });

  it('charges the payment it opened for what the order costs', async () => {
    answers([200, settled]);

    expect(await takePurchaseStep('pay', RAFFLE, opened, form())).toMatchObject({ ok: true, learned: { settled } });
    expect(sent()).toMatchObject([
      { path: '/local/payment-approvals', body: { provider_reference: 'LOCAL-1', amount: pen('2000') }, trace: attempt.trace },
    ]);
  });

  it('charges nothing without the reference of the payment', async () => {
    answers();
    await expect(takePurchaseStep('pay', RAFFLE, reserved, form())).rejects.toThrow('NOT_FOUND');
    expect(sent()).toEqual([]);
  });

  it('says that it may be paid when the notice gets no answer', async () => {
    answers();
    fetchMock.mockRejectedValueOnce(new Error('timeout'));

    expect(await takePurchaseStep('pay', RAFFLE, opened, form())).toMatchObject({
      ok: false, fate: 'lost', message: expect.stringContaining('puede que ya esté hecho'),
    });
  });

  it('says that a payment opened elsewhere cannot be followed', async () => {
    answers(rejection(409, 'ERR_ORDER_PAYMENT_PENDING'));

    expect(await takePurchaseStep('open', RAFFLE, reserved, form())).toMatchObject({
      ok: false, code: 'ERR_ORDER_PAYMENT_PENDING', message: expect.stringContaining('no puede seguirlo'),
    });
  });

  it('does not call money without a ticket a success', async () => {
    const lost = { applied: false, rejection_code: 'ERR_MARKET_SUSPENDED', ticket_ids: [] };
    answers([200, lost]);

    expect(await takePurchaseStep('pay', RAFFLE, opened, form())).toMatchObject({
      ok: false, message: expect.stringContaining('No pagues otra vez'), learned: { settled: lost },
    });
  });
});
