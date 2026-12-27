import { randomUUID } from 'node:crypto';
import { expect, test, type Page } from '@playwright/test';
import { queryAsOwner } from './database';

// Tomás signs up here, so that no other scenario depends on this one. See local/fixtures.json.
const TOMAS = { id: 'a1000000-0000-4000-8000-00000000000a', option: 'Tomás Vega · Titular' };
const COMPLIANCE = 'a1000000-0000-4000-8000-000000000003';
const RISK = { id: 'a1000000-0000-4000-8000-000000000004', option: 'Jorge Paredes · Riesgo' };
const ORGANIZER = 'Rifas Tomás';

let organizer: string;

test.describe.configure({ mode: 'serial' });

test.beforeAll(async ({ request }) => {
  const post = async (actor: string, path: string, data: object = {}) => {
    const response = await request.post(`${process.env.LIBOX_E2E_API_URL}/api/v2${path}`, {
      data, headers: { 'X-Libox-Local-Actor': actor, 'X-Trace-Id': randomUUID() },
    });
    expect(response.ok(), `${path}: ${await response.text()}`).toBe(true);
    return response.json();
  };
  await post(TOMAS.id, '/local/identity-verifications', { result: 'PASS' });
  organizer = (await post(TOMAS.id, '/clients', { kind: 'NATURAL', display_name: ORGANIZER, market: 'PE' })).client_id;
  await post(TOMAS.id, `/clients/${organizer}/kyb`);
});

async function openAs(page: Page, person: string) {
  await page.goto('/organizadores');
  await page.getByLabel('Quién actúa').selectOption({ label: person });
  await expect(page.getByTestId('current-actor')).toHaveText(person);
  await page.getByRole('link', { name: ORGANIZER }).click();
  await expect(page.getByRole('heading', { name: ORGANIZER, level: 1 })).toBeVisible();
}

test('an organizer that is not active yet is offered no raffle', async ({ page }) => {
  await openAs(page, TOMAS.option);
  await expect(page.getByRole('link', { name: 'Crear sorteo' })).toHaveCount(0);

  await page.goto(`/organizadores/${organizer}/sorteos/nuevo`);
  await expect(page.getByText('todavía no está activo')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Crear sorteo' })).toHaveCount(0);
});

test('an active organizer creates a raffle and sees its accounts', async ({ page, request }) => {
  for (const [actor, path, data] of [
    [COMPLIANCE, 'kyb/decisions', { outcome: 'APPROVED', reason: 'Expediente completo y revisado', expires_on: `${new Date().getFullYear() + 1}-12-01` }],
    [RISK.id, 'activation', { reason: 'Organizador revisado, se activa' }],
  ] as const) {
    const response = await request.post(`${process.env.LIBOX_E2E_API_URL}/api/v2/clients/${organizer}/${path}`, {
      data, headers: { 'X-Libox-Local-Actor': actor },
    });
    expect(response.ok()).toBe(true);
  }

  await openAs(page, TOMAS.option);
  await page.getByRole('link', { name: 'Crear sorteo' }).click();
  await expect(page.getByText('Hoy solo se aprueban premios de hasta S/ 1,000')).toBeVisible();

  await page.getByLabel('Nombre del premio').fill('Bicicleta urbana');
  await page.getByLabel('Valor del premio').fill('1.000');
  await page.getByLabel('Título del sorteo').fill('Sorteo de la bici de Tomás');
  await page.getByLabel('Lo que quieres recibir').fill('800');
  await page.getByLabel('Precio del boleto').fill('30');
  await page.getByLabel('¿Ya tienes el premio?').selectOption({ label: 'No, lo consigo después' });
  await page.getByLabel('Si nadie reclama el premio').selectOption({ label: 'Se sortea otra vez' });
  await page.getByRole('button', { name: 'Crear sorteo' }).click();

  // An amount that can be read in two ways is asked again, and nothing that was typed is lost.
  await expect(page.getByRole('main').getByRole('alert')).toContainText('el valor del premio');
  await expect(page.getByLabel('Título del sorteo')).toHaveValue('Sorteo de la bici de Tomás');
  await expect(page.getByLabel('¿Ya tienes el premio?')).toHaveValue('PRODUCIBLE');
  await expect(page.getByLabel('Si nadie reclama el premio')).toHaveValue('REDRAW');
  await page.getByLabel('Valor del premio').fill('500');
  await page.getByRole('button', { name: 'Crear sorteo' }).click();

  await expect(page.getByRole('main').getByRole('status')).toBeFocused();
  const code = await page.getByTestId('raffle-code').textContent();
  expect(code).toMatch(/^LBX-\d{6}-[A-Z0-9]{5}$/);
  await expect(page.getByTestId('raffle-accounts')).toHaveText(
    'Recaudación que hace faltaS/ 1,000.00Comisión de LiboxS/ 200.00Con esa recaudación recibesS/ 800.00',
  );
  await expect(page.getByText('Si se vende menos, recibes menos.')).toBeVisible();
  // 34 tickets of S/ 30 are more than the S/ 1,000 it takes: the accounts are not those of selling them all.
  await expect(page.getByTestId('raffle-tickets')).toHaveText('34');
  await expect(page.getByText('todos los boletos')).toHaveCount(0);
  await expect(page.getByText('no podrás volver a verlos')).toBeVisible();

  const kept = queryAsOwner<Record<string, unknown>>(`SELECT r.id, p.id AS prize_id, r.status, r.slug, r.title, r.client_id, p.title AS prize,
      p.declared_value, p.regime, r.unclaimed_route FROM raffles r JOIN prizes p ON p.raffle_id = r.id WHERE r.raffle_code = '${code}'`);
  await page.getByText('Identificadores para los pasos siguientes').click();
  await expect(page.getByText(kept[0].id as string)).toBeVisible();
  await expect(page.getByText(kept[0].prize_id as string)).toBeVisible();
  expect(kept).toEqual([{
    id: kept[0].id, prize_id: kept[0].prize_id, regime: 'PRODUCIBLE', unclaimed_route: 'REDRAW',
    status: 'DRAFT', slug: 'sorteo-de-la-bici-de-tomas', title: 'Sorteo de la bici de Tomás', client_id: organizer,
    prize: 'Bicicleta urbana', declared_value: 50000,
  }]);
});

test('the staff is not offered to create the raffle of an organizer', async ({ page }) => {
  await openAs(page, RISK.option);
  await expect(page.getByTestId('client-status')).toHaveText('Activo');
  await expect(page.getByRole('link', { name: 'Crear sorteo' })).toHaveCount(0);

  await page.goto(`/organizadores/${organizer}/sorteos/nuevo`);
  await expect(page.getByText('El sorteo lo crea el titular')).toBeVisible();
});
