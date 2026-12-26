import { expect, test, type Page } from '@playwright/test';
import { trailOf } from './database';

const ROSA = 'Rosa Quispe · Titular';
const LUIS = 'Luis Mamani · Titular';
const COMPLIANCE = { option: 'Carmen Salas · Cumplimiento', id: 'a1000000-0000-4000-8000-000000000003' };
const RISK = { option: 'Jorge Paredes · Riesgo', id: 'a1000000-0000-4000-8000-000000000004' };
const SEEDED = 'Sorteos Huamán';

async function actAs(page: Page, person: string) {
  await page.getByLabel('Quién actúa').selectOption({ label: person });
  await expect(page.getByTestId('current-actor')).toHaveText(person);
}

async function openOrganizer(page: Page, name: string) {
  await page.goto('/organizadores');
  await page.getByRole('link', { name }).click();
  await expect(page.getByRole('heading', { name, level: 1 })).toBeVisible();
}

/** Approving and activating are two forms of the same page, each with its own reason. */
async function submitWithReason(page: Page, action: 'Aprobar expediente' | 'Activar organizador', reason: string) {
  const form = page.getByRole('form', { name: action });
  await form.getByLabel('Motivo').fill(reason);
  await form.getByRole('button', { name: action }).click();
}

const clientStatus = (page: Page) => page.getByTestId('client-status');
const kybStatus = (page: Page) => page.getByTestId('kyb-status');

test.describe.configure({ mode: 'default' });

test('an organizer goes from sign-up to «Activo»', async ({ page }) => {
  await page.goto('/organizadores');
  await actAs(page, ROSA);

  await page.getByRole('link', { name: 'Dar de alta un organizador' }).click();
  await page.getByLabel('Resultado de la verificación').selectOption({ label: 'Pasa' });
  await page.getByRole('button', { name: 'Registrar verificación' }).click();
  await page.getByLabel('Nombre comercial').fill('Sorteos Rosa');
  await page.getByRole('button', { name: 'Dar de alta' }).click();

  await expect(page.getByRole('heading', { name: 'Sorteos Rosa', level: 1 })).toBeVisible();
  await expect(clientStatus(page)).toHaveText('Pendiente');
  await expect(kybStatus(page)).toHaveText('Sin presentar');

  await page.getByRole('button', { name: 'Presentar expediente' }).click();
  await expect(kybStatus(page)).toHaveText('Pendiente');

  await actAs(page, COMPLIANCE.option);
  await submitWithReason(page, 'Aprobar expediente', 'Expediente completo, revisado por Cumplimiento');
  await expect(kybStatus(page)).toHaveText('Aprobado');
  await expect(clientStatus(page)).toHaveText('Pendiente');

  await actAs(page, RISK.option);
  await submitWithReason(page, 'Activar organizador', 'Organizador revisado, se activa');
  await expect(clientStatus(page)).toHaveText('Activo');

  await page.reload();
  await expect(clientStatus(page)).toHaveText('Activo');

  expect(trailOf('Sorteos Rosa')).toEqual([
    {
      trigger_code: 'APPROVE_KYB', from_state: 'PENDING', to_state: 'APPROVED',
      actor_id: COMPLIANCE.id, actor_subrole: 'ADMIN_COMPLIANCE', events: 1, audits: 1,
    },
    {
      trigger_code: 'ACTIVATE_CLIENT', from_state: 'PENDING_KYB', to_state: 'ACTIVE',
      actor_id: RISK.id, actor_subrole: 'ADMIN_RISK', events: 1, audits: 1,
    },
  ]);
});

test('Risk cannot approve a KYB file', async ({ page }) => {
  await page.goto('/organizadores');
  await actAs(page, RISK.option);
  await openOrganizer(page, SEEDED);

  await submitWithReason(page, 'Aprobar expediente', 'Riesgo intenta aprobar el expediente');

  await expect(page.getByRole('main').getByRole('alert')).toContainText('no tiene permiso');
  await page.reload();
  await expect(kybStatus(page)).toHaveText('Pendiente');
  expect(trailOf(SEEDED)).toEqual([]);
});

test('an organizer without an approved KYB file is not activated', async ({ page }) => {
  await page.goto('/organizadores');
  await actAs(page, RISK.option);
  await openOrganizer(page, SEEDED);

  await submitWithReason(page, 'Activar organizador', 'Se intenta activar sin expediente aprobado');

  await expect(page.getByRole('main').getByRole('alert')).toContainText('expediente aprobado');
  await page.reload();
  await expect(clientStatus(page)).toHaveText('Pendiente');
  expect(trailOf(SEEDED)).toEqual([]);
});

test('a person whose identity check fails cannot sign up an organizer', async ({ page }) => {
  await page.goto('/organizadores');
  await actAs(page, LUIS);
  await page.getByRole('link', { name: 'Dar de alta un organizador' }).click();
  await page.getByLabel('Resultado de la verificación').selectOption({ label: 'No pasa' });
  await page.getByRole('button', { name: 'Registrar verificación' }).click();

  await expect(page.getByRole('main').getByRole('alert')).toContainText('no pasó');
  await expect(page.getByRole('button', { name: 'Dar de alta' })).toHaveCount(0);
});

test('changing person hides the organizer of somebody else, and brings it back', async ({ page }) => {
  await page.goto('/organizadores');
  await actAs(page, RISK.option);
  await openOrganizer(page, SEEDED);

  await actAs(page, LUIS);
  await expect(page.getByRole('main')).toContainText('No encontramos este organizador');
  await expect(page.getByText(SEEDED)).toHaveCount(0);

  await actAs(page, RISK.option);
  await expect(page.getByRole('heading', { name: SEEDED, level: 1 })).toBeVisible();
});

test('two approvals at once leave one transition', async ({ browser }) => {
  const pages = await Promise.all(
    [0, 1].map(async () => {
      const page = await (await browser.newContext()).newPage();
      await page.goto('/organizadores');
      await actAs(page, COMPLIANCE.option);
      await openOrganizer(page, SEEDED);
      await page.getByRole('form', { name: 'Aprobar expediente' }).getByLabel('Motivo').fill('Expediente completo, revisado por Cumplimiento');
      return page;
    }),
  );

  await Promise.all(pages.map((page) => page.getByRole('button', { name: 'Aprobar expediente' }).click()));

  // The one that arrives second is told so; both end up reading the same state.
  await expect
    .poll(async () => {
      const alerts = await Promise.all(pages.map((page) => page.getByRole('main').getByRole('alert').count()));
      return alerts.reduce((sum, count) => sum + count, 0);
    })
    .toBe(1);
  for (const page of pages) {
    await page.reload();
    await expect(kybStatus(page)).toHaveText('Aprobado');
    await page.context().close();
  }
  expect(trailOf(SEEDED).map((step) => step.trigger_code)).toEqual(['APPROVE_KYB']);
});
