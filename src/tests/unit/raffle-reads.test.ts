import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fetchRaffle, fetchRaffles } from '@/lib/raffles/api';

const fetchMock = vi.fn<typeof fetch>();
const answer = (status: number, body: unknown) => fetchMock.mockResolvedValueOnce(Response.json(body, { status }));
const refuse = (status: number, code: string) => answer(status, { error: { code, message: 'No se puede.', trace_id: 't' } });
const asked = () => fetchMock.mock.calls.map(([url, init]) => [
  String(url).replace('http://127.0.0.1:9999/api/v2', ''), new Headers(init?.headers).get('X-Libox-Local-Actor'),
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

    expect(await fetchRaffle('julia', 'r1')).toEqual({ ok: true, data: { ...managed, valuation: { valuation_id: 'v1', outcome: 'PENDING' } } });
    expect(asked()).toEqual([['/raffles/r1/management', 'julia'], ['/valuations/v1', 'julia']]);
  });

  it('asks for no valuation while there is none', async () => {
    answer(200, { raffle_id: 'r1', valuation_id: null });

    expect(await fetchRaffle('julia', 'r1')).toMatchObject({ ok: true, data: { valuation: null } });
    expect(fetchMock).toHaveBeenCalledOnce();
  });

  it('goes without it for somebody who may not read it', async () => {
    answer(200, managed);
    refuse(403, 'ERR_RBAC_FORBIDDEN');

    expect(await fetchRaffle('carmen', 'r1')).toMatchObject({ ok: true, data: { raffle_id: 'r1', valuation: null } });
  });

  it('does not pass a valuation that failed for one that is not there', async () => {
    answer(200, managed);
    refuse(500, 'ERR_INTERNAL');

    expect(await fetchRaffle('julia', 'r1')).toMatchObject({ ok: false, status: 500 });
  });

  it('gives the failure of the raffle as it is', async () => {
    refuse(404, 'ERR_RESOURCE_NOT_FOUND');

    expect(await fetchRaffle('elena', 'r1')).toMatchObject({ ok: false, status: 404 });
  });
});

describe('fetchRaffles', () => {
  it('asks for the last ones, or for the page of a cursor', async () => {
    answer(200, { raffles: [], next_cursor: null });
    answer(200, { raffles: [], next_cursor: null });

    await fetchRaffles('julia', 'c1');
    await fetchRaffles('julia', 'c1', 'a+b/c');

    expect(asked()).toEqual([['/clients/c1/raffles', 'julia'], ['/clients/c1/raffles?cursor=a%2Bb%2Fc', 'julia']]);
  });
});
