import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  activationProblems,
  approvalProblems,
  draftProblems,
  LIMITS,
  nameProblems,
  priceProblems,
  refusedField,
  summaryOf,
  termsProblems,
  valueProblems,
} from '@/lib/organizers/problems';

const NOW = new Date('2027-01-01T12:00:00-05:00');

const DRAFT = {
  title: 'Sorteo de una bicicleta', slug: '', prize_title: 'Bicicleta', prize_description: '', prize_value: '500',
  regime: 'EXISTENTE', target_net: '1,800.50', ticket_price: '10', ends_at: '2027-01-05T18:00', unclaimed_route: 'CANCEL',
};
const PRICE = { source_name: 'Tienda', source_url: 'https://tienda.example/bici', price: '480', captured_on: '2027-01-01' };

describe('the limits', () => {
  const go = ['server.go', 'raffles.go'].map((name) => readFileSync(path.join(__dirname, '../../../backend/internal/httpapi', name), 'utf8')).join('\n');

  it.each(Object.entries(LIMITS))('%s is the one of the service', (name, limit) => {
    const [, value, shift] = new RegExp(`\\b${name}\\s*=\\s*(\\d+)(?:\\s*<<\\s*(\\d+))?`).exec(go) ?? [];
    expect(Number(value) << Number(shift ?? 0)).toBe(limit);
  });
});

describe('a draft', () => {
  const problems = (fields: Partial<typeof DRAFT>) => draftProblems({ ...DRAFT, ...fields }, NOW);

  it('is right as it is', () => {
    expect(problems({})).toBeNull();
    expect(problems({ slug: 'bicicleta-de-verano-2', prize_value: '1,000.00', title: 'á'.repeat(LIMITS.maxTitleRunes) })).toBeNull();
  });

  it('says what is missing in every field at once, in the order of the form', () => {
    const empty = Object.fromEntries(Object.keys(DRAFT).map((name) => [name, ''])) as typeof DRAFT;
    expect(problems(empty)).toEqual({
      prize_title: 'Escribe el nombre del premio.',
      prize_value: 'Escribe el valor del premio.',
      title: 'Escribe el título del sorteo.',
      ends_at: 'Escribe el día y la hora del fin de la venta.',
      target_net: 'Escribe lo que quieres recibir.',
      ticket_price: 'Escribe el precio del boleto.',
    });
  });

  it.each([
    ['title', 'x'.repeat(LIMITS.maxTitleRunes + 1), 'admite hasta 140'],
    ['title', '\u200b', 'Escribe el título'],
    ['prize_title', 'x'.repeat(LIMITS.maxPrizeTitleRunes + 1), 'admite hasta 160'],
    ['prize_description', 'x'.repeat(LIMITS.maxDescriptionRunes + 1), 'admite hasta 2000'],
    ['prize_value', '1000.01', 'más de S/ 1,000'],
    ['prize_value', '1.000', 'con punto para los céntimos'],
    ['target_net', '0', 'mayor que cero'],
    ['ticket_price', '-5', 'con punto para los céntimos'],
    ['slug', 'Mi Bici', 'minúsculas, números y guiones'],
    ['slug', '-mi-bici', 'minúsculas, números y guiones'],
    ['slug', 'x'.repeat(LIMITS.maxSlugBytes + 1), 'admite hasta 160'],
    ['ends_at', '2027-01-01T11:59', 'que no hayan pasado'],
  ])('only says it of «%s» with «%s»', (name, typed, says) => {
    expect(problems({ [name]: typed })).toEqual({ [name]: expect.stringContaining(says) });
  });

  it('asks for the address when the title gives none', () => {
    expect(problems({ title: '¿¡…!?' })).toEqual({ slug: expect.stringContaining('No pudimos sacarla del título') });
  });
});

describe('the price of a shop', () => {
  const problems = (fields: Partial<typeof PRICE>) => priceProblems({ ...PRICE, ...fields }, NOW);

  it('is right as it is', () => {
    expect(problems({})).toBeNull();
    expect(problems({ source_url: 'http://tienda.example', captured_on: '2026-12-20' })).toBeNull();
  });

  it.each([
    ['source_name', ' ', 'el nombre del comercio'],
    ['source_url', '', 'con https://'],
    ['source_url', 'tienda.example/bici', 'con https://'],
    ['source_url', 'ftp://tienda.example', 'con https://'],
    ['source_url', 'https://', 'con https://'],
    ['source_url', `https://tienda.example/${'x'.repeat(LIMITS.maxURLBytes)}`, 'con https://'],
    ['price', '1.250', 'con punto para los céntimos'],
    ['captured_on', '', 'el día en que viste'],
    ['captured_on', '2027-01-02', 'hoy o un día anterior'],
  ])('only says it of «%s» with «%s»', (name, typed, says) => {
    expect(problems({ [name]: typed })).toEqual({ [name]: expect.stringContaining(says) });
  });
});

describe('the other forms', () => {
  it('are right as they are', () => {
    expect(nameProblems('Sorteos Rosa')).toBeNull();
    // The least of a reason is for the service to say.
    expect(approvalProblems('Corto', '2028-01-01')).toBeNull();
    expect(activationProblems('Corto')).toBeNull();
    expect(valueProblems('480.50', 'Dos comercios')).toBeNull();
    expect(termsProblems('Bases\n')).toBeNull();
  });

  it('say it of each field', () => {
    expect(nameProblems('')).toEqual({ display_name: 'Escribe el nombre comercial.' });
    expect(nameProblems('x'.repeat(LIMITS.maxNameRunes + 1))).toEqual({ display_name: expect.stringContaining('admite hasta 120') });
    expect(Object.keys(approvalProblems(' ', '') ?? {})).toEqual(['reason', 'expires_on']);
    expect(Object.keys(valueProblems('mil', '') ?? {})).toEqual(['approved_value', 'reason']);
    expect(termsProblems(' \n')).toEqual({ content: 'Escribe las bases del sorteo.' });
    expect(termsProblems('ñ'.repeat(LIMITS.maxTermsBytes / 2 + 1))).toEqual({ content: expect.stringContaining('Acorta') });
  });
});

describe('what the service refuses', () => {
  const sent = new FormData();
  sent.set('reason', 'Corto');
  const refused = (code: string) => refusedField({ code, message: 'No.' }, sent);

  it('is said of its field, only if the form has it', () => {
    expect(refused('ERR_RAFFLE_REASON_REQUIRED')).toEqual({ reason: 'No.' });
    expect(refused('ERR_RAFFLE_SLUG_TAKEN')).toBeUndefined();
    expect(refused('ERR_RBAC_FORBIDDEN')).toBeUndefined();
  });
});

it('the form repeats the only problem, and counts them when there are more', () => {
  expect(summaryOf({ title: 'Escribe el título.' })).toBe('Escribe el título.');
  expect(summaryOf({ title: 'a', slug: 'b' })).toBe('No se envió: hay 2 campos por corregir.');
});
