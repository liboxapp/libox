import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fetchCatalog, fetchHoldings, fetchMissing, fetchOrders, fetchPublished, fetchRaffle, fetchRaffles } from '@/lib/raffles/api';

vi.mock('next/headers', () => ({ cookies: async () => ({ get: () => ({ value: 'token' }) }) }));

const fetchMock = vi.fn<typeof fetch>();
const answer = (status: number, body: unknown) => fetchMock.mockResolvedValueOnce(Response.json(body, { status }));
const refuse = (status: number, code: string) => answer(status, { error: { code, message: 'No se puede.', trace_id: 't' } });
const asked = () => fetchMock.mock.calls.map(([url, init]) => [
  String(url).replace('http://127.0.0.1:9999/api/v2', ''), new Headers(init?.headers).get('Authorization'),
]);

beforeEach(() => {
  vi.stubEnv('LIBOX_API_URL', 'http://127.0.0.1:9999');
  vi.stubGlobal('fetch', fetchMock);
});

afterEach(() => {
  vi.resetAllMocks();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe('fetchRaffle', () => {
  const managed = { raffle_id: 'r1', valuation_id: 'v1' };

  it('brings the valuation along', async () => {
    answer(200, managed);
    answer(200, { valuation_id: 'v1', outcome: 'PENDING' });

    expect(await fetchRaffle('r1')).toEqual({ ok: true, data: { ...managed, valuation: { valuation_id: 'v1', outcome: 'PENDING' } } });
    expect(asked()).toEqual([['/raffles/r1/management', 'Bearer token'], ['/valuations/v1', 'Bearer token']]);
  });

  it('asks for no valuation while it is told of none', async () => {
    answer(200, { raffle_id: 'r1', valuation_id: null });

    expect(await fetchRaffle('r1')).toMatchObject({ ok: true, data: { valuation: null } });
    expect(fetchMock).toHaveBeenCalledOnce();
  });

  it('does not pass a valuation that failed for one that is not there', async () => {
    answer(200, managed);
    refuse(500, 'ERR_INTERNAL');

    expect(await fetchRaffle('r1')).toMatchObject({ ok: false, status: 500 });
  });

  it('gives the failure of the raffle as it is', async () => {
    refuse(404, 'ERR_RESOURCE_NOT_FOUND');

    expect(await fetchRaffle('r1')).toMatchObject({ ok: false, status: 404 });
  });
});

describe('fetchRaffles', () => {
  it('asks for the last ones, or for the page of a cursor', async () => {
    answer(200, { raffles: [], next_cursor: null });
    answer(200, { raffles: [], next_cursor: null });

    await fetchRaffles('c1');
    await fetchRaffles('c1', 'a+b/c');

    expect(asked()).toEqual([['/clients/c1/raffles', 'Bearer token'], ['/clients/c1/raffles?cursor=a%2Bb%2Fc', 'Bearer token']]);
  });
});

describe('what a buyer reads', () => {
  it('reads what is for sale by pages, as nobody in particular', async () => {
    answer(200, { items: [], next_cursor: null });
    answer(200, { items: [], next_cursor: null });

    await fetchCatalog();
    await fetchCatalog('r 1');
    expect(asked()).toEqual([['/raffles', null], ['/raffles?cursor=r%201', null]]);
  });

  it('reads a published raffle as nobody in particular', async () => {
    answer(200, { raffle_id: 'r1' });

    expect(await fetchPublished('r1')).toMatchObject({ ok: true, data: { raffle_id: 'r1' } });
    expect(asked()).toEqual([['/raffles/r1', null]]);
  });

  it('reads all the orders, for the one to go on with may be in a later page', async () => {
    answer(200, { items: [{ order_id: 'o3' }, { order_id: 'o2' }], next_cursor: 'o2' });
    answer(200, { items: [{ order_id: 'o1' }], next_cursor: null });

    expect(await fetchOrders('r1')).toEqual({ ok: true, data: [{ order_id: 'o3' }, { order_id: 'o2' }, { order_id: 'o1' }] });
    expect(asked()).toEqual([['/me/orders/r1?limit=100', 'Bearer token'], ['/me/orders/r1?limit=100&cursor=o2', 'Bearer token']]);
  });

  it('does not pass a part of the orders for all of them', async () => {
    answer(200, { items: [{ order_id: 'o3' }], next_cursor: 'o3' });
    refuse(500, 'ERR_INTERNAL');

    expect(await fetchOrders('r1')).toMatchObject({ ok: false, status: 500 });
  });

  it('asks which documents are missing for something', async () => {
    answer(200, { missing: [{ document_code: 'RAFFLE_RULES' }] });

    expect(await fetchMissing('PURCHASE', 'r1')).toEqual({ ok: true, data: [{ document_code: 'RAFFLE_RULES' }] });
    expect(asked()).toEqual([['/legal/gate?action=PURCHASE&raffle_id=r1', 'Bearer token']]);
  });

  it('reads the tickets by pages', async () => {
    answer(200, { items: [], next_cursor: null });
    answer(200, { items: [], next_cursor: null });

    await fetchHoldings();
    await fetchHoldings('r 1');
    expect(asked()).toEqual([['/me/tickets', 'Bearer token'], ['/me/tickets?cursor=r%201', 'Bearer token']]);
  });
});
