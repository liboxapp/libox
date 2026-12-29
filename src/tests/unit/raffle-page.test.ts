import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import RafflePage from '@/app/organizadores/sorteos/[raffleId]/page';
import { fetchPublished, fetchRaffle } from '@/lib/raffles/api';

vi.mock('@/lib/raffles/api', () => ({ fetchMissing: vi.fn(), fetchPublished: vi.fn(), fetchRaffle: vi.fn(), mayReview: vi.fn() }));
const PEOPLE = {
  tomas: { id: 'tomas', name: 'Tomás Paz', role: 'Titular', verified: true, staff: false },
  nadia: { id: 'nadia', name: 'Nadia Flores', role: 'Moderación', verified: true, staff: true },
};
let acting: keyof typeof PEOPLE = 'tomas';
vi.mock('@/lib/organizers/local', async (original) => ({
  ...(await original<object>()),
  currentPerson: async () => ({ ok: true, data: { person: PEOPLE[acting], people: Object.values(PEOPLE) } }),
}));
/* The steps have their own tests. */
vi.mock('@/components/raffles/raffle-path', () => ({ RafflePath: () => '[los pasos]' }));

const pen = (amount: string) => ({ amount, currency: 'PEN' });
const MANAGED = {
  raffle_id: 'r1', raffle_code: 'LBX-202612-AB12C', client_id: 'c1', title: 'Sorteo de una bici', status: 'ACTIVE', total_tickets: 1200,
  gross_required: pen('100000'), libox_fee: pen('20000'), client_net: pen('80000'), ends_at: '2027-01-05T23:00:00Z', published_at: '2026-12-27T18:00:00Z',
  affidavit_accepted: true, valuation: null,
};
/* The hour is later than the one of the management: there was a pause. */
const PUBLISHED = {
  raffle_id: 'r1', slug: 'una-bici', title: 'Sorteo de una bici', status: 'ACTIVE', ends_at: '2027-01-06T15:30:00Z', total_tickets: 1200, tickets_sold: 5,
  tickets_available: 1190, minimum_tickets: 63, minimum_reached: false, sale_open: true, payment_open: true, market_open: true,
};
const answer = (mock: unknown, value: unknown) => vi.mocked(mock as typeof fetchPublished).mockResolvedValue(value as never);

const render = async () => renderToStaticMarkup(await RafflePage({ params: Promise.resolve({ raffleId: 'r1' }), searchParams: Promise.resolve({}) }));
const shown = (known: object = {}) => {
  answer(fetchPublished, { ok: true, data: { ...PUBLISHED, ...known } });
  return render();
};
const textOf = (html: string) => html.replaceAll(/<[^>]+>/g, ' ').replaceAll(/\s+/g, ' ');

beforeEach(() => {
  acting = 'tomas';
  vi.useFakeTimers({ now: new Date('2026-12-27T19:00:00Z') });
  answer(fetchRaffle, { ok: true, data: MANAGED });
});

afterEach(() => {
  vi.useRealTimers();
  vi.resetAllMocks();
});

describe('the page to manage a raffle', () => {
  it.each(['tomas', 'nadia'] as const)('tells %s how the sale goes, with the hour that counts the pauses, and leads to the public page', async (who) => {
    acting = who;
    const html = await shown();
    const text = textOf(html);
    expect(text).toContain('5 de 1,200 boletos vendidos');
    expect(text).toContain('La venta cierra el 6 de enero a las 10:30.');
    expect(text).not.toMatch(/5 de enero|no vende|no se venden|mínimo/);
    expect(html).toContain('href="/sorteos/una-bici"');
    expect(fetchPublished).toHaveBeenCalledWith('r1');
  });

  it('does not offer to buy to those who may not', async () => {
    expect(await shown()).not.toMatch(/Comprar boletos|\/comprar/);
  });

  it('says when the minimum was reached, unless the raffle was cancelled', async () => {
    expect(textOf(await shown({ minimum_reached: true }))).toContain('Ya se alcanzó el mínimo.');
    const cancelled = textOf(await shown({ status: 'CANCELLED', minimum_reached: true, sale_open: false }));
    expect(cancelled).toContain('Este sorteo se canceló.');
    expect(cancelled).not.toMatch(/mínimo|La venta c/);
  });

  it('says why nothing is sold', async () => {
    expect(textOf(await shown({ sale_open: false, market_open: false }))).toContain('Por ahora no se venden boletos en ningún sorteo de Libox.');
    const over = textOf(await shown({ sale_open: false, ends_at: '2026-12-27T18:00:00Z' }));
    expect(over).toContain('La venta cerró el 27 de diciembre a las 13:00.');
    // The hour comes before the status changes.
    expect(over).toContain('Venta terminada');
    expect(over).not.toContain('A la venta');
  });

  it('says nothing of the sale before the raffle is published', async () => {
    answer(fetchRaffle, { ok: true, data: { ...MANAGED, status: 'PENDING_LEGAL', published_at: null } });
    expect(textOf(await shown())).not.toMatch(/Venta|vendidos|página pública/);
    expect(fetchPublished).not.toHaveBeenCalled();
  });

  it('goes on without the sale when it cannot be read, and says so', async () => {
    answer(fetchPublished, { ok: false, status: 503, message: 'El servicio no responde.' });
    const text = textOf(await render());
    expect(text).toContain('A la venta');
    expect(text).toContain('El servicio no responde.');
    expect(text).toContain('[los pasos]');
    expect(text).toContain('LBX-202612-AB12C');
    expect(text).not.toMatch(/vendidos|página pública/);
  });
});
