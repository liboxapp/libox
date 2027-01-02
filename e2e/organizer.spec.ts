import { expect, test, type Page } from '@playwright/test';
import { STEP_ROLES } from '../src/lib/organizers/copy';
import { queryAsOwner, trailOf } from './database';
import { actAs, CARMEN, currentActor, JORGE, LUIS, newSession, PEOPLE, ROSA, signIn, signInElsewhere } from './people';

const SEEDED = 'Sorteos Huamán';

/** Leaves with the button of the header, and comes back to the page with another account. */
async function changeAccount(page: Page, person: typeof ROSA) {
  const here = page.url();
  await page.getByRole('button', { name: 'Salir' }).click();
  await expect(page.getByRole('heading', { name: 'Ingresa a Libox' })).toBeVisible();
  await page.goto(here);
  await signIn(page, person);
  await expect(page).toHaveURL(here);
}

async function openOrganizer(page: Page, name: string) {
  await page.goto('/organizadores');
  await page.getByRole('link', { name }).click();
  await expect(page.getByRole('heading', { name, level: 1 })).toBeVisible();
}

async function submitWithReason(page: Page, action: 'Aprobar expediente' | 'Activar organizador', reason: string) {
  const form = page.getByRole('form', { name: action });
  await form.getByLabel('Motivo').fill(reason);
  await form.getByRole('button', { name: action }).click();
}

/** The form that an organizer with its file to review shows to Compliance or to Risk: each one has its own. */
const decisionForm = (page: Page) => page.getByRole('form', { name: /^(Aprobar expediente|Activar organizador)$/ });

const clientStatus = (page: Page) => page.getByTestId('client-status');
const kybStatus = (page: Page) => page.getByTestId('kyb-status');

test.describe.configure({ mode: 'default' });

test('the staff sees the organizer that waits', async ({ page }) => {
  await actAs(page, CARMEN);

  await expect(page.getByRole('main').getByRole('listitem')).toHaveText(new RegExp(`${SEEDED}.*Pendiente`));
  await expect(page.getByText('Entorno local de prueba: los datos son ficticios')).toBeVisible();
});

test('an organizer goes from sign-up to «Activo»', async ({ page }) => {
  await page.goto('/organizadores');
  await signIn(page, ROSA);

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
  // From here on it is for the staff, and the owner is told so.
  await expect(decisionForm(page)).toHaveCount(0);
  await expect(page.getByRole('main')).toContainText('Le toca a Cumplimiento.');

  await changeAccount(page, CARMEN);
  await submitWithReason(page, 'Aprobar expediente', 'Expediente completo, revisado por Cumplimiento');
  await expect(kybStatus(page)).toHaveText('Aprobado');
  await expect(clientStatus(page)).toHaveText('Pendiente');
  await expect(page.getByRole('main')).toContainText('Le toca a Riesgo.');

  await changeAccount(page, JORGE);
  await submitWithReason(page, 'Activar organizador', 'Organizador revisado, se activa');
  await expect(clientStatus(page)).toHaveText('Activo');

  await page.reload();
  await expect(clientStatus(page)).toHaveText('Activo');

  expect(trailOf('Sorteos Rosa')).toEqual([
    {
      trigger_code: 'APPROVE_KYB', from_state: 'PENDING', to_state: 'APPROVED',
      actor_id: CARMEN.id, actor_subrole: 'ADMIN_COMPLIANCE', events: 1, audits: 1,
    },
    {
      trigger_code: 'ACTIVATE_CLIENT', from_state: 'PENDING_KYB', to_state: 'ACTIVE',
      actor_id: JORGE.id, actor_subrole: 'ADMIN_RISK', events: 1, audits: 1,
    },
  ]);
});

test('the page offers each step to whoever the database lets take it', () => {
  const allowed = (trigger: string) =>
    queryAsOwner<{ subrole: string }>(`SELECT unnest(required_subroles) AS subrole FROM fsm_transitions WHERE trigger_code = '${trigger}'`)
      .map(({ subrole }) => PEOPLE.find((one) => one.subrole === subrole)?.role);

  expect(allowed('APPROVE_KYB').sort()).toEqual([...STEP_ROLES.approve].sort());
  expect(allowed('ACTIVATE_CLIENT').sort()).toEqual([...STEP_ROLES.activate].sort());
});

test('Risk cannot approve a KYB file, is not offered to, and goes on from there as Compliance', async ({ page }) => {
  await actAs(page, JORGE);
  await openOrganizer(page, SEEDED);
  const here = page.url();

  await expect(decisionForm(page)).toHaveAccessibleName('Activar organizador');
  await expect(page.getByRole('main')).toContainText('Le toca a Cumplimiento.');

  await test.step('nor does the service let them without the page', async () => {
    const { access_token } = await newSession(JORGE);
    const refused = await page.request.post(`${process.env.LIBOX_E2E_API_URL}/api/v2/clients/${here.split('/').pop()}/kyb/decisions`, {
      headers: { Authorization: `Bearer ${access_token}` },
      data: { outcome: 'APPROVED', reason: 'Riesgo intenta aprobar el expediente', expires_on: `${new Date().getFullYear() + 1}-12-01` },
    });
    expect(refused.status()).toBe(403);
    expect(await refused.text()).toContain('no tiene permiso');
    await page.reload();
    await expect(kybStatus(page)).toHaveText('Pendiente');
    expect(trailOf(SEEDED)).toEqual([]);
  });

  await page.getByRole('button', { name: 'Entrar con otra cuenta' }).click();
  await signIn(page, CARMEN);

  await expect(page).toHaveURL(here);
  await expect(decisionForm(page)).toHaveAccessibleName('Aprobar expediente');
});

test('an organizer without an approved KYB file is not activated', async ({ page }) => {
  await actAs(page, JORGE);
  await openOrganizer(page, SEEDED);

  await submitWithReason(page, 'Activar organizador', 'Se intenta activar sin expediente aprobado');

  await expect(page.getByRole('main').getByRole('alert')).toContainText('expediente aprobado');
  await page.reload();
  await expect(clientStatus(page)).toHaveText('Pendiente');
  expect(trailOf(SEEDED)).toEqual([]);
});

test('a person whose identity check fails cannot sign up an organizer', async ({ page }) => {
  await actAs(page, LUIS);
  await page.getByRole('link', { name: 'Dar de alta un organizador' }).click();
  await page.getByLabel('Resultado de la verificación').selectOption({ label: 'No pasa' });
  await page.getByRole('button', { name: 'Registrar verificación' }).click();

  await expect(page.getByRole('main').getByRole('alert')).toContainText('no pasó');
  await expect(page.getByRole('button', { name: 'Dar de alta' })).toHaveCount(0);
});

test('leaving without an answer shows a page in Spanish, that can be loaded again or left', async ({ page }) => {
  await actAs(page, LUIS);
  await page.route(/\/organizadores/, (route) => (route.request().method() === 'POST' ? route.abort() : route.fallback()));
  const failed = page.getByRole('heading', { name: 'Algo falló en esta página', level: 1 });
  await page.getByRole('button', { name: 'Salir' }).click();
  await expect(failed).toBeVisible();
  await page.getByRole('button', { name: 'Volver a cargar' }).click();
  await expect(currentActor(page)).toHaveText(LUIS.label);
  await expect(failed).toHaveCount(0);

  await page.getByRole('button', { name: 'Salir' }).click();
  await expect(failed).toBeVisible();
  await page.getByRole('link', { name: 'Ver los sorteos' }).click();
  await expect(page.getByRole('heading', { name: 'Sorteos a la venta' })).toBeVisible();
});

test('the staff is sent to an owner to sign up an organizer', async ({ page }) => {
  await actAs(page, CARMEN);
  await page.getByRole('link', { name: 'Dar de alta un organizador' }).click();

  await expect(page.getByRole('main')).toContainText('El alta la hace un titular');
  await expect(page.getByRole('main').getByRole('button')).toHaveCount(0);

  await changeAccount(page, LUIS);
  await expect(page.getByLabel('Resultado de la verificación')).toBeVisible();
});

test('a tab that shows an owner verifies nobody when somebody else signs in in another tab', async ({ page }) => {
  await actAs(page, LUIS);
  await page.getByRole('link', { name: 'Dar de alta un organizador' }).click();
  await expect(page.getByLabel('Resultado de la verificación')).toBeVisible();
  await signInElsewhere(page, ROSA);

  await page.getByLabel('Resultado de la verificación').selectOption({ label: 'Pasa' });
  await page.getByRole('button', { name: 'Registrar verificación' }).click();

  await expect(page.getByRole('main').getByRole('alert')).toContainText(ROSA.name);
  await actAs(page, LUIS);
  await expect(page.getByLabel('Resultado de la verificación')).toBeVisible();
});

test('changing person hides the organizer of somebody else, and brings it back', async ({ page }) => {
  await actAs(page, JORGE);
  await openOrganizer(page, SEEDED);

  await actAs(page, LUIS);
  await expect(page.getByRole('main')).toContainText('No encontramos este organizador');
  await expect(page.getByText(SEEDED)).toHaveCount(0);

  await actAs(page, JORGE);
  await expect(page.getByRole('heading', { name: SEEDED, level: 1 })).toBeVisible();
});

for (const [shown, acting] of [
  [CARMEN, JORGE],
  [JORGE, CARMEN],
]) {
  test(`a tab that shows ${shown.name} does nothing when ${acting.name} signs in in another tab`, async ({ page }) => {
    await actAs(page, shown);
    // The page of the organizer may be read after the change: what counts is who the header names.
    await signInElsewhere(page, acting);
    await page.getByRole('link', { name: SEEDED }).click();
    await expect(currentActor(page)).toHaveText(shown.label);

    await decisionForm(page).getByLabel('Motivo').fill('Expediente completo, revisado');
    await decisionForm(page).getByRole('button').click();

    await expect(page.getByRole('main').getByRole('alert')).toContainText(acting.name);
    await expect(currentActor(page)).toHaveText(shown.label);
    await expect(decisionForm(page).getByLabel('Motivo')).toHaveValue('Expediente completo, revisado');
    expect(trailOf(SEEDED)).toEqual([]);

    await page.reload();
    await expect(currentActor(page)).toHaveText(acting.label);
  });
}

test('the expiry offers no date that the database rejects', async ({ page }) => {
  await actAs(page, CARMEN);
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
      await actAs(page, CARMEN);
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
