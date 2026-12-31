import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { RafflePath } from '@/components/raffles/raffle-path';
import type { Raffle, Valuation } from '@/lib/raffles/raffle';

vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn() }), usePathname: () => '/organizadores/sorteos/r1' }));
vi.mock('@/app/ingresar/actions', () => ({ endSession: vi.fn() }));
vi.mock('@/app/organizadores/sorteos/actions', () => ({ takeRaffleStep: vi.fn() }));

const pen = (amount: string) => ({ amount, currency: 'PEN' });
const OPEN: Valuation = { valuation_id: 'v1', band: 'V1', outcome: 'PENDING', deviation_bp: null, approved_value: null, references: [] };
const APPROVED: Valuation = { ...OPEN, outcome: 'APPROVED', deviation_bp: 0, approved_value: pen('48000') };
const PRICES = ['Uno', 'Dos'].map((name) => ({
  reference_id: name, source_name: `Comercio ${name}`, source_url: 'https://uno.test/bici', price: pen('50000'), captured_on: '2026-12-27', author_party: 'LIBOX',
}));
const RAFFLE: Raffle = {
  raffle_id: 'r1', raffle_code: 'LBX-202612-AB12C', raffle_trace_id: 't1', client_id: 'c1', title: 'Gran sorteo de verano',
  gross_required: pen('100000'), libox_fee: pen('20000'), client_net: pen('80000'), total_tickets: 100, ticket_price: pen('1000'),
  ends_at: '2027-01-05T23:00:00Z', published_at: null, status: 'PENDING_VALUATION', affidavit_accepted: true, terms: { content: 'Bases' }, minimum: null,
  prize: { prize_id: 'p1', title: 'Bicicleta urbana', description: 'Nueva, en su caja', declared_value: pen('50000') }, valuation_id: null, valuation: null,
};

const PEOPLE = [
  { id: 'julia', name: 'Julia Ccori', role: 'Titular', verified: true, staff: false },
  { id: 'patricia', name: 'Patricia Rivas', role: 'Valoración', verified: false, staff: true },
  { id: 'hugo', name: 'Hugo Salinas', role: 'Legal', verified: false, staff: true },
  { id: 'nadia', name: 'Nadia Flores', role: 'Moderación', verified: false, staff: true },
];

/** What the steps say to somebody, without their marks. */
function shown(who: string, known: Partial<Raffle> = {}) {
  const person = PEOPLE.find(({ id }) => id === who)!;
  const html = renderToStaticMarkup(createElement(RafflePath, { raffle: { ...RAFFLE, ...known }, person }));
  return html.replaceAll(/<[^>]+>/g, ' ').replaceAll(/\s+/g, ' ');
}

// The title of a raffle does not have to say what the prize is.
describe('the prize, for whoever reviews the raffle', () => {
  it.each<[string, string, Partial<Raffle>]>([
    ['looks for prices', 'patricia', {}],
    ['approves the value', 'patricia', { valuation: { ...OPEN, references: PRICES } }],
    ['lets the raffle through', 'patricia', { valuation: APPROVED }],
    ['reviews the terms', 'hugo', { status: 'PENDING_LEGAL' }],
    ['publishes it', 'nadia', { status: 'PENDING_APPROVAL' }],
  ])('is told to whoever %s, with what the organizer declared', (_does, who, known) => {
    expect(shown(who, known)).toContain('Premio Bicicleta urbana Valor declarado S/ 500.00 Descripción Nueva, en su caja');
  });

  it('is not told in the step of somebody else', () => {
    expect(shown('hugo')).not.toContain('Bicicleta urbana');
    expect(shown('julia')).not.toContain('Bicicleta urbana');
  });

  it('has no description when the organizer wrote none', () => {
    const said = shown('patricia', { prize: { ...RAFFLE.prize, description: '' } });
    expect(said).toContain('Valor declarado S/ 500.00');
    expect(said).not.toContain('Descripción');
  });

  it('is told once', () => {
    expect(shown('patricia', { valuation: { ...OPEN, references: PRICES } }).match(/S\/ 500\.00/g)).toHaveLength(1 + PRICES.length);
  });
});
