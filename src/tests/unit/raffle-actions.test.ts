import { createHash } from 'node:crypto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { takePurchaseStep, takeRaffleStep } from '@/app/organizadores/sorteos/actions';
import type { Purchase, Raffle, RaffleStep, Valuation } from '@/lib/raffles/raffle';

const { jar, request, revalidatePath } = vi.hoisted(() => ({
  jar: { get: vi.fn(), set: vi.fn() },
  request: { host: '' },
  revalidatePath: vi.fn(),
}));

vi.mock('next/headers', () => ({ cookies: async () => jar, headers: async () => new Headers(request) }));
vi.mock('next/cache', () => ({ revalidatePath }));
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
  raffle_id: 'r1', raffle_code: 'LBX-202612-AB12C', raffle_trace_id: 'trace-of-the-raffle', client_id: 'c1', title: 'Sorteo de una bicicleta',
  gross_required: pen('100000'), libox_fee: pen('20000'), client_net: pen('80000'), total_tickets: 100, ticket_price: pen('1000'),
  ends_at: '2027-01-05T23:00:00Z', published_at: null, status: 'DRAFT', affidavit_accepted: false, terms: null, minimum: null,
  prize: { prize_id: 'p1', title: 'Bicicleta', declared_value: pen('50000') }, valuation_id: null, valuation: null,
};
const VALUATION: Valuation = { valuation_id: 'v1', band: 'V1', outcome: 'PENDING', deviation_bp: null, approved_value: null, references: [] };

/** What the service reads of a raffle: its valuation is another read. */
const read = ({ valuation, ...management }: Raffle): [number, unknown][] =>
  [[200, { ...management, valuation_id: valuation?.valuation_id ?? null }], ...(valuation ? [[200, valuation] as [number, unknown]] : [])];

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

describe('taking a step', () => {
  const page = () => revalidatePath.mock.calls;

  it('sends the terms with the lines as they were written, whatever the browser does to them', async () => {
    answers(...read(RAFFLE), [201, { terms_id: 'x' }]);

    const result = await takeRaffleStep('terms', RAFFLE, form({ content: 'Bases.\r\nEntrega en Lima.  \r\n' }));

    expect(sent().slice(1)).toEqual([{
      path: '/raffles/r1/terms', body: { content: 'Bases.\nEntrega en Lima.  \n', template_version_id: TERMS_TEMPLATE }, actor: JULIA,
      trace: 'trace-of-the-raffle', key: null,
    }]);
    expect(result).toEqual({ ok: true, message: 'Guardaste las bases.' });
  });

  it('does not write over the terms that somebody else saved, unless they are the same', async () => {
    const shown = { ...RAFFLE, terms: { content: 'Texto A' } };
    const now = read({ ...shown, terms: { content: 'Texto B' } });
    answers(...now);
    expect(await takeRaffleStep('terms', shown, form({ content: 'Texto C' })))
      .toMatchObject({ ok: false, code: 'TERMS_CHANGED', message: expect.stringContaining('no se guardaron') });
    expect(sent()).toHaveLength(1);
    expect(page()).toHaveLength(1);

    fetchMock.mockReset();
    answers(...now);
    expect(await takeRaffleStep('terms', shown, form({ content: 'Texto B' }))).toMatchObject({ ok: true, message: expect.stringContaining('ya consta como hecho') });
    expect(sent()).toHaveLength(1);
  });

  it.each<RaffleStep>(['terms', 'submit'])('does not say that a raffle was not sent when it was, with other terms: %s', async (step) => {
    const shown = { ...RAFFLE, terms: { content: 'Texto A' } };
    answers(...read({ ...shown, status: 'PENDING_VALUATION', terms: { content: 'Texto B' } }));
    expect(await takeRaffleStep(step, shown, form({ content: 'Texto C' })))
      .toMatchObject({ ok: false, message: expect.stringContaining('ya se envió a revisión con otras bases') });
    expect(sent()).toHaveLength(1);
  });

  it('signs the affidavit for this raffle, and only when it is accepted', async () => {
    answers();
    expect(await takeRaffleStep('affidavit', RAFFLE, form())).toMatchObject({ ok: false, message: expect.stringContaining('casilla') });
    expect(sent()).toEqual([]);
    expect(page()).toEqual([]);

    fetchMock.mockReset();
    answers([201, { acceptance_id: 'x' }]);
    expect(await takeRaffleStep('affidavit', RAFFLE, form({ accepted: 'on' }))).toMatchObject({ ok: true });
    expect(sent()).toMatchObject([{
      path: '/legal/acceptances',
      body: { client_id: 'c1', document_version_id: TITLE_AFFIDAVIT, evidence_hash: sha256(TITLE_AFFIDAVIT), scope_raffle_id: 'r1' },
    }]);
  });

  it.each<[RaffleStep, string, object]>([
    ['valuation_gate', '/raffles/r1/valuation-gate/decisions', { outcome: 'PASSED' }],
    ['legal', '/raffles/r1/legal-gate/decisions', { outcome: 'PASSED' }],
  ])('%s moves the raffle on, and reads the page again', async (step, path, body) => {
    answers([200, { status: 'NEXT' }]);

    expect(await takeRaffleStep(step, RAFFLE, form())).toMatchObject({ ok: true });
    expect(sent()).toMatchObject([{ path, body }]);
    expect(page()).toEqual([['/organizadores', 'layout']]);
  });

  it('sends the raffle to review only with the terms that the page showed', async () => {
    const written = { ...RAFFLE, terms: { content: 'Texto A' } };
    answers(...read(written), [200, { status: 'PENDING_VALUATION' }]);
    expect(await takeRaffleStep('submit', written, form())).toMatchObject({ ok: true });
    expect(sent()).toMatchObject([{ path: '/raffles/r1/management' }, { path: '/raffles/r1/submit', body: {} }]);

    fetchMock.mockReset();
    revalidatePath.mockReset();
    answers(...read({ ...written, terms: { content: 'Texto B' } }));
    expect(await takeRaffleStep('submit', written, form())).toMatchObject({ ok: false, message: expect.stringContaining('Las bases cambiaron') });
    expect(sent()).toHaveLength(1);
    expect(page()).toHaveLength(1);
  });

  it.each<RaffleStep>(['terms', 'submit'])('sends nothing when nobody knows the terms, nor says that an earlier try failed: %s', async (step) => {
    answers(rejection(500, 'ERR_INTERNAL'), rejection(500, 'ERR_INTERNAL'));
    expect(await takeRaffleStep(step, RAFFLE, form({ content: 'Bases' })))
      .toMatchObject({ ok: false, fate: 'lost', message: expect.stringContaining('puede que ya esté hecho') });
    expect(sent().map(({ path }) => path)).toEqual(['/raffles/r1/management', '/raffles/r1/management']);
    expect(page()).toEqual([]);
  });

  it('says why when the terms cannot be read for a reason', async () => {
    answers(rejection(403, 'ERR_RBAC_FORBIDDEN'), rejection(403, 'ERR_RBAC_FORBIDDEN'));
    expect(await takeRaffleStep('submit', RAFFLE, form())).toEqual({ ok: false, code: 'ERR_RBAC_FORBIDDEN', message: 'No se puede.' });
  });

  it('publishes with the terms and the minimum that the page showed, untouched', async () => {
    const minimum = { tickets: 63, amount: pen('62500') };
    answers([201, { status: 'ACTIVE' }]);

    expect(await takeRaffleStep('publish', { ...RAFFLE, terms: { content: 'Bases  \n' }, minimum }, form())).toMatchObject({ ok: true });
    expect(sent()).toMatchObject([{
      path: '/raffles/r1/moderation/decisions', body: { outcome: 'APPROVE_IMMEDIATE', terms: 'Bases  \n', minimum },
    }]);
  });
});

describe('a step that did not go well', () => {
  const lose: Record<string, () => void> = {
    'there is no answer': () => fetchMock.mockRejectedValueOnce(new Error('timeout')),
    'the service broke': () => fetchMock.mockResolvedValueOnce(Response.json(rejection(500, 'ERR_INTERNAL')[1], { status: 500 })),
    'the answer came cut': () => fetchMock.mockResolvedValueOnce(new Response('{"stat', { status: 200 })),
  };
  const nowReads = (raffle: Raffle) => {
    for (const [status, body] of read(raffle)) fetchMock.mockResolvedValueOnce(Response.json(body, { status }));
  };

  /** Sending it to review reads the raffle first. */
  const STEPS_LOST = Object.keys(lose).flatMap((how) => [['legal', how, []], ['submit', how, read(RAFFLE)]] as [RaffleStep, string, [number, unknown][]][]);

  it.each(STEPS_LOST)('counts %s as done when %s and the database has it', async (step, how, before) => {
    answers(...before);
    lose[how]();
    nowReads({ ...RAFFLE, status: 'PENDING_APPROVAL' });

    expect(await takeRaffleStep(step, RAFFLE, form())).toMatchObject({ ok: true, message: expect.stringContaining('ya consta como hecho') });
    expect(revalidatePath).toHaveBeenCalledOnce();
  });

  it('is asked for again when there is no answer and the database does not have it', async () => {
    answers(...read(RAFFLE));
    lose['there is no answer']();
    nowReads(RAFFLE);

    expect(await takeRaffleStep('terms', RAFFLE, form({ content: 'Bases' }))).toMatchObject({ ok: false, message: expect.stringContaining('Vuelve a enviarlo tal como estaba') });
    expect(revalidatePath).toHaveBeenCalledOnce();
  });

  it('leaves the page alone, with what was typed, when the service cannot be read either', async () => {
    answers(...read(RAFFLE));
    lose['there is no answer']();
    lose['there is no answer']();

    expect(await takeRaffleStep('terms', RAFFLE, form({ content: 'Bases' }))).toMatchObject({ ok: false, message: expect.stringContaining('puede que ya esté hecho') });
    expect(revalidatePath).not.toHaveBeenCalled();
  });

  it('counts as sent when another tab sent it with the same terms', async () => {
    const now = read({ ...RAFFLE, status: 'PENDING_VALUATION' });
    answers(...now, rejection(409, 'ERR_RAFFLE_INVALID_TRANSITION'), ...now);

    expect(await takeRaffleStep('submit', RAFFLE, form())).toMatchObject({ ok: true, message: expect.stringContaining('ya consta como hecho') });
  });

  it('counts as done when it is refused because it was already made', async () => {
    answers(rejection(409, 'ERR_RAFFLE_INVALID_TRANSITION'), ...read({ ...RAFFLE, status: 'PENDING_APPROVAL', valuation: { ...VALUATION, outcome: 'APPROVED' } }));

    expect(await takeRaffleStep('legal', RAFFLE, form())).toMatchObject({ ok: true, message: expect.stringContaining('ya consta como hecho') });
  });

  it.each([rejection(409, 'ERR_CONFLICT'), rejection(503, 'ERR_MARKET_SUSPENDED')])('says why when it is refused with %i', async (...answer) => {
    answers(answer, ...read(RAFFLE));

    expect(await takeRaffleStep('legal', RAFFLE, form())).toEqual({ ok: false, code: expect.any(String), message: 'No se puede.' });
    expect(revalidatePath).toHaveBeenCalledOnce();
  });

  it('never went out when nobody knows who acts', async () => {
    lose['there is no answer']();

    expect(await takeRaffleStep('submit', RAFFLE, form())).toMatchObject({ ok: false, fate: 'unsent' });
    expect(revalidatePath).not.toHaveBeenCalled();
  });
});

describe('the valuation', () => {
  const PRICE = { source_name: 'Comercio uno', source_url: 'https://uno.test/bici', price: '1,250.50', captured_on: '2026-12-27' };
  const valued = { ...RAFFLE, status: 'PENDING_VALUATION', valuation: VALUATION };

  it('opens with the first price', async () => {
    answers([201, { valuation_id: 'v1', band: 'V1' }], [201, { reference_id: 'x1' }]);

    expect(await takeRaffleStep('reference', { ...valued, valuation: null }, form(PRICE))).toEqual({ ok: true, message: 'Precio añadido.' });
    expect(sent()).toMatchObject([
      { path: '/prizes/p1/valuations' },
      { path: '/valuations/v1/references', body: { ...PRICE, price: pen('125050') } },
    ]);
  });

  it('does not open it again', async () => {
    answers([201, { reference_id: 'x1' }]);

    await takeRaffleStep('reference', valued, form(PRICE));
    expect(sent()).toMatchObject([{ path: '/valuations/v1/references' }]);
  });

  it('adds no price to a prize that cannot be approved, and shows it', async () => {
    answers([201, { valuation_id: 'v1', band: 'V2' }]);

    expect(await takeRaffleStep('reference', { ...valued, valuation: null }, form(PRICE))).toMatchObject({ ok: false, message: expect.stringContaining('S/ 1,000') });
    expect(sent()).toHaveLength(1);
    expect(revalidatePath).toHaveBeenCalledOnce();
  });

  it('asks again for a price that can be read in two ways', async () => {
    answers();
    expect(await takeRaffleStep('reference', valued, form({ ...PRICE, price: '1.250' }))).toMatchObject({ ok: false, message: expect.stringContaining('el precio') });
    expect(sent()).toEqual([]);
  });

  const DECISION = { approved_value: '500', reason: 'Precio contrastado en dos comercios' };

  it('approves the value', async () => {
    answers([201, { outcome: 'APPROVED' }]);

    expect(await takeRaffleStep('decision', valued, form(DECISION))).toMatchObject({ ok: true });
    expect(sent()).toMatchObject([{
      path: '/valuations/v1/decisions', body: { outcome: 'APPROVED', approved_value: pen('50000'), reason: DECISION.reason },
    }]);
  });

  it.each(['PENDING', 'AUTO_REJECTED'])('does not call an answer of %s a success, and reads the page again', async (outcome) => {
    answers([201, { outcome }]);

    expect(await takeRaffleStep('decision', valued, form(DECISION))).toMatchObject({ ok: false });
    expect(revalidatePath).toHaveBeenCalledOnce();
  });

  it('asks before approving less than what was declared', async () => {
    answers();
    expect(await takeRaffleStep('decision', valued, form({ ...DECISION, approved_value: '499.99' }))).toMatchObject({ ok: false, code: 'CONFIRM_LOWER', fate: 'unsent' });
    expect(sent()).toEqual([]);

    fetchMock.mockReset();
    answers([201, { outcome: 'APPROVED' }]);
    await takeRaffleStep('decision', valued, form({ ...DECISION, approved_value: '499.99', confirm_lower: '499.99' }));
    expect(sent()).toMatchObject([{ body: { approved_value: pen('49999') } }]);
  });

  it('asks again when the value changes after it was confirmed', async () => {
    answers();
    expect(await takeRaffleStep('decision', valued, form({ ...DECISION, approved_value: '40', confirm_lower: '400' }))).toMatchObject({ ok: false, code: 'CONFIRM_LOWER' });
    expect(sent()).toEqual([]);
  });
});

describe('a decision that was already made', () => {
  const valued = { ...RAFFLE, status: 'PENDING_VALUATION', valuation: VALUATION };
  const approved = { ...valued, valuation: { ...VALUATION, outcome: 'APPROVED', deviation_bp: 0, approved_value: pen('50000') } };
  const decision = (approved_value: string) => form({ approved_value, confirm_lower: approved_value, reason: 'Precio contrastado en dos comercios' });

  it('is not the one that was refused, when it was for another amount', async () => {
    answers(rejection(409, 'ERR_PRIZE_VALUATION_FROZEN'), ...read(approved));
    expect(await takeRaffleStep('decision', valued, decision('400'))).toEqual({ ok: false, code: 'ERR_PRIZE_VALUATION_FROZEN', message: 'No se puede.' });
  });

  it('is the same one when the amount is the same', async () => {
    answers(rejection(409, 'ERR_PRIZE_VALUATION_FROZEN'), ...read(approved));
    expect(await takeRaffleStep('decision', valued, decision('500'))).toMatchObject({ ok: true, message: expect.stringContaining('ya consta como hecho') });
  });
});

describe('a price without an answer', () => {
  it('is added when it is in the list', async () => {
    const sent = { source_name: 'Comercio uno', source_url: 'https://uno.test/bici', captured_on: '2026-12-27' };
    const valued = { ...RAFFLE, status: 'PENDING_VALUATION', valuation: VALUATION };
    answers();
    fetchMock.mockRejectedValueOnce(new Error('timeout'));
    const references = [{ ...sent, reference_id: 'x1', price: pen('50000'), author_party: 'LIBOX' }];
    for (const [status, body] of read({ ...valued, valuation: { ...VALUATION, references } })) {
      fetchMock.mockResolvedValueOnce(Response.json(body, { status }));
    }
    expect(await takeRaffleStep('reference', valued, form({ ...sent, price: '500' }))).toMatchObject({ ok: true });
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
