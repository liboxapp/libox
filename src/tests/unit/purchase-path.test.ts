import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { PurchasePath } from '@/components/raffles/purchase-path';
import type { Order, PendingDocument, PublishedRaffle } from '@/lib/raffles/raffle';

vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn() }) }));
vi.mock('@/app/organizadores/actions', () => ({ chooseActor: vi.fn(), registerIdentityResult: vi.fn() }));
vi.mock('@/app/organizadores/sorteos/actions', () => ({ takePurchaseStep: vi.fn() }));

const pen = (amount: string) => ({ amount, currency: 'PEN' });
const RAFFLE: PublishedRaffle = {
  raffle_id: 'r1', raffle_code: 'LBX-202612-AB12C', title: 'Sorteo de una bicicleta', status: 'ACTIVE', ticket_price: pen('1000'),
  ends_at: '2027-01-05T23:00:00Z', prize: { title: 'Bicicleta', description: null }, terms: { content: 'Bases' },
};
const ORDER: Order = {
  order_id: 'o1', quantity: 2, purchase_state: 'RESERVED', cash_amount: pen('2000'), reserved_until: '2026-12-27T20:00:00Z',
  order_trace_id: 't', payment_reference: null, ticket_numbers: [], tickets_in_force: 0,
};
const RULES: PendingDocument = { document_code: 'RAFFLE_RULES', title: 'Reglamento', version_id: 'v1', body_hash: 'h1', reason: 'NO_ACEPTADA' };
const order = (purchase_state: string, known: Partial<Order> = {}) => ({ ...ORDER, purchase_state, ...known });

type Shown = { orders?: Order[]; documents?: PendingDocument[] | string; isOnSale?: boolean; status?: string };

/** What the page says, without its marks. */
function shown({ orders = [], documents = [], isOnSale = true, status = 'ACTIVE' }: Shown) {
  const person = { id: 'elena', name: 'Elena Rojas', role: 'Compradora', verified: true, staff: false };
  const html = renderToStaticMarkup(createElement(PurchasePath, { raffle: { ...RAFFLE, status }, person, orders, documents, isOnSale }));
  return html.replaceAll(/<[^>]+>/g, ' ').replaceAll(/\s+/g, ' ');
}

const RESERVE = 'Reservar boletos';
const PAY = 'Pagar S/';
const AGAIN = 'No pagues otra vez';
const MORE = 'Comprar más boletos';

describe('what the page of a purchase offers', () => {
  it.each<[string, Shown, string[], string[]]>([
    ['nothing bought yet', {}, [RESERVE], [PAY, AGAIN, MORE]],
    ['a document is missing', { documents: [RULES] }, ['Acepto «Reglamento»', 'Aceptar documento'], [RESERVE]],
    ['a document has no version', { documents: [RULES, { ...RULES, document_code: 'X', reason: 'SIN_VERSION_VIGENTE', version_id: null, body_hash: null }] },
      ['versión vigente'], [RESERVE, 'Aceptar documento']],
    ['the documents cannot be read', { documents: 'El servicio no responde.' }, ['El servicio no responde.'], [RESERVE, 'Aceptar documento']],
    ['tickets reserved', { orders: [order('RESERVED')] }, ['Pagar S/ 20.00', 'Reservados hasta las 15:00'], [RESERVE]],
    ['tickets reserved and the documents cannot be read', { orders: [order('RESERVED')], documents: 'No responde.' }, ['Pagar S/ 20.00'], ['No responde.']],
    ['a reservation behind another purchase', { orders: [order('CLOSED'), order('RESERVED', { order_id: 'o0' })] }, ['Pagar S/ 20.00'], [RESERVE]],
    ['a payment that is open', { orders: [order('PAYMENT_OPEN')] }, ['Pagar S/ 20.00', 'El cobro ya se abrió'], [RESERVE, 'Reservados hasta']],
    ['a reservation when the sale is over', { orders: [order('RESERVED')], isOnSale: false, status: 'SOLD_OUT' }, ['Pagar S/ 20.00'], [RESERVE]],
    ['a reservation of a raffle that was cancelled', { orders: [order('RESERVED')], isOnSale: false, status: 'CANCELLED' }, ['no admite pagos'], [PAY]],
    ['a reservation that expired', { orders: [order('RESERVATION_EXPIRED')] }, ['no se cobró nada', RESERVE], [PAY]],
    ['tickets paid', { orders: [order('PAID', { ticket_numbers: [7, 12], tickets_in_force: 1200 })] }, ['Tus números', 'los primeros 2 de 1200', '7', '12', MORE, 'Ver mis boletos'], [RESERVE, PAY, AGAIN]],
    ['tickets paid in a raffle that sells no more', { orders: [order('PAID', { ticket_numbers: [7], tickets_in_force: 1 })], isOnSale: false, status: 'SOLD_OUT' }, ['Tu número'], [MORE, RESERVE]],
    ['money without tickets', { orders: [order('CHARGED_WITHOUT_TICKETS')] }, [AGAIN, 'o1'], [RESERVE, PAY, MORE]],
    ['money without tickets behind a purchase that was paid', { orders: [order('PAID', { order_id: 'o2' }), order('CHARGED_WITHOUT_TICKETS')] }, [AGAIN, 'Ver mis boletos'], [RESERVE, MORE]],
    ['money without tickets and another reservation', { orders: [order('RESERVED', { order_id: 'o2' }), order('CHARGED_WITHOUT_TICKETS')] }, [AGAIN, PAY], [RESERVE]],
    ['nothing bought in a raffle that sells no more', { isOnSale: false, status: 'SOLD_OUT' }, [], [RESERVE, PAY]],
  ])('with %s', (_name, known, says, hides) => {
    const text = shown(known);
    for (const said of says) expect(text).toContain(said);
    for (const hidden of hides) expect(text).not.toContain(hidden);
  });
});
