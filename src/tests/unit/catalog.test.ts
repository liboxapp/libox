import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { Catalog } from '@/components/raffles/catalog';
import { PublicRaffle } from '@/components/raffles/public-raffle';
import type { CatalogRaffle, PublishedRaffle } from '@/lib/raffles/raffle';

const pen = (amount: string) => ({ amount, currency: 'PEN' });
const LISTED: CatalogRaffle = {
  raffle_id: 'r1', slug: 'sorteo-de-una-bici', title: 'Sorteo de una bici', status: 'ACTIVE', ticket_price: pen('1000'), ends_at: '2027-01-05T23:00:00Z',
  prize: { title: 'Bicicleta urbana', approved_value: pen('50000') }, total_tickets: 1200, tickets_sold: 5, organizer: { display_name: 'Sorteos Rosa' },
};
const RAFFLE: PublishedRaffle = {
  ...LISTED, raffle_code: 'LBX-202612-AB12C', prize: { title: 'Bicicleta urbana', description: 'De aluminio.', approved_value: pen('50000') },
  terms: { content: 'Bases del sorteo.\nSe entrega en Lima.', content_hash: 'a1b2c3' }, tickets_available: 1190, minimum_tickets: 63, minimum_reached: false,
  claim_sla_days: 7, delivery_sla_days: 30, unclaimed_route: 'CANCEL', shipping_paid_by: 'WINNER', sale_open: true, payment_open: true, market_open: true,
};
const NOW = '2026-12-27T19:00:00Z';

const textOf = (html: string) => html.replaceAll(/<[^>]+>/g, ' ').replaceAll(/\s+/g, ' ');
const catalog = (known: Partial<Parameters<typeof Catalog>[0]>) =>
  renderToStaticMarkup(createElement(Catalog, { raffles: [LISTED], next: null, isFirst: true, ...known }));
const page = (known: Partial<PublishedRaffle> = {}) =>
  renderToStaticMarkup(createElement(PublicRaffle, { raffle: { ...RAFFLE, ...known }, now: new Date(NOW) }));

describe('the catalog', () => {
  it('says of a raffle what it takes to choose it, and leads to its page', () => {
    const html = catalog({});
    for (const said of ['Sorteo de una bici', 'Lo organiza Sorteos Rosa', 'Bicicleta urbana', 'S/ 500.00', 'S/ 10.00', '5 de 1,200 boletos vendidos', '5 de enero a las 18:00']) {
      expect(textOf(html)).toContain(said);
    }
    expect(html).toContain('href="/sorteos/sorteo-de-una-bici"');
  });

  it('says in which order they come', () => {
    expect(textOf(catalog({}))).toContain('Primero los que cierran antes');
  });

  it('goes on with the next page, and back to the first one', () => {
    expect(catalog({ next: 'r 1' })).toContain('href="/?desde=r%201#sorteos"');
    expect(textOf(catalog({}))).not.toMatch(/Ver más|Ver desde el principio/);
    expect(textOf(catalog({ isFirst: false }))).toContain('Ver desde el principio');
    expect(textOf(catalog({ isFirst: false, next: 'r2' }))).toContain('Ver más sorteos');
  });

  it('says that there is nothing for sale, or that there is nothing else', () => {
    expect(textOf(catalog({ raffles: [] }))).toContain('Ahora no hay sorteos a la venta');
    expect(textOf(catalog({ raffles: [], isFirst: false }))).toContain('No hay más sorteos');
  });

  it('does not make up a value or a prize that were not told', () => {
    expect(textOf(catalog({ raffles: [{ ...LISTED, prize: { title: 'Bicicleta urbana', approved_value: null } }] }))).not.toContain('Valor aprobado');
    expect(textOf(catalog({ raffles: [{ ...LISTED, prize: null }] }))).toContain('Sorteo de una bici');
  });
});

describe('the public page of a raffle', () => {
  it('says the price, the tickets, the minimum and the terms before offering to buy', () => {
    const html = page();
    for (const said of ['Lo organiza Sorteos Rosa', 'Bicicleta urbana', 'De aluminio.', 'S/ 500.00', 'S/ 10.00', '5 de 1,200 boletos vendidos', '63 boletos', 'Tienes 7 días',
      'Lo paga quien gana', 'Se entrega en Lima.', 'a1b2c3', 'LBX-202612-AB12C', 'Comprar boletos']) {
      expect(textOf(html)).toContain(said);
    }
    expect(html).toContain('href="/organizadores/sorteos/r1/comprar"');
  });

  it.each<[string, Partial<PublishedRaffle>, string]>([
    ['is paused', { status: 'PAUSED', sale_open: false }, 'En pausa'],
    ['was cancelled', { status: 'CANCELLED', sale_open: false }, 'Cancelado'],
    ['has its hour behind, before its status says so', { ends_at: NOW, sale_open: false }, 'Venta terminada'],
  ])('offers no purchase when it %s', (_name, known, status) => {
    const text = textOf(page(known));
    expect(text).toContain(status);
    expect(text).toContain(known.status === 'CANCELLED' ? 'Este sorteo se canceló.' : 'Este sorteo no vende boletos ahora.');
    expect(text).not.toMatch(/Comprar boletos|A la venta|por reservar/);
    // Whoever reserved before may still have it to pay.
    expect(page(known)).toContain('href="/organizadores/sorteos/r1/comprar"');
  });

  it('says that nothing is sold anywhere when the market is closed, and not as if it were of this raffle', () => {
    const closed = { sale_open: false, payment_open: false, market_open: false };
    const text = textOf(page(closed));
    expect(text).toContain('Sin venta ahora');
    expect(text).toContain('Por ahora no se venden boletos en ningún sorteo de Libox.');
    expect(text).not.toMatch(/Suspendido|Comprar boletos|A la venta|La venta cerró|no vende boletos/);
    // It would not sell either way.
    expect(textOf(page({ ...closed, status: 'CANCELLED' }))).toContain('Este sorteo se canceló.');
    expect(textOf(page({ ...closed, ends_at: NOW }))).toMatch(/Venta terminada.*no vende boletos ahora/);
    // The raffle was suspended too, or only the raffle was, and its market is back.
    expect(textOf(page({ ...closed, status: 'SUSPENDED_MARKET' }))).toMatch(/Suspendido.*en ningún sorteo de Libox/);
    expect(textOf(page({ status: 'SUSPENDED_MARKET', sale_open: false }))).toMatch(/Suspendido.*Este sorteo no vende boletos ahora/);
  });

  it('offers no purchase when every ticket is reserved', () => {
    const text = textOf(page({ tickets_available: 0 }));
    expect(text).toContain('Ahora no queda ningún boleto por reservar.');
    expect(text).toContain('A la venta');
    expect(text).not.toContain('Comprar boletos');
  });

  it.each<[string, Partial<PublishedRaffle>]>([
    ['sold them all', {}],
    ['sold them all before its market closed', { sale_open: false, payment_open: false, market_open: false }],
    ['is sold out by its status', { status: 'SOLD_OUT', sale_open: false }],
  ])('does not expect more tickets of a raffle that %s', (_name, known) => {
    const text = textOf(page({ tickets_available: 0, tickets_sold: 1200, ...known }));
    expect(text).toContain('Agotado');
    expect(text).toContain('Se vendieron todos los boletos.');
    expect(text).not.toMatch(/A la venta|volver a quedar|La venta c|Comprar boletos|no vende|no se venden/);
  });

  it('does not make up who organizes it when that is not known, and neither does the catalog', () => {
    expect(textOf(page({ organizer: null }))).not.toContain('Lo organiza');
    expect(textOf(catalog({ raffles: [{ ...LISTED, organizer: null }] }))).not.toContain('Lo organiza');
  });

  it('says when the sale closes only when that is known', () => {
    const hour = '5 de enero a las 18:00';
    expect(textOf(page())).toContain(`La venta cierra ${hour}`);
    expect(textOf(page({ status: 'ENDED_TIME', sale_open: false }))).toContain(`La venta cerró ${hour}`);
    expect(textOf(page({ ends_at: '2026-12-27T18:30:00Z', sale_open: false }))).toContain('La venta cerró 27 de diciembre a las 13:30');
    for (const status of ['PAUSED', 'CANCELLED', 'SOLD_OUT', 'SUSPENDED_MARKET']) {
      expect(textOf(page({ status, sale_open: false }))).not.toContain(hour);
    }
  });

  it('does not say of a cancelled raffle what will happen in it', () => {
    const text = textOf(page({ status: 'CANCELLED', sale_open: false }));
    expect(text).toContain('63 boletos.');
    expect(text).not.toMatch(/Si ganas|Si nadie lo reclama|Con menos|alcanzó/);
  });

  it('writes every number of things in the same way', () => {
    const text = textOf(page({ minimum_tickets: 1063, tickets_available: 1190 }));
    for (const said of ['1,200 en total', 'Quedan 1,190', '1,063 boletos']) expect(text).toContain(said);
  });
});
