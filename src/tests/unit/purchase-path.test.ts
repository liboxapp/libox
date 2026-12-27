import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { PurchasePath } from '@/components/raffles/purchase-path';
import type { Answer } from '@/components/raffles/step-parts';
import type { Order, PendingDocument, PublishedRaffle } from '@/lib/raffles/raffle';

/** What the last step was answered, which React keeps between one reading of the page and the next. */
const state = vi.hoisted(() => ({ answer: null as unknown }));
vi.mock('react', async (original) => {
  const react = await original<typeof import('react')>();
  return {
    ...react,
    useActionState: (action: unknown) => [vi.isMockFunction(action) ? null : state.answer, vi.fn(), false],
  };
});

vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn() }) }));
vi.mock('@/app/organizadores/actions', () => ({ chooseActor: vi.fn(), registerIdentityResult: vi.fn() }));
vi.mock('@/app/organizadores/sorteos/actions', () => ({ takePurchaseStep: vi.fn() }));

const pen = (amount: string) => ({ amount, currency: 'PEN' });
const RAFFLE: PublishedRaffle = {
  raffle_id: 'r1', raffle_code: 'LBX-202612-AB12C', title: 'Sorteo de una bicicleta', status: 'ACTIVE', ticket_price: pen('1000'),
  ends_at: '2027-01-05T23:00:00Z', prize: { title: 'Bicicleta', description: null }, terms: { content: 'Bases' },
  total_tickets: 100, tickets_sold: 5, tickets_available: 90, claim_sla_days: 7, delivery_sla_days: 30, unclaimed_route: 'CANCEL', shipping_paid_by: 'WINNER',
};
const ORDER: Order = {
  order_id: 'o1', quantity: 2, status: 'PENDING_PAYMENT', purchase_state: 'RESERVED', cash_amount: pen('2000'), reserved_until: '2026-12-27T20:00:00Z',
  order_trace_id: 't', payment_reference: null, payment_status: null, ticket_numbers: [], tickets_in_force: 0,
};
const RULES: PendingDocument = { document_code: 'RAFFLE_RULES', title: 'Reglamento', version_id: 'v1', body_hash: 'h1', reason: 'NO_ACEPTADA' };
const order = (purchase_state: string, known: Partial<Order> = {}) => ({ ...ORDER, purchase_state, ...known });

type Shown = { orders?: Order[]; documents?: PendingDocument[] | string; status?: string; raffle?: Partial<PublishedRaffle>; answer?: Partial<Answer> };
const NOW = '2026-12-27T19:00:00Z';
const EXPIRED = { reserved_until: '2026-12-27T18:00:00Z' };

/** What the page says, without its marks. */
function shown({ orders = [], documents = [], status = 'ACTIVE', raffle, answer }: Shown) {
  state.answer = answer ? { turn: 1, ok: false, message: 'Una respuesta.', ...answer } : null;
  const person = { id: 'elena', name: 'Elena Rojas', role: 'Compradora', verified: true, staff: false };
  const html = renderToStaticMarkup(createElement(PurchasePath, { raffle: { ...RAFFLE, status, ...raffle }, person, orders, documents, now: NOW }));
  return html.replaceAll(/<[^>]+>/g, ' ').replaceAll(/\s+/g, ' ');
}

const RESERVE = 'Reservar boletos';
const PAY = 'Pagar S/';
const AGAIN = 'No pagues otra vez';
const MORE = 'Comprar más boletos';
const STUCK = 'El pago entró, pero no se emitieron los boletos.';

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
    ['a reservation when the sale is over', { orders: [order('RESERVED')], status: 'SOLD_OUT' }, ['Pagar S/ 20.00'], [RESERVE]],
    ['a reservation of a raffle that was cancelled', { orders: [order('RESERVED')], status: 'CANCELLED' }, ['no admite pagos'], [PAY]],
    ['a reservation that expired', { orders: [order('RESERVATION_EXPIRED')] }, ['no se cobró nada', RESERVE], [PAY]],
    ['tickets paid', { orders: [order('PAID', { ticket_numbers: [7, 12], tickets_in_force: 1200 })] }, ['Tus números', 'los primeros 2 de 1200', '7', '12', MORE, 'Ver mis boletos'], [RESERVE, PAY, AGAIN]],
    ['tickets paid in a raffle that sells no more', { orders: [order('PAID', { ticket_numbers: [7], tickets_in_force: 1 })], status: 'SOLD_OUT' }, ['Tu número'], [MORE, RESERVE]],
    ['money without tickets', { orders: [order('CHARGED_WITHOUT_TICKETS')] }, [AGAIN, 'o1'], [RESERVE, PAY, MORE]],
    ['money without tickets behind a purchase that was paid', { orders: [order('PAID', { order_id: 'o2' }), order('CHARGED_WITHOUT_TICKETS')] }, [AGAIN, 'Ver mis boletos'], [RESERVE, MORE]],
    ['money without tickets and another reservation', { orders: [order('RESERVED', { order_id: 'o2' }), order('CHARGED_WITHOUT_TICKETS')] }, [AGAIN, PAY], [RESERVE]],
    ['nothing bought in a raffle that sells no more', { status: 'SOLD_OUT' }, [], [RESERVE, PAY]],
  ])('with %s', (_name, known, says, hides) => {
    const text = shown(known);
    for (const said of says) expect(text).toContain(said);
    for (const hidden of hides) expect(text).not.toContain(hidden);
  });

  const A = order('RESERVED');
  const B = { order_id: 'o2', cash_amount: pen('3000'), quantity: 3 };
  const paid = (known: Partial<Order> = {}) => order('PAID', { ticket_numbers: [7], tickets_in_force: 1, ...known });
  const stuck = order('CHARGED_WITHOUT_TICKETS');
  const openPayment = order('PAYMENT_OPEN', EXPIRED);
  const pay = (known: Partial<Answer>) => ({ step: 'pay', ...known });
  const PAID = 'Pago recibido';

  it.each<[string, Shown, string[], string[]]>([
    ['the other reservation expired while it was being paid',
      { orders: [paid(B), order('RESERVATION_EXPIRED')], answer: pay({ order: 'o1', message: 'Tu reserva venció, y no se cobró nada.' }) },
      ['Tu reserva venció, y no se cobró nada.', 'Tu número'], [PAID]],
    ['one was paid, and another has money without tickets', { orders: [paid(B), stuck], answer: pay({ order: 'o2', ok: true, message: 'Pago recibido.' }) },
      [PAID, AGAIN, 'Tu número'], [MORE]],
    ['the code of the one that was charged without tickets',
      { orders: [order('CHARGED_WITHOUT_TICKETS', B), stuck], answer: pay({ order: 'o2', code: 'ERR_MARKET_SUSPENDED', message: STUCK }) },
      ['Código: ERR_MARKET_SUSPENDED'], []],
    ['one was paid, and there is another reservation', { orders: [paid(B), A], answer: pay({ order: 'o2', ok: true, message: 'Pago recibido.' }) },
      [PAID, 'Es otra compra', 'Pagar S/ 20.00'], []],
    ['there are two reservations', { orders: [order('RESERVED', B), A] }, ['Pagar S/ 30.00', 'otra reserva sin pagar'], ['Pagar S/ 20.00']],
    ['nobody knew whether it was paid, and the reservation had expired',
      { orders: [order('RESERVATION_EXPIRED')], answer: pay({ order: 'o1', fate: 'lost', message: 'Vuelve a enviarlo' }) }, ['no se cobró nada', RESERVE], ['Vuelve a enviarlo']],
    ['nobody knew whether it was paid, and it was', { orders: [paid()], answer: pay({ order: 'o1', fate: 'lost', message: 'Vuelve a enviarlo' }) },
      [PAID, 'Tu número'], ['Vuelve a enviarlo']],
    ['nobody knows whether it was paid', { orders: [order('PAYMENT_OPEN')], answer: pay({ order: 'o1', fate: 'lost', message: 'Vuelve a enviarlo' }) },
      ['Vuelve a enviarlo', PAY], []],
    ['a payment that is open and would come too late', { orders: [openPayment], status: 'ENDED_TIME' }, ['cobro', 'sin resolver'], [PAY, RESERVE]],
    ['a payment that is open after the hour of the sale', { orders: [openPayment], raffle: { ends_at: NOW } }, ['sin resolver'], [PAY, RESERVE]],
    ['a payment that is open in a raffle that was cancelled', { orders: [order('PAYMENT_OPEN')], status: 'CANCELLED' }, ['sin resolver'], [PAY]],
    ['tickets paid behind a reservation that expired', { orders: [order('RESERVATION_EXPIRED', B), paid()] }, ['Tu reserva de 3 boletos venció', 'Tu número', MORE], [RESERVE]],
    ['tickets paid behind a reservation that expired, and no sale', { orders: [order('RESERVATION_EXPIRED', B), paid()], status: 'ENDED_TIME' },
      ['Tu reserva de 3 boletos venció', 'Tu número'], [MORE, RESERVE]],
    ['more tickets were asked for when the sale was over', { orders: [paid()], status: 'ENDED_TIME', answer: { step: 'reserve', message: 'El sorteo no vende.' } },
      ['El sorteo no vende.', 'Tu número'], [RESERVE]],
    ['nobody knew whether it was reserved, and the sale is over', { status: 'ENDED_TIME', answer: { step: 'reserve', fate: 'lost', message: 'Vuelve a enviar' } },
      ['tu reserva no consta'], ['Vuelve a enviar', RESERVE]],
    ['what was reserved a moment ago expired', { orders: [order('RESERVATION_EXPIRED')], answer: { step: 'reserve', ok: true, message: 'Reservaste' } }, ['venció', RESERVE], ['Reservaste']],
    ['a purchase that was given back', { orders: [order('CLOSED', { status: 'REFUNDED' })], status: 'ENDED_TIME' }, ['Tu compra de 2 boletos se devolvió'], [RESERVE]],
    ['a reservation whose money was given back', { orders: [order('RESERVATION_EXPIRED', { payment_status: 'REFUNDED' })] }, ['se devolvió', RESERVE], ['no se cobró']],
  ])('tells apart: %s', (_name, known, says, hides) => {
    const text = shown(known);
    for (const said of says) expect(text).toContain(said);
    for (const hidden of hides) expect(text).not.toContain(hidden);
  });

  it('says what a person has to know before reserving', () => {
    const text = shown({});
    for (const said of ['100 en total, 5 vendidos', '7 días para reclamar', '30 días', 'El sorteo se cancela', 'Lo paga quien gana', 'no se informa cuánto cuesta']) expect(text).toContain(said);
    expect(shown({ raffle: { unclaimed_route: 'REDRAW', shipping_paid_by: 'CLIENT' } })).toMatch(/Se sortea otra vez.*Lo paga el organizador/);
  });
});
