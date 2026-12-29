import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it, vi } from 'vitest';
import TicketsPage from '@/app/organizadores/boletos/page';
import { fetchHoldings } from '@/lib/raffles/api';

vi.mock('@/lib/raffles/api', () => ({ fetchHoldings: vi.fn() }));
vi.mock('@/lib/organizers/local', async (original) => ({
  ...(await original<object>()),
  currentPerson: async () => ({ ok: true, data: { person: { id: 'elena', staff: false }, people: [] } }),
}));

async function shown(status: string) {
  const holding = {
    raffle_id: 'r1', raffle_code: 'LBX-202612-AB12C', title: 'Sorteo de una bici', status, ends_at: '2027-01-05T23:00:00Z', own_tickets: 2, own_tickets_in_force: 2,
    tickets: [{ ticket_id: 't1', ticket_number: 7, status: 'ISSUED' }],
  };
  vi.mocked(fetchHoldings).mockResolvedValue({ ok: true, data: { items: [holding], next_cursor: null } });
  const html = renderToStaticMarkup(await TicketsPage({ params: Promise.resolve({}), searchParams: Promise.resolve({}) }));
  return html.replaceAll(/<[^>]+>/g, ' ').replaceAll(/\s+/g, ' ');
}

it('says when the sale of each raffle closes', async () => {
  expect(await shown('ACTIVE')).toContain('Cierre de la venta: 5 de enero a las 18:00.');
});

it('gives no hour in a pause, when it moves, and still says that there are more tickets', async () => {
  const text = await shown('PAUSED');
  expect(text).not.toContain('Cierre de la venta');
  expect(text).toContain('Aquí se ven 1 de tus 2 boletos.');
});
