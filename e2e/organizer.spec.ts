import { expect, test, type Page } from '@playwright/test';
import { queryAsOwner, trailOf } from './database';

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

test('the first visit shows the organizer that waits', async ({ page }) => {
  await page.goto('/organizadores');

  await expect(page.getByRole('main').getByRole('listitem')).toHaveText(new RegExp(`${SEEDED}.*Pendiente`));
  await expect(page.getByText('Entorno local de prueba: datos ficticios')).toBeVisible();
});

test('an organizer goes from sign-up to «Activo»', async ({ page }) => {
  await page.goto('/organizadores');
  await actAs(page, ROSA);

  await page.getByRole('link', { name: 'Dar de alta un organizador' }).click();
  await page.getByLabel('Resultado de la verificación').selectOption({ label: 'Pasa' });
  await page.getByRole('button', { name: 'Registrar verificación' }).click();
  // The first form is gone: its answer takes the focus, one Tab away from the name.
  await expect(page.getByRole('main').getByRole('status')).toBeFocused();
  await page.keyboard.press('Tab');
  await page.keyboard.type('Sorteos Rosa');
  await expect(page.getByLabel('Nombre comercial')).toHaveValue('Sorteos Rosa');
  await page.getByRole('button', { name: 'Dar de alta' }).click();

  await expect(page.getByRole('heading', { name: 'Sorteos Rosa', level: 1 })).toBeVisible();
  await expect(clientStatus(page)).toHaveText('Pendiente');
  await expect(kybStatus(page)).toHaveText('Sin presentar');

  // The second click does nothing: sent twice, the answer would be that the file was already there.
  await page.getByRole('button', { name: 'Presentar expediente' }).dblclick();
  await expect(kybStatus(page)).toHaveText('Pendiente');
  await expect(page.getByRole('main').getByRole('status')).toBeFocused();
  await expect(page.getByRole('main').getByRole('alert')).toHaveCount(0);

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

test('a form that gets no answer does not leave the page in English, and it can be loaded again', async ({ page }) => {
  await page.goto('/organizadores');
  await actAs(page, LUIS);
  await page.getByRole('link', { name: 'Dar de alta un organizador' }).click();
  await page.getByLabel('Resultado de la verificación').selectOption({ label: 'No pasa' });
  await page.route('**/organizadores/**', (route) => (route.request().method() === 'POST' ? route.abort() : route.fallback()));
  await page.getByRole('button', { name: 'Registrar verificación' }).click();

  await expect(page.getByRole('heading', { name: 'Algo falló en esta página', level: 1 })).toBeVisible();
  await expect(page.getByTestId('current-actor')).toHaveText(LUIS);
  await page.getByRole('button', { name: 'Volver a cargar' }).click();
  await expect(page.getByLabel('Resultado de la verificación')).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Algo falló en esta página' })).toHaveCount(0);
});

test('changing who acts without an answer leaves a page in Spanish, with a way out', async ({ page }) => {
  await page.goto('/organizadores');
  await page.route(/\/organizadores/, (route) => (route.request().method() === 'POST' ? route.abort() : route.fallback()));
  await page.getByLabel('Quién actúa').selectOption({ label: LUIS });

  await expect(page.getByRole('heading', { name: 'Algo falló en esta página', level: 1 })).toBeVisible();
  await page.getByRole('link', { name: 'Ver los sorteos' }).click();
  await expect(page.getByRole('heading', { name: 'Sorteos a la venta' })).toBeVisible();
});

test('the staff is sent to an owner to sign up an organizer', async ({ page }) => {
  await page.goto('/organizadores');
  await actAs(page, COMPLIANCE.option);
  await page.getByRole('link', { name: 'Dar de alta un organizador' }).click();

  await expect(page.getByRole('main')).toContainText('El alta la hace un titular');
  await expect(page.getByRole('main').getByRole('button')).toHaveCount(0);

  await actAs(page, LUIS);
  await expect(page.getByLabel('Resultado de la verificación')).toBeVisible();
});

test('a tab that shows an owner verifies nobody when somebody else acts since another tab', async ({ context }) => {
  const page = await context.newPage();
  await page.goto('/organizadores');
  await actAs(page, LUIS);
  await page.getByRole('link', { name: 'Dar de alta un organizador' }).click();
  const other = await context.newPage();
  await other.goto('/organizadores');
  await actAs(other, ROSA);

  await page.getByLabel('Resultado de la verificación').selectOption({ label: 'Pasa' });
  await page.getByRole('button', { name: 'Registrar verificación' }).click();

  await expect(page.getByRole('main').getByRole('alert')).toContainText(ROSA);
  await actAs(other, LUIS);
  await page.reload();
  await expect(page.getByLabel('Resultado de la verificación')).toBeVisible();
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

for (const [shown, acting] of [
  [COMPLIANCE.option, RISK.option],
  [RISK.option, COMPLIANCE.option],
]) {
  test(`a tab that shows ${shown} does nothing when ${acting} acts since another tab`, async ({ context }) => {
    const page = await context.newPage();
    await page.goto('/organizadores');
    await actAs(page, shown);
    // The page of the organizer may be read after the change: what counts is who the header names.
    const other = await context.newPage();
    await other.goto('/organizadores');
    await actAs(other, acting);
    await page.getByRole('link', { name: SEEDED }).click();
    await expect(page.getByTestId('current-actor')).toHaveText(shown);

    await submitWithReason(page, 'Aprobar expediente', 'Expediente completo, revisado');

    await expect(page.getByRole('main').getByRole('alert')).toContainText(acting);
    await expect(page.getByTestId('current-actor')).toHaveText(shown);
    await expect(page.getByRole('form', { name: 'Aprobar expediente' }).getByLabel('Motivo')).toHaveValue('Expediente completo, revisado');
    expect(trailOf(SEEDED)).toEqual([]);

    await page.reload();
    await expect(page.getByTestId('current-actor')).toHaveText(acting);
  });
}

test('the expiry offers no date that the database rejects', async ({ page }) => {
  await page.goto('/organizadores');
  await actAs(page, COMPLIANCE.option);
  await openOrganizer(page, SEEDED);

  const [{ earliest }] = queryAsOwner<{ earliest: string }>('SELECT kyb_calendar_day() + 1 AS earliest');
  await expect(page.getByLabel('Vence el')).toHaveAttribute('min', earliest);
  await expect(page.getByLabel('Vence el')).toHaveAccessibleDescription(
    `A partir del ${earliest.split('-').reverse().join('/')}.`,
  );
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
