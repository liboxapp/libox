import type { ReactElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import PurchasePage from '@/app/organizadores/sorteos/[raffleId]/comprar/page';
import { fetchManagement, fetchMissing, fetchOrders, fetchPublished } from '@/lib/raffles/api';

vi.mock('@/lib/raffles/api', () => ({ fetchManagement: vi.fn(), fetchMissing: vi.fn(), fetchOrders: vi.fn(), fetchPublished: vi.fn() }));
vi.mock('@/lib/organizers/local', async (original) => {
  const person = { id: 'elena', name: 'Elena Rojas', role: 'Compradora', verified: true, staff: false };
  return { ...(await original<object>()), currentPerson: async () => ({ ok: true, data: { person } }) };
});
/* What was bought has its own tests. Here, only what it is given. */
vi.mock('@/components/raffles/purchase-path', () => ({
  PurchasePath: ({ orders, documents, now }: { orders: unknown[]; documents: unknown; now: string }) => `[${orders.length} compras, ${JSON.stringify(documents)}, ${now}]`,
}));

const RAFFLE = {
  raffle_id: 'r1', slug: 'una-bici', title: 'Sorteo de una bici', status: 'ACTIVE', ends_at: '2027-01-05T23:00:00Z', prize: { title: 'Bicicleta' },
  total_tickets: 100, tickets_sold: 5, tickets_available: 90, sale_open: true, payment_open: true, market_open: true,
};
const answer = (mock: unknown, value: unknown) => vi.mocked(mock as typeof fetchOrders).mockResolvedValue(value as never);
const refusal = { ok: false, status: 503, message: 'El servicio no responde.' };

/** The page is an element of another one, which React would only wait for in the server. */
async function shown() {
  const outer = (await page()) as ReactElement<object, (props: object) => Promise<ReactElement>>;
  return textOf(await outer.type(outer.props));
}
const page = () => PurchasePage({ params: Promise.resolve({ raffleId: 'r1' }), searchParams: Promise.resolve({}) });
const textOf = (shown: ReactElement) => renderToStaticMarkup(shown).replaceAll(/<[^>]+>/g, ' ').replaceAll(/\s+/g, ' ');

beforeEach(() => {
  vi.useFakeTimers({ now: new Date('2026-12-27T19:00:00Z') });
  answer(fetchManagement, { ok: false, status: 404, message: 'No existe.' });
  answer(fetchPublished, { ok: true, data: RAFFLE });
  answer(fetchOrders, { ok: true, data: [] });
  answer(fetchMissing, { ok: true, data: [] });
});

afterEach(() => {
  vi.useRealTimers();
  vi.resetAllMocks();
});

describe('the page to buy', () => {
  it('gives what was bought and the hour it is, and says nothing against buying', async () => {
    const text = await shown();
    expect(text).toContain('Premio: Bicicleta');
    expect(text).toContain('[0 compras, [], 2026-12-27T19:00:00.000Z]');
    expect(text).not.toMatch(/no vende|no se venden|no queda/);
  });

  it('tells who manages the raffle that they may not buy, without guessing whether it is on sale', async () => {
    // Its hour is the one from before the pauses: the sale can still be open.
    const managed = { raffle_id: 'r1', title: 'Sorteo de una bici', status: 'ACTIVE', ends_at: '2026-12-27T18:00:00Z', published_at: '2026-12-20T18:00:00Z' };
    answer(fetchManagement, { ok: true, data: managed });
    const text = textOf(await page());
    expect(text).toContain('No puedes comprar boletos de tu propio sorteo.');
    expect(text).toContain('Entrar con otra cuenta');
    expect(text).not.toContain('no vende');
  });

  it('does not send who manages the raffle to somebody who could not buy either', async () => {
    const managed = { raffle_id: 'r1', title: 'Sorteo de una bici', status: 'CANCELLED', ends_at: '2027-01-05T23:00:00Z', published_at: '2026-12-20T18:00:00Z' };
    answer(fetchManagement, { ok: true, data: managed });
    answer(fetchPublished, { ok: true, data: { ...RAFFLE, status: 'CANCELLED', sale_open: false } });
    const cancelled = textOf(await page());
    expect(cancelled).toContain('Este sorteo se canceló.');
    expect(cancelled).not.toContain('Entrar con otra cuenta');

    // Nobody knows: nothing is said of the sale, and nobody is sent.
    answer(fetchPublished, refusal);
    const unknown = textOf(await page());
    expect(unknown).toContain('No puedes comprar boletos de tu propio sorteo.');
    expect(unknown).not.toMatch(/Entrar con otra cuenta|se canceló/);

    answer(fetchManagement, { ok: true, data: { ...managed, status: 'DRAFT', published_at: null } });
    const draft = textOf(await page());
    expect(draft).toContain('Este sorteo no vende boletos ahora.');
    expect(draft).not.toContain('Entrar con otra cuenta');
  });

  it('says why nothing is sold, by the hour it is', async () => {
    const closed = { ...RAFFLE, sale_open: false, payment_open: false, market_open: false };
    answer(fetchPublished, { ok: true, data: closed });
    expect(await shown()).toContain('Por ahora no se venden boletos en ningún sorteo de Libox.');
    answer(fetchPublished, { ok: true, data: { ...closed, ends_at: '2026-12-27T18:59:00Z' } });
    expect(await shown()).toContain('Este sorteo no vende boletos ahora.');
  });

  it('does not take for nothing bought what could not be read', async () => {
    answer(fetchOrders, refusal);
    const text = await shown();
    expect(text).toContain('El servicio no responde.');
    expect(text).not.toContain('compras');
  });

  it('goes on without the documents, and says that they could not be read', async () => {
    answer(fetchMissing, refusal);
    expect(await shown()).toContain('[0 compras, "El servicio no responde.",'.replaceAll('"', '&quot;'));
  });
});
