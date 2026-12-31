import { expect, test, type Page } from '@playwright/test';
import { queryAsOwner, trailOf } from './database';
import { expectToBeToldAgain } from './notices';
import { actAs, CARMEN, LUIS } from './people';

// The files run by name, on one database. This one goes last: the others need Luis without an organizer.
const SIGNED_UP = 'Sorteos Luis';

const kybStatus = (page: Page) => page.getByTestId('kyb-status');

/** What the page sends does not get there, or is done without its answer. The rest goes through. */
const cut = (page: Page, isDone: boolean) =>
  page.route('**/organizadores/**', async (route) => {
    if (route.request().method() !== 'POST') return route.fallback();
    if (isDone) await route.fetch();
    await route.abort();
  });

test('a sign-up whose answers get lost keeps what was typed, and does nothing twice', async ({ page }) => {
  const alert = page.getByRole('main').getByRole('alert');
  await actAs(page, LUIS);
  await page.getByRole('link', { name: 'Dar de alta un organizador' }).click();

  await page.getByLabel('Resultado de la verificación').selectOption({ label: 'Pasa' });
  await cut(page, false);
  await page.getByRole('button', { name: 'Registrar verificación' }).click();
  await expect(alert).toContainText('no sabemos si la verificación se registró');
  await expectToBeToldAgain(alert, () => page.getByRole('button', { name: 'Registrar verificación' }).click());
  await expect(page.getByLabel('Resultado de la verificación')).toHaveValue('PASS');

  await page.unrouteAll();
  await cut(page, true);
  await page.getByRole('button', { name: 'Registrar verificación' }).click();
  // The page finds out by itself that it was done.
  await expect(page.getByRole('main').getByRole('status')).toContainText('Tu identidad quedó verificada');

  await page.getByLabel('Nombre comercial').fill(SIGNED_UP);
  await page.getByRole('button', { name: 'Dar de alta' }).click();
  await expect(alert).toContainText('puede que el organizador ya exista');
  await expectToBeToldAgain(alert, () => page.getByRole('button', { name: 'Dar de alta' }).click());
  await expect(page.getByLabel('Nombre comercial')).toHaveValue(SIGNED_UP);

  await page.unrouteAll();
  await page.getByRole('button', { name: 'Dar de alta' }).click();
  await expect(alert).toContainText('Ya tienes un organizador');
  expect(queryAsOwner(`SELECT count(*) AS made FROM clients WHERE trade_name = '${SIGNED_UP}'`)).toEqual([{ made: 1 }]);
});

test('a decision whose answer gets lost keeps its reason, and the page finds out when it was done', async ({ page }) => {
  const REASON = 'Expediente completo, revisado por Cumplimiento';
  const approval = page.getByRole('form', { name: 'Aprobar expediente' });
  await actAs(page, LUIS);
  await page.goto('/organizadores');
  await page.getByRole('link', { name: SIGNED_UP }).click();
  await page.getByRole('button', { name: 'Presentar expediente' }).click();
  await expect(kybStatus(page)).toHaveText('Pendiente');
  await actAs(page, CARMEN);

  await cut(page, false);
  await approval.getByLabel('Motivo').fill(REASON);
  await approval.getByRole('button').click();
  await expect(approval.getByRole('alert')).toContainText('puede que ya esté hecho');
  await expectToBeToldAgain(approval.getByRole('alert'), () => approval.getByRole('button').click());
  await expect(approval.getByLabel('Motivo')).toHaveValue(REASON);
  expect(trailOf(SIGNED_UP)).toEqual([]);

  await page.unrouteAll();
  await cut(page, true);
  await approval.getByRole('button').click();
  await expect(page.getByRole('main').getByRole('status')).toContainText('ya consta como hecho');
  await expect(kybStatus(page)).toHaveText('Aprobado');
  expect(trailOf(SIGNED_UP).map((step) => step.trigger_code)).toEqual(['APPROVE_KYB']);
});
