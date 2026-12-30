import type { ReactElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import OrganizersPage from '@/app/organizadores/page';
import ReviewPage from '@/app/organizadores/revision/page';
import RafflePage from '@/app/organizadores/sorteos/[raffleId]/page';

const PEOPLE = {
  tomas: { id: 'tomas', name: 'Tomás Paz', role: 'Titular', verified: true, staff: false },
  hugo: { id: 'hugo', name: 'Hugo Salinas', role: 'Legal', verified: true, staff: true },
};
let acting: keyof typeof PEOPLE = 'hugo';
vi.mock('next/headers', () => ({ cookies: async () => ({ get: () => ({ value: 'token' }) }) }));
vi.mock('@/lib/organizers/local', async (original) => ({
  ...(await original<object>()),
  currentPerson: async () => ({ ok: true, data: { person: PEOPLE[acting] } }),
}));
/* The steps have their own tests. */
vi.mock('@/components/raffles/raffle-path', () => ({ RafflePath: () => '[los pasos]' }));

const waiting = (id: string, status: string) => ({
  raffle_id: id, raffle_code: 'LBX-202612-AB12C', title: `Sorteo ${id}`, status, market: 'PE', client_id: 'c1', client_name: 'Rifas Tomás',
  total_tickets: 100, waiting_since: '2026-12-29T15:30:00.123456Z',
});
const pen = (amount: string) => ({ amount, currency: 'PEN' });
const MANAGED = {
  raffle_id: 'r1', raffle_code: 'LBX-202612-AB12C', client_id: 'c1', title: 'Sorteo de una bici', status: 'PENDING_LEGAL', total_tickets: 100,
  gross_required: pen('100000'), libox_fee: pen('20000'), client_net: pen('80000'), ends_at: '2027-01-05T23:00:00Z', published_at: null,
  affidavit_accepted: true, valuation_id: null,
};
const refusal = (status: number, code: string, message: string) => ({ status, body: { error: { code, message }, trace_id: 't' } });
const FORBIDDEN = refusal(403, 'ERR_RBAC_FORBIDDEN', 'Con tu rol no puedes hacer esto.');
const DOWN = refusal(503, 'ERR_UNAVAILABLE', 'El servicio no responde.');
const queue = (items: object[], next: string | null = null) => ({ status: 200, body: { items, next_cursor: next, trace_id: 't' } });

const fetchMock = vi.fn<typeof fetch>();
let answer: { status: number; body: unknown };
const asked = () => fetchMock.mock.calls.map(([url]) => String(url).replace('http://127.0.0.1:9999/api/v2', '')).filter((path) => path.startsWith('/staff'));

const textOf = (html: string) => html.replaceAll(/<[^>]+>/g, ' ').replaceAll(/\s+/g, ' ');
const htmlOf = async (page: Promise<ReactElement>) => renderToStaticMarkup(await page);
const review = (query: Record<string, string> = {}) => htmlOf(ReviewPage({ params: Promise.resolve({}), searchParams: Promise.resolve(query) }));

beforeEach(() => {
  acting = 'hugo';
  answer = queue([]);
  vi.stubEnv('LIBOX_API_URL', 'http://127.0.0.1:9999');
  vi.stubGlobal('fetch', fetchMock);
  fetchMock.mockImplementation(async (url) => {
    if (String(url).includes('/staff/raffles/pending')) return Response.json(answer.body, { status: answer.status });
    return Response.json(String(url).endsWith('/management') ? MANAGED : { clients: [] });
  });
});

afterEach(() => {
  vi.resetAllMocks();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe('the queue of the raffles that wait for a review', () => {
  it('says of each one whose it is, its step and since when it waits, and leads to it', async () => {
    answer = queue([waiting('r1', 'PENDING_VALUATION'), waiting('r2', 'PENDING_LEGAL')]);
    const html = await review();
    expect(textOf(html)).toMatch(/Sorteo r1 .*Rifas Tomás .*Espera desde el 29 de diciembre a las 10:30 .*En valoración .*Sorteo r2 .*En revisión legal/);
    expect(html).toContain('href="/organizadores/sorteos/r1"');
    expect(asked()).toEqual(['/staff/raffles/pending']);
  });

  it('says when nothing waits', async () => {
    const text = textOf(await review());
    expect(text).toContain('No hay sorteos por revisar.');
    expect(text).not.toMatch(/Primero|Ver /);
  });

  it('goes by pages, and comes back to the beginning', async () => {
    answer = queue([waiting('r1', 'PENDING_LEGAL')], 'a-b_c');
    const first = await review();
    expect(first).toContain('href="/organizadores/revision?desde=a-b_c"');
    expect(first).not.toContain('Ver desde el principio');

    answer = queue([]);
    const last = await review({ desde: 'a-b_c' });
    expect(asked().at(-1)).toBe('/staff/raffles/pending?cursor=a-b_c');
    expect(textOf(last)).toContain('No hay más sorteos por revisar.');
    expect(last).toContain('href="/organizadores/revision"');
  });

  it('gives the way back from a page that does not exist', async () => {
    answer = refusal(400, 'ERR_INVALID_REQUEST', 'No.');
    const html = await review({ desde: 'x' });
    expect(textOf(html)).toContain('Esta página de la lista no existe. Vuelve al principio.');
    expect(html).toContain('href="/organizadores/revision"');
    expect(textOf(html)).not.toContain('No hay más');
  });

  it('takes an address without a page for the first one', async () => {
    await review({ desde: '' });
    expect(asked()).toEqual(['/staff/raffles/pending']);
  });

  it.each([['whoever may not see it', FORBIDDEN], ['a service that is down', DOWN]])('does not pass %s for an empty queue', async (_, failure) => {
    answer = failure;
    const text = textOf(await review());
    expect(text).toContain((failure.body.error as { message: string }).message);
    expect(text).not.toContain('No hay sorteos');
  });
});

describe('the way to the queue', () => {
  const pages = {
    'the list of organizers': () => htmlOf(OrganizersPage()),
    'the page of a raffle': () => htmlOf(RafflePage({ params: Promise.resolve({ raffleId: 'r1' }), searchParams: Promise.resolve({}) })),
  };

  it.each(Object.entries(pages))('is in %s for the staff that sees some step', async (_, page) => {
    expect(await page()).toContain('href="/organizadores/revision"');
  });

  it.each(Object.entries(pages))('is not in %s for the staff that sees none', async (_, page) => {
    answer = FORBIDDEN;
    expect(await page()).not.toContain('/organizadores/revision');
  });

  it.each(Object.entries(pages))('is not in %s for an owner, and nobody asks', async (_, page) => {
    acting = 'tomas';
    expect(await page()).not.toContain('/organizadores/revision');
    expect(asked()).toEqual([]);
  });

  it.each(Object.entries(pages))('does not hold %s for long when the queue does not answer', async (_, page) => {
    const timeout = vi.spyOn(AbortSignal, 'timeout');
    await page();
    const at = fetchMock.mock.calls.findIndex(([url]) => String(url).includes('/staff/'));
    expect(timeout.mock.calls[at][0]).toBeLessThanOrEqual(2000);
  });

  it.each(Object.entries(pages))('is still in %s when nobody knows, and the page stands', async (_, page) => {
    answer = DOWN;
    const html = await page();
    expect(html).toContain('href="/organizadores/revision"');
    expect(html).not.toContain('El servicio no responde.');
  });
});
