import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { Catalog } from '@/components/raffles/catalog';
import { PublicRaffle } from '@/components/raffles/public-raffle';
import type { CatalogRaffle, PublishedRaffle } from '@/lib/raffles/raffle';

const pen = (amount: string) => ({ amount, currency: 'PEN' });
const LISTED: CatalogRaffle = {
  raffle_id: 'r1', slug: 'sorteo-de-una-bici', title: 'Sorteo de una bici', status: 'ACTIVE', ticket_price: pen('1000'), ends_at: '2027-01-05T23:00:00Z',
  prize: { title: 'Bicicleta urbana', approved_value: pen('50000') }, total_tickets: 1200, tickets_sold: 5,
};
const RAFFLE: PublishedRaffle = {
  ...LISTED, raffle_code: 'LBX-202612-AB12C', prize: { title: 'Bicicleta urbana', description: 'De aluminio.', approved_value: pen('50000') },
  terms: { content: 'Bases del sorteo.\nSe entrega en Lima.', content_hash: 'a1b2c3' }, tickets_available: 1190, minimum_tickets: 63, minimum_reached: false,
  claim_sla_days: 7, delivery_sla_days: 30, unclaimed_route: 'CANCEL', shipping_paid_by: 'WINNER', sale_open: true,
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
    for (const said of ['Sorteo de una bici', 'Bicicleta urbana', 'S/ 500.00', 'S/ 10.00', '5 de 1,200 boletos vendidos', '5 de enero a las 18:00']) {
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
    for (const said of ['Bicicleta urbana', 'De aluminio.', 'S/ 500.00', 'S/ 10.00', '5 de 1,200 boletos vendidos', '63 boletos', 'Tienes 7 días',
      'Lo paga quien gana', 'Se entrega en Lima.', 'a1b2c3', 'LBX-202612-AB12C', 'Comprar boletos']) {
      expect(textOf(html)).toContain(said);
    }
    expect(html).toContain('href="/organizadores/sorteos/r1/comprar"');
  });

  it.each<[string, Partial<PublishedRaffle>, string]>([
    ['is paused', { status: 'PAUSED', sale_open: false }, 'En pausa'],
    ['was cancelled', { status: 'CANCELLED', sale_open: false }, 'Cancelado'],
    ['has its hour behind, before its status says so', { ends_at: NOW, sale_open: false }, 'Venta terminada'],
    ['is in a market that was suspended', { sale_open: false }, 'Suspendido'],
  ])('offers no purchase when it %s', (_name, known, status) => {
    const text = textOf(page(known));
    expect(text).toContain(status);
    expect(text).toContain('Este sorteo no vende boletos ahora.');
    expect(text).not.toContain('Comprar boletos');
    expect(text).not.toContain('A la venta');
  });
});
