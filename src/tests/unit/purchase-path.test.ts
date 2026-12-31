import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { takePurchaseStep } from '@/app/organizadores/sorteos/actions';
import { PurchasePath } from '@/components/raffles/purchase-path';
import type { Answer } from '@/components/raffles/step-parts';
import type { Attempt, Order, PendingDocument, PublishedRaffle } from '@/lib/raffles/raffle';
import { keepAttempt } from '@/lib/raffles/tab';

/** What the last step was answered, which React keeps between one reading of the page and the next. */
const state = vi.hoisted(() => ({ answer: null as unknown, attempt: null as unknown, send: null as unknown }));
vi.mock('react', async (original) => {
  const react = await original<typeof import('react')>();
  return {
    ...react,
    useActionState: (action: unknown) => {
      state.send = action;
      return [state.answer, vi.fn(), false];
    },
  };
});

vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn() }) }));
vi.mock('@/app/organizadores/actions', () => ({ chooseActor: vi.fn() }));
/* The identity has its own tests. */
vi.mock('@/components/organizers/sign-up-forms', () => ({ IdentityForm: () => null, useIdentity: () => [null, vi.fn()] }));
vi.mock('@/app/organizadores/sorteos/actions', () => ({ takePurchaseStep: vi.fn() }));
vi.mock('@/lib/raffles/tab', () => ({ keepAttempt: vi.fn(), useAttempt: () => state.attempt }));

const pen = (amount: string) => ({ amount, currency: 'PEN' });
const RAFFLE: PublishedRaffle = {
  raffle_id: 'r1', slug: 'una-bici', raffle_code: 'LBX-202612-AB12C', title: 'Sorteo de una bicicleta', status: 'ACTIVE', ticket_price: pen('1000'),
  ends_at: '2027-01-05T23:00:00Z', organizer: null, prize: { title: 'Bicicleta', description: null, approved_value: null }, terms: { content: 'Bases', content_hash: 'h' },
  total_tickets: 100, tickets_sold: 5, tickets_available: 90, minimum_tickets: 63, minimum_reached: false, claim_sla_days: 7, delivery_sla_days: 30, unclaimed_route: 'CANCEL', shipping_paid_by: 'WINNER', sale_open: true, payment_open: true, market_open: true,
};
const ORDER: Order = {
  order_id: 'o1', quantity: 2, status: 'PENDING_PAYMENT', purchase_state: 'RESERVED', cash_amount: pen('2000'), reserved_until: '2026-12-27T20:00:00Z',
  order_trace_id: 't', payment_reference: null, payment_status: null, ticket_numbers: [], tickets_in_force: 0,
};
const RULES: PendingDocument = { document_code: 'RAFFLE_RULES', title: 'Reglamento', version_id: 'v1', body_hash: 'h1', reason: 'NO_ACEPTADA' };
const order = (purchase_state: string, known: Partial<Order> = {}) => ({ ...ORDER, purchase_state, ...known });

type Shown = { orders?: Order[]; documents?: PendingDocument[] | string; status?: string; raffle?: Partial<PublishedRaffle>; answer?: Partial<Answer>; attempt?: Attempt };
const NOW = '2026-12-27T19:00:00Z';
const EXPIRED = { reserved_until: '2026-12-27T18:00:00Z' };

/** What the page says, without its marks. */
function shown({ orders = [], documents = [], status = 'ACTIVE', raffle, answer, attempt }: Shown) {
  state.attempt = attempt ?? null;
  state.answer = answer ? { turn: 1, ok: false, message: 'Una respuesta.', ...answer } : null;
  const person = { id: 'elena', name: 'Elena Rojas', role: 'Compradora', verified: true, staff: false };
  const html = renderToStaticMarkup(createElement(PurchasePath, { raffle: { ...RAFFLE, status, sale_open: status === 'ACTIVE', payment_open: status !== 'CANCELLED', ...raffle }, person, orders, documents, now: NOW }));
  return html.replaceAll(/<[^>]+>/g, ' ').replaceAll(/\s+/g, ' ');
}

const RESERVE = 'Reservar boletos';
const PAY = 'Pagar S/';
const AGAIN = 'No pagues otra vez';
const MORE = 'Comprar más boletos';
const STUCK = 'El pago entró, pero no se emitieron los boletos.';

describe('what the page of a purchase offers', () => {
  it.each<[string, Shown, string[], string[]]>([
    ['nothing bought yet', {}, [RESERVE, 'La venta cierra el 5 de enero a las 18:00'], [PAY, AGAIN, MORE]],
    ['a document is missing', { documents: [RULES] }, ['Acepto «Reglamento»', 'Aceptar documento'], [RESERVE]],
    ['a document has no version', { documents: [RULES, { ...RULES, document_code: 'X', reason: 'SIN_VERSION_VIGENTE', version_id: null, body_hash: null }] },
      ['versión vigente'], [RESERVE, 'Aceptar documento']],
    ['the documents cannot be read', { documents: 'El servicio no responde.' }, ['El servicio no responde.'], [RESERVE, 'Aceptar documento']],
    ['tickets reserved', { orders: [order('RESERVED')] }, ['Pagar S/ 20.00', 'Reservados hasta las 15:00'], [RESERVE, 'El cobro ya se abrió']],
    ['a reservation that ran out while the page was being read', { orders: [order('RESERVED', EXPIRED)] },
      ['2 boletos sin pagar', 'se acabó el tiempo de la reserva'], [RESERVE, PAY, 'no admite pagos']],
    ['tickets reserved and the documents cannot be read', { orders: [order('RESERVED')], documents: 'No responde.' }, ['Pagar S/ 20.00'], ['No responde.']],
    ['a reservation behind another purchase', { orders: [order('CLOSED'), order('RESERVED', { order_id: 'o0' })] }, ['Pagar S/ 20.00'], [RESERVE]],
    ['a payment that is open', { orders: [order('PAYMENT_OPEN')] }, ['Pagar S/ 20.00', 'El cobro ya se abrió', 'Reservados hasta las 15:00'], [RESERVE]],
    ['a payment that is open and a reservation that ran out', { orders: [order('PAYMENT_OPEN', EXPIRED)] },
      ['sin resolver', 'Se acabó el tiempo de la reserva', 'no puedes reservar otros boletos'], [RESERVE, PAY, 'no se cobró nada']],
    ['a payment that ran out in a raffle that sells no more', { orders: [order('PAYMENT_OPEN', EXPIRED)], status: 'ENDED_TIME' },
      ['sin resolver', 'Se acabó el tiempo de la reserva'], [RESERVE, PAY, 'no puedes reservar otros boletos']],
    ['a reservation when the sale is over', { orders: [order('RESERVED')], status: 'SOLD_OUT' }, ['Pagar S/ 20.00'], [RESERVE]],
    ['a reservation of a raffle that was cancelled', { orders: [order('RESERVED')], status: 'CANCELLED' }, ['no admite pagos'], [PAY]],
    ['a reservation that expired', { orders: [order('RESERVATION_EXPIRED')] }, ['no se cobró nada', RESERVE], [PAY]],
    ['tickets paid', { orders: [order('PAID', { ticket_numbers: [7, 12], tickets_in_force: 1200 })] }, ['Tus números', 'los primeros 2 de 1,200', '7', '12', MORE, 'Ver mis boletos'], [RESERVE, PAY, AGAIN]],
    ['tickets paid in a raffle that sells no more', { orders: [order('PAID', { ticket_numbers: [7], tickets_in_force: 1 })], status: 'SOLD_OUT' }, ['Tu número'], [MORE, RESERVE]],
    ['money without tickets', { orders: [order('CHARGED_WITHOUT_TICKETS')] }, [AGAIN, 'o1'], [RESERVE, PAY, MORE]],
    ['money without tickets behind a purchase that was paid', { orders: [order('PAID', { order_id: 'o2' }), order('CHARGED_WITHOUT_TICKETS')] }, [AGAIN, 'Ver mis boletos'], [RESERVE, MORE]],
    ['money without tickets and another reservation', { orders: [order('RESERVED', { order_id: 'o2' }), order('CHARGED_WITHOUT_TICKETS')] }, [AGAIN, PAY], [RESERVE]],
    ['tickets paid, and the sale over', { orders: [order('PAID', { ticket_numbers: [7], tickets_in_force: 1 })], status: 'ENDED_TIME' }, ['La venta cerró el 5 de enero a las 18:00'], ['La venta cierra']],
    ['nothing bought, and nothing for sale', { status: 'CANCELLED' }, ['No tienes compras en este sorteo.'], [RESERVE, PAY]],
    ['tickets paid while the sale goes on', { orders: [order('PAID', { ticket_numbers: [7], tickets_in_force: 1 })] }, ['La venta cierra el 5 de enero a las 18:00'], ['No tienes compras']],
    ['tickets paid of a raffle that was cancelled', { orders: [order('PAID', { ticket_numbers: [7], tickets_in_force: 1 })], status: 'CANCELLED' }, ['Tu número'], ['La venta c', 'No tienes compras']],
    ['nothing bought, and no ticket left to reserve', { raffle: { tickets_available: 0 }, documents: [RULES] }, [], [RESERVE, 'Aceptar documento']],
    ['tickets paid, and no ticket left to reserve', { orders: [order('PAID', { ticket_numbers: [7], tickets_in_force: 1 })], raffle: { tickets_available: 0 } }, ['Tu número'], [MORE]],
    ['a reservation of the last tickets', { orders: [order('RESERVED')], raffle: { tickets_available: 0 } }, ['Pagar S/ 20.00'], [RESERVE]],
    ['nothing bought while the market is suspended', { raffle: { sale_open: false, payment_open: false, market_open: false } }, [], [RESERVE, PAY]],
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
  const ATTEMPT = { key: 'k', trace: 'another', quantity: '4' };
  const other = (purchase_state: string, known: Partial<Order> = {}) => order(purchase_state, { ...B, order_trace_id: 't2', ...known });
  const NOT_YET = 'Vuelve a intentarlo';
  const NOTHING = 'No tienes compras';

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
    ['a payment that is open while the market is suspended', { orders: [openPayment], raffle: { sale_open: false, payment_open: false, market_open: false } }, ['sin resolver'], [PAY, RESERVE]],
    ['a payment that is open in a pause, while the market is suspended', { orders: [order('PAYMENT_OPEN')], status: 'PAUSED', raffle: { sale_open: false, payment_open: false, market_open: false } }, ['sin resolver'], [PAY, RESERVE]],
    ['a payment that is open after the hour of the sale', { orders: [openPayment], raffle: { ends_at: NOW } }, ['sin resolver'], [PAY, RESERVE]],
    ['a payment that is open in a raffle that was cancelled', { orders: [order('PAYMENT_OPEN')], status: 'CANCELLED' }, ['sin resolver'], [PAY]],
    ['tickets paid behind a reservation that expired', { orders: [order('RESERVATION_EXPIRED', B), paid()] }, ['Tu reserva de 3 boletos venció', 'Tu número', MORE], [RESERVE]],
    ['tickets paid behind a reservation that expired, and no sale', { orders: [order('RESERVATION_EXPIRED', B), paid()], status: 'ENDED_TIME' },
      ['Tu reserva de 3 boletos venció', 'Tu número'], [MORE, RESERVE]],
    ['more tickets were asked for when the sale was over', { orders: [paid()], status: 'ENDED_TIME', answer: { step: 'reserve', message: 'El sorteo no vende.' } },
      ['El sorteo no vende.', 'Tu número'], [RESERVE]],
    ['nobody knew whether it was reserved, and the sale is over', { status: 'ENDED_TIME', attempt: ATTEMPT, answer: { step: 'reserve', fate: 'lost', message: 'Vuelve a enviar' } },
      ['Tu reserva de 4 boletos no consta'], ['Vuelve a enviar', RESERVE, NOTHING]],
    ['nobody knew whether it was reserved, and no ticket is left', { raffle: { tickets_available: 0 }, attempt: ATTEMPT }, ['Enviar la misma compra'], []],
    ['nobody knew whether it was reserved, and they were all sold', { raffle: { tickets_available: 0, tickets_sold: 100 }, attempt: ATTEMPT }, ['Enviar la misma compra'], ['La venta c', 'La venta termina']],
    ['the same as before that, after a reload', { status: 'ENDED_TIME', attempt: ATTEMPT }, ['Tu reserva de 4 boletos no consta'], [RESERVE, NOTHING]],
    ['it was refused because the sale was over', { status: 'ENDED_TIME', answer: { step: 'reserve', message: 'El sorteo no vende.' } }, ['El sorteo no vende.'], [NOTHING]],
    ['a reservation that expired, and no sale', { orders: [order('RESERVATION_EXPIRED')], status: 'ENDED_TIME' }, ['Tu reserva de 2 boletos venció'], [NOTHING]],
    ['nobody knew whether it was reserved, and the documents cannot be read', { documents: 'El servicio no responde.', attempt: ATTEMPT }, ['El servicio no responde.', 'Tu reserva de 4 boletos no consta'], ['Enviar la misma compra']],
    ['nobody knew whether it was reserved, and a document is missing', { documents: [RULES], attempt: ATTEMPT }, ['Aceptar documento', 'Tu reserva de 4 boletos no consta'], []],
    ['what was reserved a moment ago expired', { orders: [order('RESERVATION_EXPIRED')], answer: { step: 'reserve', trace: 't', ok: true, message: 'Reservaste' } }, ['venció', RESERVE], ['Reservaste']],
    ['the oldest of two reservations was the one just paid',
      { orders: [paid({ ...B, ticket_numbers: [21, 22, 23], tickets_in_force: 3 }), paid({ ticket_numbers: [31, 32], tickets_in_force: 2 })], answer: pay({ order: 'o1', ok: true, message: 'Pago recibido.' }) },
      [PAID, '31', 'S/ 20.00'], ['21', 'S/ 30.00']],
    ['another reservation came while one was being paid', { orders: [other('RESERVED'), order('PAYMENT_OPEN')], answer: pay({ order: 'o1', message: NOT_YET }) },
      [NOT_YET, 'Pagar S/ 20.00', 'otra reserva sin pagar'], ['Pagar S/ 30.00']],
    ['what was being paid cannot be any more, and there is another reservation',
      { orders: [other('RESERVED'), order('PAYMENT_OPEN', { status: 'CANCELLED' })], answer: pay({ order: 'o1', message: NOT_YET }) },
      ['cobro de S/ 20.00', 'sin resolver', 'Pagar S/ 30.00'], [NOT_YET]],
    ['the payment came in while the page was being read', { orders: [paid()], answer: pay({ order: 'o1', message: NOT_YET }) }, [PAID, 'Tu número'], [NOT_YET]],
    ['the reservation expired while the page was being read', { orders: [order('RESERVATION_EXPIRED')], answer: pay({ order: 'o1', message: NOT_YET }) },
      ['Tu reserva venció, y no se cobró nada', RESERVE], [NOT_YET]],
    ['money without tickets next to a reservation, which is another purchase', { orders: [other('RESERVED'), stuck] }, [AGAIN, 'Es otra compra', 'Pagar S/ 30.00'], []],
    ['money without tickets next to a reservation that was never found', { orders: [stuck], attempt: ATTEMPT }, [AGAIN, 'Tu reserva de 4 boletos no consta'], ['La venta terminó', RESERVE]],
    ['what was sent again had expired', { orders: [order('RESERVATION_EXPIRED')], answer: { step: 'reserve', trace: 't', message: 'Tu reserva venció, y no se cobró nada.' } },
      ['Tu reserva de 2 boletos venció', RESERVE], ['Tu reserva venció']],
    ['what was sent again had been charged without tickets', { orders: [stuck], answer: { step: 'reserve', trace: 't', message: 'Una respuesta.' } }, [AGAIN], ['Una respuesta.']],
    ['one was paid, and an earlier one was never found', { orders: [paid()], attempt: ATTEMPT, answer: pay({ order: 'o1', ok: true, message: 'Pago recibido.' }) },
      [PAID, 'Tu número'], ['Enviar la misma compra']],
    ['an earlier one that was never found', { orders: [paid()], attempt: ATTEMPT }, ['4 boletos', 'Enviar la misma compra', 'puede que ya esté hecho'], []],
    ['what was being paid had been given back', { orders: [order('CLOSED', { status: 'REFUNDED' })], answer: pay({ order: 'o1', message: 'x' }) }, ['Tu compra se devolvió'], []],
    ['what was sent again had expired, and there is another reservation',
      { orders: [other('RESERVED'), order('RESERVATION_EXPIRED')], answer: { step: 'reserve', trace: 't', message: 'Una respuesta.' } },
      ['Tu reserva de 2 boletos venció', 'Pagar S/ 30.00'], ['Una respuesta.']],
    ['what was sent again had expired, and another one was paid',
      { orders: [paid({ ...B, order_trace_id: 't2' }), order('RESERVATION_EXPIRED')], answer: { step: 'reserve', trace: 't', message: 'Una respuesta.' } }, ['Tu reserva de 2 boletos venció', 'Tu número'], []],
    ['the oldest of two reservations was the one just made',
      { orders: [other('RESERVED'), order('RESERVED')], answer: { step: 'reserve', trace: 't', ok: true, message: 'Reservaste' } }, ['Reservaste', 'Pagar S/ 20.00'], ['Pagar S/ 30.00']],
    ['one that was never found, and another reservation', { orders: [A], attempt: ATTEMPT, answer: { step: 'reserve', trace: 'another', fate: 'lost', message: 'Vuelve a enviar' } },
      ['Tu reserva de 4 boletos no consta', 'Pagar S/ 20.00'], ['Vuelve a enviar']],
    ['a payment that ran out, and an earlier reservation that can be paid', { orders: [other('PAYMENT_OPEN', EXPIRED), A] },
      ['cobro de S/ 30.00', 'Se acabó el tiempo de la reserva', 'Pagar S/ 20.00'], [RESERVE, 'Pagar S/ 30.00']],
    ['two that cannot be paid', { orders: [other('RESERVED'), order('PAYMENT_OPEN')], status: 'CANCELLED' }, ['Tienes 3 boletos sin pagar', 'cobro de S/ 20.00'], [PAY]],
    ['one was paid, and given back since', { orders: [paid(B), order('CLOSED', { status: 'REFUNDED' })], answer: pay({ order: 'o1', ok: true, message: 'Pago recibido.' }) },
      ['Tu compra se devolvió', 'Tu número'], [PAID]],
    ['a dispute that was won, with the money still in', { orders: [order('CLOSED', { status: 'CHARGEBACK', payment_status: 'CHARGEBACK_REVERSED' })] },
      ['Tu compra de 2 boletos se cerró tras una disputa del cobro, y ya no tiene boletos'], ['se revirtió', 'no se cobró']],
    ['a purchase that was given back', { orders: [order('CLOSED', { status: 'REFUNDED' })], status: 'ENDED_TIME' }, ['Tu compra de 2 boletos se devolvió'], [RESERVE, NOTHING]],
    ['a reservation whose money was given back', { orders: [order('RESERVATION_EXPIRED', { payment_status: 'REFUNDED' })] }, ['se devolvió', RESERVE], ['no se cobró']],
  ])('tells apart: %s', (_name, known, says, hides) => {
    const text = shown(known);
    for (const said of says) expect(text).toContain(said);
    for (const hidden of hides) expect(text).not.toContain(hidden);
    expect(text.split('no consta, y por ella').length).toBeLessThanOrEqual(2);
  });

  it('says of each purchase only what is its own, whatever the other one is', () => {
    const states = ['RESERVED', 'PAYMENT_OPEN', 'CHARGED_WITHOUT_TICKETS', 'PAID', 'RESERVATION_EXPIRED', 'CLOSED'];
    const numbers = { PAID: { tickets_in_force: 1 } } as Record<string, Partial<Order>>;
    for (const newer of states) for (const older of states) for (const status of ['ACTIVE', 'ENDED_TIME', 'CANCELLED']) {
      const orders = [other(newer, { ...numbers[newer], ticket_numbers: newer === 'PAID' ? [777] : [] }), order(older, { ...numbers[older], ticket_numbers: older === 'PAID' ? [888] : [] })];
      for (const answered of [null, ...orders]) for (const ok of [true, false]) for (const step of ['pay', 'reserve']) {
        const answer = answered ? { step, order: answered.order_id, trace: answered.order_trace_id, ok, message: NOT_YET } : undefined;
        const text = shown({ orders, status, answer });
        const name = JSON.stringify([newer, older, status, answer]);
        const button = [...text.matchAll(/Pagar (S\/ \d+\.\d+)/g)].map(([, amount]) => amount);
        expect(button.length, name).toBeLessThanOrEqual(1);
        expect(text.trim(), name).not.toBe('');
        expect(text.split(AGAIN).length - 1, name).toBe(orders.filter(({ purchase_state }) => purchase_state === 'CHARGED_WITHOUT_TICKETS').length);
        if (step === 'pay' && answered) {
          expect(text.includes(PAID), name).toBe(answered.purchase_state === 'PAID');
          // The tickets of another purchase are never shown as the ones just paid.
          const [mine, theirs] = answered === orders[0] ? ['777', '888'] : ['888', '777'];
          if (answered.purchase_state === 'PAID') {
            expect(text.includes(mine) || text.includes('Ver mis boletos'), name).toBe(true);
            expect(text, name).not.toContain(theirs);
          }
          if (text.includes(NOT_YET)) expect(button, name).toEqual([answered === orders[0] ? 'S/ 30.00' : 'S/ 20.00']);
        }
        if (step === 'reserve' && answered && status === 'ACTIVE' && ['RESERVED', 'PAYMENT_OPEN'].includes(answered.purchase_state)) {
          expect(button, name).toEqual([answered === orders[0] ? 'S/ 30.00' : 'S/ 20.00']);
        }
      }
    }
  });

  it('says what a person has to know before reserving', () => {
    const text = shown({});
    for (const said of ['100 en total, 5 vendidos. Quedan 90 por reservar', '63 boletos. Con menos, el sorteo se cancela', '7 días para reclamar', '30 días', 'El sorteo se cancela', 'Lo paga quien gana', 'no se informa cuánto cuesta']) expect(text).toContain(said);
    expect(shown({ raffle: { unclaimed_route: 'REDRAW', shipping_paid_by: 'CLIENT' } })).toMatch(/Se sortea otra vez.*Lo paga el organizador/);
    expect(shown({ raffle: { tickets_available: 1, minimum_reached: true } })).toMatch(/Queda 1 por reservar.*Ya se alcanzó/);
  });
});

describe('what the page sends', () => {
  type Sending = { step: string; formData: FormData; order?: string };
  const take = vi.mocked(takePurchaseStep);
  const send = (known: Shown, sending: Partial<Sending>) => {
    shown(known);
    const formData = new FormData();
    formData.set('quantity', ' 3 ');
    return (state.send as (previous: null, sending: Sending) => Promise<Answer>)(null, { step: 'reserve', formData, ...sending });
  };
  const kept = () => vi.mocked(keepAttempt).mock.calls.map(([, , attempt]) => attempt);
  const EARLIER = { key: 'k', trace: 'x', quantity: '4' };

  afterEach(() => {
    vi.resetAllMocks();
    vi.unstubAllGlobals();
  });

  it('pays the order of its form, and the answer says which', async () => {
    take.mockResolvedValue({ ok: true, message: 'Hecho.' });
    expect(await send({ orders: [order('RESERVED'), order('RESERVED', { order_id: 'o2' })] }, { step: 'pay', order: 'o2' })).toMatchObject({ order: 'o2', ok: true });
    expect(take).toHaveBeenCalledWith('pay', { raffle_id: 'r1', order_id: 'o2' }, expect.any(FormData));
  });

  it('keeps the attempt before sending it, and lets it go with an answer', async () => {
    take.mockImplementation(async (_step, { attempt }) => {
      expect(kept()).toEqual([attempt]);
      return { ok: true, message: 'Hecho.' };
    });
    const { trace } = await send({}, {});
    expect(kept()).toEqual([{ key: expect.any(String), trace, quantity: '3' }, null]);
  });

  it('sends again what nobody knew about', async () => {
    take.mockResolvedValue({ ok: false, message: 'x', fate: 'lost' });
    await send({ attempt: EARLIER }, {});
    expect(take).toHaveBeenCalledWith('reserve', { raffle_id: 'r1', attempt: EARLIER }, expect.any(FormData));
    expect(kept()).toEqual([EARLIER, EARLIER]);
  });

  it('keeps no attempt of what is no quantity', async () => {
    take.mockResolvedValue({ ok: false, message: 'x', fate: 'unsent' });
    const formData = new FormData();
    formData.set('quantity', 'dos');
    await send({}, { formData });
    expect(kept()).toEqual([]);
  });

  it('does not say that it was done when the connection is lost', async () => {
    vi.stubGlobal('window', { location: { href: 'http://localhost:3000/' } });
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('offline')));
    take.mockRejectedValue(new Error('offline'));
    expect(await send({}, {})).toMatchObject({ ok: false, fate: 'lost' });
    expect(kept()).toHaveLength(2);
    expect(kept()[1]).toEqual(kept()[0]);
  });
});
