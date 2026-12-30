import { createHash, randomUUID } from 'node:crypto';
import { expect, test, type APIRequestContext } from '@playwright/test';
import { queryAsOwner, setMarket } from './database';
import { bearerOf } from './people';

// The people and the documents of local/fixtures.json and local/seed_market.sql.
const OWNER = 'a1000000-0000-4000-8000-000000000009';
const COMPLIANCE = 'a1000000-0000-4000-8000-000000000003';
const RISK = 'a1000000-0000-4000-8000-000000000004';
const VALUATOR = 'a1000000-0000-4000-8000-000000000005';
const LEGAL = 'a1000000-0000-4000-8000-000000000006';
const MODERATOR = 'a1000000-0000-4000-8000-000000000007';
const BUYER = 'a1000000-0000-4000-8000-000000000008';
const RAFFLE_RULES = 'a3000000-0000-4000-8000-000000000003';
const TITLE_AFFIDAVIT = 'a3000000-0000-4000-8000-000000000004';
const TERMS_TEMPLATE = 'a3000000-0000-4000-8000-000000000005';

// The spaces at the end are on purpose: the text has to reach the database as it was written.
const TERMS = 'Bases del sorteo de ensayo.\nEl premio se entrega en Lima.  \n';

const pen = (amount: string) => ({ amount, currency: 'PEN' });
const sha256 = (text: string) => createHash('sha256').update(text).digest('hex');
const lima = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Lima' }).format(new Date());

type Answer = { status: number; body: Record<string, unknown> & { error?: { code: string; message: string } } };

/** One trace for a whole raffle, and another one for a whole purchase. */
class Caller {
  readonly trace = randomUUID();
  constructor(private readonly request: APIRequestContext) {}

  async post(actor: string, path: string, data: object = {}, headers: Record<string, string> = {}): Promise<Answer> {
    const response = await this.request.post(`${process.env.LIBOX_E2E_API_URL}/api/v2${path}`, {
      data,
      headers: { Authorization: await bearerOf(actor), 'X-Trace-Id': this.trace, ...headers },
    });
    return { status: response.status(), body: await response.json() };
  }

  /** The step has to work: its body is the answer. */
  async ok(actor: string, path: string, data: object = {}, headers: Record<string, string> = {}) {
    const { status, body } = await this.post(actor, path, data, headers);
    expect(status, `${path}: ${JSON.stringify(body)}`).toBeLessThan(300);
    return body;
  }
}

function draft(organizer: string, slug: string, net: string, declared: string) {
  return {
    client_id: organizer,
    title: 'Sorteo de una bicicleta',
    slug,
    target_net: pen(net),
    ticket_price: pen('1000'),
    unclaimed_route: 'CANCEL',
    ends_at: new Date(Date.now() + 10 * 24 * 3600 * 1000).toISOString(),
    prize: {
      category: 'P_A', regime: 'EXISTENTE', title: 'Bicicleta urbana',
      description: 'Nueva, en su caja', declared_value: pen(declared),
    },
  };
}

/** Steps 2 to 5.2: a raffle waiting for its valuation, with two references of the same price. */
async function raffleToValue(caller: Caller, organizer: string, slug: string, net: string, declared: string) {
  const created = await caller.ok(OWNER, '/raffles', draft(organizer, slug, net, declared));
  const raffle = created.raffle_id as string;
  await caller.ok(OWNER, `/raffles/${raffle}/terms`, { content: TERMS, template_version_id: TERMS_TEMPLATE });
  expect(await caller.ok(OWNER, `/raffles/${raffle}/submit`)).toMatchObject({ status: 'PENDING_VALUATION' });
  const { valuation_id: valuation, band } = await caller.ok(VALUATOR, `/prizes/${created.prize_id}/valuations`);
  for (const shop of ['uno', 'dos']) {
    await caller.ok(VALUATOR, `/valuations/${valuation}/references`, {
      source_name: `Comercio ${shop}`, source_url: `https://comercio-${shop}.test/bicicleta`,
      price: pen(declared), captured_on: lima(),
    });
  }
  return { created, raffle, valuation: valuation as string, band };
}

/** Everything a rejection could have left behind. */
const written = () => queryAsOwner<Record<string, number>>(`SELECT
  (SELECT count(*) FROM state_transitions) AS transitions, (SELECT count(*) FROM audit_events) AS audits,
  (SELECT count(*) FROM event_outbox) AS events, (SELECT count(*) FROM raffle_terms WHERE frozen_at IS NOT NULL) AS frozen,
  (SELECT count(*) FROM orders) AS orders, (SELECT count(*) FROM payments) AS payments,
  (SELECT count(*) FROM tickets) AS tickets, (SELECT count(*) FROM journal_entries) AS entries,
  (SELECT count(*) FROM prize_valuations WHERE outcome = 'APPROVED') AS approved`)[0];

test.describe.configure({ mode: 'serial' });

let organizer: string;
let published: string;

test.beforeAll(async ({ request }) => {
  const caller = new Caller(request);
  await caller.ok(OWNER, '/local/identity-verifications', { result: 'PASS' });
  const client = await caller.ok(OWNER, '/clients', { kind: 'NATURAL', display_name: 'Rifas del Norte', market: 'PE' });
  organizer = client.client_id as string;
  const year = new Date().getFullYear() + 1;
  await caller.ok(OWNER, `/clients/${organizer}/kyb`);
  await caller.ok(COMPLIANCE, `/clients/${organizer}/kyb/decisions`,
    { outcome: 'APPROVED', reason: 'Expediente completo y revisado', expires_on: `${year}-12-01` });
  await caller.ok(RISK, `/clients/${organizer}/activation`, { reason: 'Organizador revisado, se activa' });

  await caller.ok(BUYER, '/local/identity-verifications', { result: 'PASS' });
  // Elena may have accepted them already on screen, and nobody accepts the same version twice.
  const accepted = await caller.post(BUYER, '/legal/acceptances', { document_version_id: RAFFLE_RULES, evidence_hash: sha256(RAFFLE_RULES) });
  expect([undefined, 'ERR_LEGAL_ALREADY_ACCEPTED']).toContain(accepted.body.error?.code);
});

test('a raffle goes from its draft to the first paid ticket', async ({ request }) => {
  const seller = new Caller(request);
  const { created, raffle, valuation, band } = await raffleToValue(seller, organizer, 'bicicleta-urbana', '80000', '50000');
  expect(created).toMatchObject({
    gross_required: pen('100000'), libox_fee: pen('20000'), client_net: pen('80000'), total_tickets: 100,
  });
  expect(created.raffle_code).toMatch(/^LBX-\d{6}-[A-Z0-9]{5}$/);
  expect(band).toBe('V1');

  const decision = await seller.ok(VALUATOR, `/valuations/${valuation}/decisions`,
    { outcome: 'APPROVED', approved_value: pen('50000'), reason: 'Precio contrastado en dos comercios' });
  expect(decision).toMatchObject({ outcome: 'APPROVED', raffle_id: raffle, minimum: { tickets: 63, amount: pen('62500') } });
  expect(await seller.ok(VALUATOR, `/raffles/${raffle}/valuation-gate/decisions`, { outcome: 'PASSED' }))
    .toMatchObject({ status: 'PENDING_LEGAL' });
  expect(await seller.ok(LEGAL, `/raffles/${raffle}/legal-gate/decisions`, { outcome: 'PASSED' }))
    .toMatchObject({ status: 'PENDING_APPROVAL' });
  await seller.ok(OWNER, '/legal/acceptances', {
    client_id: organizer, document_version_id: TITLE_AFFIDAVIT, evidence_hash: sha256(TITLE_AFFIDAVIT), scope_raffle_id: raffle,
  });

  await test.step('it is not published without freezing its terms', async () => {
    const before = written();
    const rejected = await seller.post(MODERATOR, `/raffles/${raffle}/moderation/decisions`, { outcome: 'APPROVE_IMMEDIATE' });
    expect([rejected.status, rejected.body.error?.code]).toEqual([422, 'ERR_RAFFLE_TERMS_MISSING']);
    expect(written()).toEqual(before);
  });

  expect(await seller.ok(MODERATOR, `/raffles/${raffle}/moderation/decisions`,
    { outcome: 'APPROVE_IMMEDIATE', terms: TERMS, minimum: decision.minimum })).toMatchObject({ status: 'ACTIVE' });

  published = raffle;
  const buyer = new Caller(request);
  const purchase = { raffle_id: raffle, quantity: 1 };
  const key = { 'Idempotency-Key': randomUUID() };

  await test.step('nobody buys while the market is suspended at its first level', async () => {
    setMarket('SUSPENDED_L1');
    try {
      const before = written();
      const rejected = await buyer.post(BUYER, '/orders', purchase, key);
      expect([rejected.status, rejected.body.error?.code]).toEqual([503, 'ERR_MARKET_SUSPENDED']);
      expect(written()).toEqual(before);
    } finally {
      setMarket('ACTIVE');
    }
  });

  const order = await buyer.ok(BUYER, '/orders', purchase, key);
  expect(order).toMatchObject({ created: true, cash_amount: pen('1000') });
  expect(await buyer.ok(BUYER, '/orders', purchase, key)).toMatchObject({ created: false, order_id: order.order_id });

  const payment = await buyer.ok(BUYER, `/local/orders/${order.order_id}/payments`);
  const settled = await buyer.ok(BUYER, '/local/payment-approvals',
    { provider_reference: payment.provider_reference, amount: order.cash_amount });
  expect(settled).toMatchObject({ applied: true, rejection_code: null, order_id: order.order_id });
  expect(settled.ticket_ids).toHaveLength(1);

  await test.step('what is left, looked at as the owner of the database', async () => {
    expect(queryAsOwner(`SELECT status, tickets_issued, raffle_code FROM raffles WHERE id = '${raffle}'`))
      .toEqual([{ status: 'ACTIVE', tickets_issued: 1, raffle_code: created.raffle_code }]);
    expect(queryAsOwner(`SELECT content, frozen_at IS NOT NULL AS frozen FROM raffle_terms WHERE raffle_id = '${raffle}'`))
      .toEqual([{ content: TERMS, frozen: true }]);
    expect(queryAsOwner(`
      SELECT t.from_state, t.to_state, t.actor_id, t.actor_subrole,
             (SELECT count(*) FROM event_outbox e WHERE e.aggregate_id = t.entity_id AND e.trace_id = t.trace_id
                 AND e.actor_id = t.actor_id AND e.event_name = f.event_name) AS events,
             (SELECT count(*) FROM audit_events a WHERE a.id = t.audit_event_id AND a.entity_id = t.entity_id
                 AND a.trace_id = t.trace_id AND a.actor_id = t.actor_id) AS audits
        FROM state_transitions t
        JOIN fsm_transitions f ON f.entity_type = t.entity_type AND f.from_state = t.from_state AND f.trigger_code = t.trigger_code
       WHERE t.entity_type = 'raffle' AND t.entity_id = '${raffle}'
       ORDER BY array_position(ARRAY['DRAFT', 'PENDING_VALUATION', 'PENDING_LEGAL', 'PENDING_APPROVAL'], t.from_state::text)`))
      .toEqual([
        { from_state: 'DRAFT', to_state: 'PENDING_VALUATION', actor_id: OWNER, actor_subrole: 'CLIENT_OWNER', events: 1, audits: 1 },
        { from_state: 'PENDING_VALUATION', to_state: 'PENDING_LEGAL', actor_id: VALUATOR, actor_subrole: 'SUPPORT_VALUATOR', events: 1, audits: 1 },
        { from_state: 'PENDING_LEGAL', to_state: 'PENDING_APPROVAL', actor_id: LEGAL, actor_subrole: 'ADMIN_LEGAL_COMPLIANCE', events: 1, audits: 1 },
        { from_state: 'PENDING_APPROVAL', to_state: 'ACTIVE', actor_id: MODERATOR, actor_subrole: 'ADMIN_MODERATION', events: 1, audits: 1 },
      ]);
    expect(queryAsOwner(`SELECT o.id, o.status, o.gross_amount, p.status AS payment, p.amount
        FROM orders o LEFT JOIN payments p ON p.order_id = o.id WHERE o.raffle_id = '${raffle}'`))
      .toEqual([{ id: order.order_id, status: 'PAID', gross_amount: 1000, payment: 'APPROVED', amount: 1000 }]);
    expect(queryAsOwner(`SELECT id, status, order_id, owner_user_id FROM tickets WHERE raffle_id = '${raffle}'`))
      .toEqual([{ id: (settled.ticket_ids as string[])[0], status: 'ISSUED', order_id: order.order_id, owner_user_id: BUYER }]);
    expect(queryAsOwner(`SELECT e.transaction_code, sum(l.debit)::int AS debit, sum(l.credit)::int AS credit
        FROM journal_entries e JOIN journal_lines l ON l.entry_id = e.id WHERE e.reference_id = '${order.order_id}'
       GROUP BY e.id, e.transaction_code ORDER BY e.transaction_code`))
      .toEqual([
        { transaction_code: 'T-01', debit: 1000, credit: 1000 },
        { transaction_code: 'T-05', debit: 800, credit: 800 },
      ]);
  });
});

/** What a payment leaves behind for one order. */
const settledFor = (order: string) => queryAsOwner(`SELECT
  (SELECT status FROM payments WHERE order_id = '${order}') AS payment,
  (SELECT count(*) FROM tickets WHERE order_id = '${order}') AS tickets,
  (SELECT count(*) FROM journal_entries WHERE reference_id = '${order}') AS entries`)[0];

test('no payment is opened while it would give no ticket, and the reservation can be paid later', async ({ request }) => {
  const buyer = new Caller(request);
  const order = await buyer.ok(BUYER, '/orders', { raffle_id: published, quantity: 1 }, { 'Idempotency-Key': randomUUID() });

  setMarket('SUSPENDED_L1');
  try {
    const before = written();
    const rejected = await buyer.post(BUYER, `/local/orders/${order.order_id}/payments`);
    expect([rejected.status, rejected.body.error?.code]).toEqual([503, 'ERR_MARKET_SUSPENDED']);
    expect(written()).toEqual(before);
  } finally {
    setMarket('ACTIVE');
  }

  const payment = await buyer.ok(BUYER, `/local/orders/${order.order_id}/payments`);
  expect(await buyer.ok(BUYER, '/local/payment-approvals', { provider_reference: payment.provider_reference, amount: order.cash_amount }))
    .toMatchObject({ applied: true, order_id: order.order_id });
});

test('money that comes in while the market is suspended issues no ticket, and says so', async ({ request }) => {
  const buyer = new Caller(request);
  const order = await buyer.ok(BUYER, '/orders', { raffle_id: published, quantity: 1 }, { 'Idempotency-Key': randomUUID() });
  const payment = await buyer.ok(BUYER, `/local/orders/${order.order_id}/payments`);
  const notice = { provider_reference: payment.provider_reference, amount: order.cash_amount };

  setMarket('SUSPENDED_L1');
  try {
    // Asking first says it before anybody pays.
    const before = written();
    const checked = await buyer.post(BUYER, `/local/orders/${order.order_id}/payment-checks`);
    expect([checked.status, checked.body.error?.code]).toEqual([503, 'ERR_MARKET_SUSPENDED']);
    expect(written()).toEqual(before);

    expect(await buyer.ok(BUYER, '/local/payment-approvals', notice))
      .toMatchObject({ applied: false, rejection_code: 'ERR_MARKET_SUSPENDED', order_id: order.order_id, ticket_ids: [] });
  } finally {
    setMarket('ACTIVE');
  }
  // The money is on record, and only the money.
  expect(settledFor(order.order_id as string)).toEqual({ payment: 'APPROVED', tickets: 0, entries: 1 });
});

test('a prize over S/ 1,000 is not approved', async ({ request }) => {
  const caller = new Caller(request);
  const { valuation, band } = await raffleToValue(caller, organizer, 'laptop', '200000', '150000');
  expect(band).toBe('V2');

  const before = written();
  const rejected = await caller.post(VALUATOR, `/valuations/${valuation}/decisions`,
    { outcome: 'APPROVED', approved_value: pen('150000'), reason: 'Precio contrastado en dos comercios' });

  expect([rejected.status, rejected.body.error?.code]).toEqual([422, 'ERR_OPER_BAND_UNSUPPORTED']);
  expect(rejected.body.error?.message).toContain('S/ 1,000');
  expect(written()).toEqual(before);
});
