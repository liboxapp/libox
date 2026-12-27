import { describe, expect, it } from 'vitest';
import { centsOf, defaultSaleEnd, limaInstant, slugFrom, solesOf } from '@/lib/organizers/raffle-draft';

describe('centsOf', () => {
  it.each([
    ['800', '80000'],
    ['800.5', '80050'],
    ['800.05', '80005'],
    ['0.10', '10'],
    ['0', '0'],
    [' 1,250.00 ', '125000'],
    ['1,000,000', '100000000'],
    ['0800', '80000'],
    // More than a double holds: the digits are moved, not multiplied.
    ['90071992547409.93', '9007199254740993'],
  ])('reads %o as %s cents', (text, cents) => {
    expect(centsOf(text)).toBe(cents);
  });

  // «1.000» is a thousand for some and one for others: it is asked again.
  it.each(['', ' ', '1.000', '1,5', '10,00', '1,0000', '-5', '1e3', 'mil', 'S/ 5', '.5', '5.', '٣'])(
    'does not guess what %o means',
    (text) => {
      expect(centsOf(text)).toBeNull();
    },
  );
});

describe('solesOf', () => {
  it('writes an amount of the service in soles', () => {
    expect(solesOf({ amount: '100000', currency: 'PEN' })).toBe('S/ 1,000.00');
  });
});

describe('slugFrom', () => {
  it.each([
    ['Sorteo de una bicicleta', 'sorteo-de-una-bicicleta'],
    ['  ¡Gánate un Ñandú número 1!  ', 'ganate-un-nandu-numero-1'],
    ['«¿?»', ''],
  ])('turns %o into %o', (title, slug) => {
    expect(slugFrom(title)).toBe(slug);
  });

  it('is never longer than the service takes, nor ends in a hyphen', () => {
    const slug = slugFrom(`${'a'.repeat(159)} b`);
    expect(slug).toBe('a'.repeat(159));
  });
});

describe('the end of the sale', () => {
  it('is an hour of Lima, whatever the clock of the server says', () => {
    expect(limaInstant('2027-01-05T18:00')).toBe('2027-01-05T18:00:00-05:00');
  });

  it.each(['', '2027-01-05', '2027-02-30T18:00', '2027-01-05T25:00', 'mañana'])('does not take %o', (text) => {
    expect(limaInstant(text)).toBeNull();
  });

  it('is proposed two weeks from today, at eight in the evening', () => {
    // It is already the 27th in UTC, and still the 26th in Lima.
    expect(defaultSaleEnd(new Date('2026-12-27T03:00:00Z'))).toBe('2027-01-09T20:00');
  });
});
