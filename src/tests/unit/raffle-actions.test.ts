import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { takePurchaseStep, takeRaffleStep } from '@/app/organizadores/sorteos/actions';
import type { Order, PendingDocument, Raffle, RaffleStep, Valuation } from '@/lib/raffles/raffle';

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
const TERMS_TEMPLATE = 'a3000000-0000-4000-8000-000000000005';
const SESSION = { user_id: JULIA, name: 'Julia Ccori', role: 'Titular', verified: true, staff: false, trace_id: 't' };

const pen = (amount: string) => ({ amount, currency: 'PEN' });

const RAFFLE: Raffle = {
  raffle_id: 'r1', raffle_code: 'LBX-202612-AB12C', raffle_trace_id: 'trace-of-the-raffle', client_id: 'c1', title: 'Sorteo de una bicicleta',
  gross_required: pen('100000'), libox_fee: pen('20000'), client_net: pen('80000'), total_tickets: 100, ticket_price: pen('1000'),
  ends_at: '2027-01-05T23:00:00Z', published_at: null, status: 'DRAFT', affidavit_accepted: false, terms: null, minimum: null,
  prize: { prize_id: 'p1', title: 'Bicicleta', description: '', declared_value: pen('50000') }, valuation_id: null, valuation: null,
};
const VALUATION: Valuation = { valuation_id: 'v1', band: 'V1', outcome: 'PENDING', deviation_bp: null, approved_value: null, references: [] };

/** What the service reads of a raffle: its valuation is another read. */
const read = ({ valuation, ...management }: Raffle): [number, unknown][] =>
  [[200, { ...management, valuation_id: valuation?.valuation_id ?? null }], ...(valuation ? [[200, valuation] as [number, unknown]] : [])];

const fetchMock = vi.fn<typeof fetch>();

/** The service answers who is signed in, and then each of these to the action. */
const answers = (...list: [number, unknown][]) => {
  fetchMock.mockResolvedValueOnce(Response.json(SESSION));
  for (const [status, body] of list) fetchMock.mockResolvedValueOnce(Response.json(body, { status }));
};
const rejection = (status: number, code: string): [number, unknown] => [status, { error: { code, message: 'No se puede.', trace_id: 't' } }];

const form = (fields: Record<string, string> = {}) => {
  const data = new FormData();
  data.set('actor', JULIA);
  for (const [name, value] of Object.entries(fields)) data.set(name, value);
  return data;
};

/** What went to the service, without the question of who is signed in. */
const sent = () => fetchMock.mock.calls.slice(1).map(([url, init]) => {
  const headers = new Headers(init?.headers);
  return {
    path: String(url).replace('http://127.0.0.1:9999/api/v2', ''),
    body: init?.body ? JSON.parse(String(init.body)) : undefined,
    bearer: headers.get('Authorization'),
    trace: headers.get('X-Trace-Id'),
    key: headers.get('Idempotency-Key'),
  };
});

beforeEach(() => {
  vi.stubEnv('LIBOX_ENV', 'local');
  vi.stubEnv('RENDER', '');
  vi.stubEnv('VERCEL', '');
  vi.stubEnv('LIBOX_API_URL', 'http://127.0.0.1:9999');
  vi.stubGlobal('fetch', fetchMock);
  jar.get.mockReturnValue({ value: 'token' });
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
    ['takePurchaseStep', () => takePurchaseStep('documents', { raffle_id: 'r1' }, form())],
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
    ['takePurchaseStep', () => takePurchaseStep('documents', { raffle_id: 'r1' }, form({ actor: 'somebody-else' }))],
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
      path: '/raffles/r1/terms', body: { content: 'Bases.\nEntrega en Lima.  \n', template_version_id: TERMS_TEMPLATE }, bearer: 'Bearer token',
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

  const AFFIDAVIT: PendingDocument = { document_code: 'TITLE_AFFIDAVIT', title: 'Declaración jurada', version_id: 'v7', body_hash: 'h7', reason: 'NO_ACEPTADA' };
  const gate = (...missing: PendingDocument[]): [number, unknown] => [200, { missing }];

  it('signs the version of the affidavit that is missing for this raffle, and only when it is accepted', async () => {
    answers();
    expect(await takeRaffleStep('affidavit', RAFFLE, form())).toMatchObject({ ok: false, message: expect.stringContaining('casilla') });
    expect(sent()).toEqual([]);
    expect(page()).toEqual([]);

    fetchMock.mockReset();
    answers(gate({ ...AFFIDAVIT, document_code: 'ANOTHER', version_id: 'v1' }, AFFIDAVIT), [201, { acceptance_id: 'x' }]);
    expect(await takeRaffleStep('affidavit', RAFFLE, form({ accepted: 'on', version_id: 'v7' }))).toMatchObject({ ok: true });
    expect(sent()).toMatchObject([
      { path: '/legal/gate?action=PUBLISH_RAFFLE&raffle_id=r1', bearer: 'Bearer token' },
      {
        path: '/legal/acceptances',
        body: { client_id: 'c1', document_version_id: 'v7', evidence_hash: 'h7', scope_raffle_id: 'r1' },
      },
    ]);
  });

  it('does not sign a version of the affidavit that the page did not show', async () => {
    answers(gate(AFFIDAVIT));
    expect(await takeRaffleStep('affidavit', RAFFLE, form({ accepted: 'on', version_id: 'v6' }))).toMatchObject({ ok: false, message: expect.stringContaining('cambió') });
    expect(sent()).toHaveLength(1);
    expect(page()).toHaveLength(1);
  });

  it('signs no affidavit that is not missing, nor one that has no version', async () => {
    answers(gate());
    expect(await takeRaffleStep('affidavit', RAFFLE, form({ accepted: 'on' }))).toMatchObject({ ok: true, message: expect.stringContaining('ya consta') });

    fetchMock.mockReset();
    answers(gate({ ...AFFIDAVIT, version_id: null, body_hash: null, reason: 'SIN_VERSION_VIGENTE' }));
    expect(await takeRaffleStep('affidavit', RAFFLE, form({ accepted: 'on' }))).toMatchObject({ ok: false, message: expect.stringContaining('versión vigente') });
    expect(sent()).toHaveLength(1);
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
    expect(await takeRaffleStep('reference', valued, form({ ...PRICE, price: '1.250' }))).toMatchObject({
      ok: false, fate: 'unsent', problems: { price: expect.stringContaining('con punto para los céntimos') },
    });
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
  const order: Order = {
    order_id: 'o1', quantity: 2, status: 'PENDING_PAYMENT', purchase_state: 'RESERVED', cash_amount: pen('2000'), reserved_until: '2099-12-27T20:00:00Z',
    order_trace_id: 'trace-of-the-order', payment_reference: null, payment_status: null, ticket_numbers: [], tickets_in_force: 0,
  };
  const raffle_id = 'r1';
  const page = () => revalidatePath.mock.calls;
  const orders = (...items: Order[]): [number, unknown] => [200, { items, next_cursor: null }];
  const noAnswer = () => fetchMock.mockRejectedValueOnce(new Error('timeout'));
  const then = (...list: [number, unknown][]) => {
    for (const [status, body] of list) fetchMock.mockResolvedValueOnce(Response.json(body, { status }));
  };

  describe('the documents', () => {
    const rules: PendingDocument = { document_code: 'RAFFLE_RULES', title: 'Reglamento', version_id: 'v1', body_hash: 'h1', reason: 'NO_ACEPTADA' };
    const privacy = { ...rules, document_code: 'PRIVACY', version_id: 'v2', body_hash: 'h2' };
    const documents = [rules, privacy];
    const accept = (fields: Record<string, string>) => takePurchaseStep('documents', { raffle_id, documents }, form(fields));

    it.each([
      [{ v1: 'on' }, 'Marca la casilla', ['v2']],
      [{}, 'Marca todas las casillas', ['v1', 'v2']],
    ])('accepts none until all are ticked: with %o, it says so of the others', async (ticked, says, unticked) => {
      answers();
      const result = await accept(ticked as Record<string, string>);
      expect(result).toMatchObject({ ok: false, fate: 'unsent', message: expect.stringContaining(says) });
      expect(Object.keys(result.problems ?? {})).toEqual(unticked);
      expect(sent()).toEqual([]);
    });

    it('accepts the versions that the page showed, also when one already was', async () => {
      answers([201, { acceptance_id: 'x' }], rejection(409, 'ERR_LEGAL_ALREADY_ACCEPTED'));

      expect(await accept({ v1: 'on', v2: 'on' })).toMatchObject({ ok: true });
      expect(sent()).toMatchObject([
        { path: '/legal/acceptances', body: { document_version_id: 'v1', evidence_hash: 'h1' } },
        { path: '/legal/acceptances', body: { document_version_id: 'v2', evidence_hash: 'h2' } },
      ]);
      expect(page()).toHaveLength(1);
    });

    it('stops at the one that fails', async () => {
      answers(rejection(409, 'ERR_LEGAL_VERSION'));
      expect(await accept({ v1: 'on', v2: 'on' })).toMatchObject({ ok: false, message: 'No se puede.' });
      expect(sent()).toHaveLength(1);
    });
  });

  describe('reserving', () => {
    const reserve = (quantity = '2') => takePurchaseStep('reserve', { raffle_id, attempt: { ...attempt, quantity } }, form());

    it('goes with the key and the trace of the attempt', async () => {
      answers(orders(), [201, { order_id: 'o1' }]);

      expect(await reserve()).toMatchObject({ ok: true });
      expect(sent().slice(1)).toEqual([{
        path: '/orders', body: { raffle_id: 'r1', quantity: 2 }, bearer: 'Bearer token', trace: 'trace-of-the-purchase', key: 'key-1',
      }]);
      expect(page()).toHaveLength(1);
    });

    it.each(['', '0', '1.5', 'dos', '-1'])('sends no order of «%s» tickets', async (quantity) => {
      answers();
      expect(await reserve(quantity)).toMatchObject({ ok: false, message: expect.stringContaining('cuántos boletos'), fate: 'unsent' });
      expect(sent()).toEqual([]);
    });

    it('finds the order whose answer was lost, by its trace', async () => {
      answers(orders());
      noAnswer();
      then(orders(order, { ...order, order_id: 'o2', order_trace_id: attempt.trace }));

      expect(await reserve()).toMatchObject({ ok: true, message: expect.stringContaining('Reservaste') });
      expect(page()).toHaveLength(1);
    });

    it('keeps the attempt while nobody knows whether the order exists', async () => {
      answers(orders());
      noAnswer();
      then(orders());
      expect(await reserve()).toMatchObject({ ok: false, message: expect.stringContaining('misma compra'), fate: 'lost' });

      fetchMock.mockReset();
      revalidatePath.mockReset();
      answers(orders());
      noAnswer();
      noAnswer();
      expect(await reserve()).toMatchObject({ ok: false, fate: 'lost' });
      // Reading the page again would take it away.
      expect(page()).toEqual([]);
    });

    it.each(['RESERVED', 'PAYMENT_OPEN', 'CHARGED_WITHOUT_TICKETS'])('makes no other purchase from an old page next to one that is %s', async (purchase_state) => {
      answers(orders({ ...order, purchase_state }));
      const refused = await reserve();
      expect(refused).toMatchObject({ ok: false, message: expect.stringContaining('Ya tienes otra compra') });
      expect(refused.fate).toBeUndefined();
      expect(sent()).toHaveLength(1);
      expect(page()).toHaveLength(1);
    });

    it('finds what an earlier try reserved, and says it if it expired since', async () => {
      const mine = { ...order, order_trace_id: attempt.trace };
      answers(orders(mine));
      expect(await reserve()).toMatchObject({ ok: true, message: expect.stringContaining('Reservaste') });
      expect(sent()).toHaveLength(1);

      fetchMock.mockReset();
      answers(orders({ ...mine, purchase_state: 'RESERVATION_EXPIRED' }));
      expect(await reserve()).toMatchObject({ ok: false, message: expect.stringContaining('venció') });
    });

    it('sends nothing while the purchases cannot be read, and keeps what an earlier try left', async () => {
      answers(rejection(500, 'ERR_INTERNAL'));
      expect(await reserve()).toMatchObject({ ok: false, fate: 'unsent' });
      expect(sent()).toHaveLength(1);
    });

    it.each([[409, 'ERR_ORDER_INSUFFICIENT_INVENTORY'], [503, 'ERR_MARKET_SUSPENDED']])('lets the attempt go with a refusal, %i %s', async (status, code) => {
      answers(orders(), rejection(status, code));
      const refused = await reserve();
      expect(refused).toMatchObject({ ok: false, message: 'No se puede.' });
      expect(refused.fate).toBeUndefined();
    });
  });

  describe('paying', () => {
    const onSale: [number, unknown] = [200, { status: 'ACTIVE', payment_open: true, ends_at: '2099-12-27T20:00:00Z', tickets_available: 90 }];
    const settled = { applied: true, rejection_code: null, ticket_ids: ['b1', 'b2'] };
    const opened: Order = { ...order, purchase_state: 'PAYMENT_OPEN', payment_reference: 'LOCAL-1' };
    /** The check of a payment that is open. */
    const PASSES: [number, unknown] = [200, { order_id: 'o1' }];
    /** What is public waits for no session, so it is asked for first. */
    const reads = (mine: [number, unknown], raffle: [number, unknown], ...rest: [number, unknown][]) => answers(raffle, mine, ...rest);
    const pay = () => takePurchaseStep('pay', { raffle_id, order_id: 'o1' }, form());
    const written = () => sent().filter(({ body, path }) => body || path.startsWith('/local/'));

    it('opens the payment and charges what the database says that the order costs', async () => {
      // The reference of a payment that was rejected is not to be charged again.
      reads(orders({ ...order, payment_reference: 'REJECTED-1' }), onSale, [201, { provider_reference: 'LOCAL-1' }], [200, settled]);

      expect(await pay()).toMatchObject({ ok: true, message: expect.stringContaining('Pago recibido') });
      expect(written()).toMatchObject([
        { path: '/local/orders/o1/payments', trace: 'trace-of-the-order' },
        { path: '/local/payment-approvals', body: { provider_reference: 'LOCAL-1', amount: pen('2000') }, trace: 'trace-of-the-order' },
      ]);
      expect(page()).toHaveLength(1);
    });

    it('goes on with a payment that was already open', async () => {
      reads(orders(opened), onSale, PASSES, [200, settled]);

      expect(await pay()).toMatchObject({ ok: true });
      expect(written()).toMatchObject([
        { path: '/local/orders/o1/payment-checks', trace: 'trace-of-the-order' },
        { path: '/local/payment-approvals', body: { provider_reference: 'LOCAL-1' } },
      ]);
    });

    it('charges nothing for a payment that would give no tickets any more', async () => {
      reads(orders(opened), onSale, rejection(422, 'ERR_LIMIT_SELF_IMPOSED'), orders(opened));

      // The notice of the payment that was open may still come: only what was done now can be told.
      expect(await pay()).toMatchObject({ ok: false, code: 'ERR_LIMIT_SELF_IMPOSED', message: 'No se puede. Ahora no se envió ningún cobro.' });
      expect(written()).toMatchObject([{ path: '/local/orders/o1/payment-checks' }]);
    });

    it.each([opened, order])('charges nothing when nobody knows whether there would be tickets', async (pending) => {
      reads(orders(pending), onSale);
      noAnswer();
      then(orders(opened));

      expect(await pay()).toMatchObject({ ok: false, message: expect.stringContaining('todavía no consta') });
      expect(written()).toHaveLength(1);
    });

    it('does not say that it may be paid when nothing was charged', async () => {
      reads(orders(opened), onSale);
      noAnswer();
      noAnswer();

      const { ok, message } = await pay();
      expect(ok).toBe(false);
      // An earlier try may have been charged: only this one is told.
      expect(message).toContain('ahora no se envió ningún cobro');
      expect(message).not.toContain('puede que ya esté hecho');
    });

    it('says why it was refused though the purchases cannot be read', async () => {
      reads(orders(opened), onSale, rejection(503, 'ERR_MARKET_SUSPENDED'));
      noAnswer();
      expect(await pay()).toEqual({ ok: false, code: 'ERR_MARKET_SUSPENDED', message: 'No se puede.' });
    });

    it('finds out from the check that another tab paid it', async () => {
      reads(orders(opened), onSale, rejection(409, 'ERR_ORDER_RESERVATION_EXPIRED'), orders({ ...opened, purchase_state: 'PAID' }));
      expect(await pay()).toMatchObject({ ok: true, message: expect.stringContaining('Pago recibido') });
    });

    it('finds out from the check that the money was in already', async () => {
      reads(orders(opened), onSale, rejection(409, 'ERR_ORDER_PAYMENT_PENDING'), orders({ ...opened, purchase_state: 'CHARGED_WITHOUT_TICKETS' }));
      expect(await pay()).toMatchObject({ ok: false, message: expect.stringContaining('No pagues otra vez') });
    });

    it.each([
      ['PAID', true, 'Pago recibido'],
      ['CHARGED_WITHOUT_TICKETS', false, 'No pagues otra vez'],
      ['RESERVATION_EXPIRED', false, 'no se cobró nada'],
    ])('charges nothing for an order that is %s', async (purchase_state, ok, message) => {
      reads(orders({ ...order, purchase_state }), onSale);

      expect(await pay()).toMatchObject({ ok, message: expect.stringContaining(message) });
      expect(written()).toEqual([]);
    });

    it.each([order, opened])('charges nothing when the raffle would give no tickets', async (pending) => {
      reads(orders(pending), [200, { status: 'CANCELLED', payment_open: false, ends_at: '2099-12-27T20:00:00Z', tickets_available: 90 }]);

      expect(await pay()).toMatchObject({ ok: false, message: expect.stringContaining('no daría los boletos') });
      expect(written()).toEqual([]);
    });

    it('charges nothing while the market is suspended', async () => {
      reads(orders(opened), [200, { status: 'ACTIVE', payment_open: false, ends_at: '2099-12-27T20:00:00Z', tickets_available: 90 }]);
      expect(await pay()).toMatchObject({ ok: false, message: expect.stringContaining('no daría los boletos') });
      expect(written()).toEqual([]);
    });

    it.each([order, opened])('charges nothing once the reservation ran out, though the raffle sells', async (pending) => {
      reads(orders({ ...pending, reserved_until: '2026-01-01T00:00:00Z' }), onSale);
      expect(await pay()).toMatchObject({ ok: false, message: expect.stringContaining('no daría los boletos') });
      expect(written()).toEqual([]);
      expect(page()).toHaveLength(1);
    });

    it('charges nothing that would come too late for its tickets', async () => {
      reads(orders({ ...opened, reserved_until: '2026-01-01T00:00:00Z' }), [200, { status: 'ENDED_TIME', payment_open: true, ends_at: '2026-01-01T00:00:00Z', tickets_available: 90 }]);
      expect(await pay()).toMatchObject({ ok: false, message: expect.stringContaining('no daría los boletos') });
      expect(written()).toEqual([]);
    });

    it('charges nothing for an order that is not hers', async () => {
      reads(orders(), onSale);
      await expect(pay()).rejects.toThrow('NOT_FOUND');
      expect(written()).toEqual([]);
    });

    it('charges nothing while the order cannot be read', async () => {
      reads(rejection(500, 'ERR_INTERNAL'), onSale);
      expect(await pay()).toMatchObject({ ok: false, message: 'No se puede.' });
      expect(written()).toEqual([]);
    });

    it.each([
      ['PAID', true, 'Pago recibido'],
      ['CHARGED_WITHOUT_TICKETS', false, 'No pagues otra vez'],
      ['PAYMENT_OPEN', false, 'no se cobrará dos veces'],
    ])('says what the database has when the notice gets no answer: %s', async (purchase_state, ok, message) => {
      reads(orders(opened), onSale, PASSES);
      noAnswer();
      then(orders({ ...opened, purchase_state }));

      expect(await pay()).toMatchObject({ ok, message: expect.stringContaining(message) });
    });

    it('says that it may be paid when nothing can be read either', async () => {
      reads(orders(opened), onSale, PASSES);
      noAnswer();
      noAnswer();

      expect(await pay()).toMatchObject({ ok: false, fate: 'lost', message: expect.stringContaining('puede que ya esté hecho') });
      expect(page()).toEqual([]);
    });

    it('gives the refusal of a payment that cannot be opened', async () => {
      reads(orders(order), onSale, rejection(503, 'ERR_MARKET_SUSPENDED'), orders(order));
      expect(await pay()).toMatchObject({ ok: false, message: 'No se puede. No se cobró nada.' });

      fetchMock.mockReset();
      // Another tab opened it in between.
      reads(orders(order), onSale, rejection(409, 'ERR_ORDER_PAYMENT_PENDING'), orders(opened));
      expect(await pay()).toMatchObject({ ok: false, message: expect.stringContaining('no se cobrará dos veces') });
    });

    it('does not say that nothing was charged when the notice is refused', async () => {
      reads(orders(opened), onSale, PASSES, rejection(422, 'ERR_PAYMENT_AMOUNT_MISMATCH'), orders(opened));
      expect((await pay()).message).toBe('No se puede.');
    });

    it('does not call money without a ticket a success', async () => {
      reads(orders(opened), onSale, PASSES, [200, { applied: false, rejection_code: 'ERR_MARKET_SUSPENDED', ticket_ids: [] }]);

      expect(await pay()).toMatchObject({ ok: false, message: expect.stringContaining('No pagues otra vez'), code: 'ERR_MARKET_SUSPENDED' });
      expect(page()).toHaveLength(1);
    });
  });
});
