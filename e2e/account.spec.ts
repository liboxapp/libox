import { randomInt, randomUUID } from 'node:crypto';
import { expect, test, type Page } from '@playwright/test';
import { aMinuteLater, queryAsOwner } from './database';
import { CODE, currentActor, emailHash, PASSWORD, phoneHash, ROSA } from './people';

type Visitor = { email: string; phone: string; password: string; birthDate: string };

/** Nobody has signed up with that email or that phone. */
const visitor = (change: Partial<Visitor> = {}): Visitor => ({
  email: `${randomUUID()}@libox.test`, phone: `9${randomInt(1e7, 1e8)}`, password: 'una clave de ensayo', birthDate: '1990-02-28', ...change,
});

const alert = (page: Page) => page.getByRole('main').getByRole('alert');
const confirmPage = (page: Page) => page.getByRole('heading', { name: 'Confirma tu correo', level: 1 });
const isConfirmed = (page: Page) => page.getByText('Tu correo está confirmado. Ingresa con él.');

async function signUp(page: Page, { email, phone, password, birthDate }: Visitor) {
  await page.getByLabel('Correo').fill(email);
  await page.getByLabel('Celular').fill(phone);
  await page.getByLabel('Fecha de nacimiento').fill(birthDate);
  await page.getByLabel('Contraseña', { exact: true }).fill(password);
  await page.getByLabel('Acepto los términos de uso').check();
  await page.getByLabel('Acepto la política de privacidad').check();
  await page.getByRole('button', { name: 'Crear cuenta' }).click();
}

async function confirm(page: Page, code: string) {
  await page.getByLabel('Código', { exact: true }).fill(code);
  await page.getByRole('button', { name: 'Confirmar' }).click();
}

async function enter(page: Page, email: string, password: string) {
  await page.goto('/ingresar');
  await page.getByLabel('Correo').fill(email);
  await page.getByLabel('Contraseña').fill(password);
  await page.getByRole('button', { name: 'Ingresar', exact: true }).click();
}

const accountsOf = ({ email }: Visitor) =>
  queryAsOwner<{ status: string; verified: boolean }>(
    `SELECT status, email_verified_at IS NOT NULL AS verified FROM users WHERE email_hash = '${emailHash(email)}' ORDER BY created_at`,
  );

test('a visitor creates an account, confirms the email, and goes on to where they were', async ({ page }) => {
  const ana = visitor();
  const header = page.getByRole('banner');
  await page.goto('/organizadores/boletos');
  await page.getByRole('link', { name: 'Crear cuenta' }).click();
  await signUp(page, ana);
  await expect(confirmPage(page)).toBeVisible();
  // The answer comes before the account is there.
  await expect.poll(() => accountsOf(ana)).toEqual([{ status: 'ACTIVE', verified: false }]);

  await confirm(page, '000000');
  await expect(alert(page)).toContainText('No pudimos confirmar tu correo con ese código');
  await confirm(page, CODE);
  await expect(isConfirmed(page)).toBeVisible();
  expect(accountsOf(ana)).toEqual([{ status: 'ACTIVE', verified: true }]);

  await page.getByLabel('Correo').fill(ana.email);
  await page.getByLabel('Contraseña').fill(ana.password);
  await page.getByRole('button', { name: 'Ingresar', exact: true }).click();
  await expect(page).toHaveURL('/organizadores/boletos');
  await expect(currentActor(page)).toHaveText('Tu cuenta');
  await page.goto('/');
  await expect(header.getByRole('link', { name: 'Tu cuenta Mis boletos' })).toBeVisible();

  // And no further for now: its document is not in the database.
  await page.goto('/organizadores/nuevo');
  await page.getByLabel('Resultado de la verificación').selectOption({ label: 'Pasa' });
  await page.getByRole('button', { name: 'Registrar verificación' }).click();
  await expect(alert(page)).toContainText('Las cuentas nuevas todavía no pueden verificar su identidad');
});

test('whatever the answer is, and if it gets lost, the form keeps what was typed', async ({ page }) => {
  const ana = visitor();
  const expectAllThere = async () => {
    await expect(page.getByLabel('Correo')).toHaveValue(ana.email);
    await expect(page.getByLabel('Celular')).toHaveValue(ana.phone);
    await expect(page.getByLabel('Fecha de nacimiento')).toHaveValue(ana.birthDate);
    await expect(page.getByLabel('Contraseña', { exact: true })).toHaveValue(ana.password);
    await expect(page.getByLabel('Acepto los términos de uso')).toBeChecked();
    await expect(page.getByLabel('Acepto la política de privacidad')).toBeChecked();
    expect(await page.content()).not.toContain(ana.password);
  };
  const cut = () => page.route('**/crear-cuenta**', (route) => (route.request().method() === 'POST' ? route.abort() : route.fallback()));

  await page.goto('/crear-cuenta');
  await signUp(page, ana);
  await page.getByRole('link', { name: 'crea la cuenta otra vez' }).click();
  await signUp(page, ana);
  await expect(alert(page)).toContainText('Espera un minuto e inténtalo otra vez.');
  await expectAllThere();

  await cut();
  await page.getByRole('button', { name: 'Crear cuenta' }).click();
  await expect(alert(page)).toContainText('puede que tu cuenta ya esté por confirmar');
  await expectAllThere();

  await page.unrouteAll();
  aMinuteLater(emailHash(ana.email), phoneHash(ana.phone));
  await page.getByRole('button', { name: 'Crear cuenta' }).click();
  await expect(confirmPage(page)).toBeVisible();
  await cut();
  await confirm(page, CODE);
  await expect(alert(page)).toContainText('puede que tu correo ya esté confirmado');
  await expect(page.getByLabel('Código', { exact: true })).toHaveValue(CODE);
});

test('a minor is told why, and nothing is kept of them but their age', async ({ page }) => {
  const minor = visitor({ birthDate: `${new Date().getFullYear() - 17}-01-01` });
  await page.goto('/crear-cuenta');
  await signUp(page, minor);
  await expect(alert(page)).toContainText('Debes ser mayor de edad para usar Libox.');
  await expect(page.getByLabel('Correo')).toHaveValue(minor.email);
  expect(accountsOf(minor)).toEqual([]);
  expect(queryAsOwner(`SELECT context->>'age_years' AS age FROM risk_events WHERE context->>'email_hash' = '${emailHash(minor.email)}'`))
    .toEqual([{ age: '17' }]);
});

test('the email of somebody else gets the same page, and its code opens nothing', async ({ page }) => {
  const other = visitor({ email: ROSA.email });
  await page.goto('/crear-cuenta');
  await signUp(page, other);
  await expect(confirmPage(page)).toBeVisible();
  await confirm(page, CODE);
  await expect(alert(page)).toContainText('No pudimos confirmar tu correo con ese código');
  expect(accountsOf(other)).toHaveLength(1);

  await enter(page, ROSA.email, other.password);
  await expect(alert(page)).toContainText('El correo o la contraseña no son correctos');
  await enter(page, ROSA.email, PASSWORD);
  await expect(currentActor(page)).toHaveText(ROSA.label);
});

test('the phone of somebody else gets the same page, which says what may be wrong', async ({ page }) => {
  const owner = visitor();
  await page.goto('/crear-cuenta');
  await signUp(page, owner);
  await confirm(page, CODE);
  await expect(isConfirmed(page)).toBeVisible();

  aMinuteLater(emailHash(owner.email), phoneHash(owner.phone));
  const other = visitor({ phone: owner.phone });
  await page.goto('/crear-cuenta');
  await signUp(page, other);
  await expect(confirmPage(page)).toBeVisible();
  await confirm(page, CODE);
  await expect(alert(page)).toContainText('No pudimos confirmar tu correo con ese código');
  await expect(page.getByRole('main')).toContainText('revisa todos tus datos: alguno puede tener un error');
  expect(accountsOf(other)).toEqual([]);
});

test('whoever asks for another code too soon is told how long to wait', async ({ page }) => {
  const ana = visitor();
  await page.goto('/crear-cuenta');
  await signUp(page, ana);
  await page.getByRole('button', { name: 'Enviar otro código' }).click();
  await expect(alert(page)).toContainText('Espera un minuto e inténtalo otra vez.');
  aMinuteLater(emailHash(ana.email), phoneHash(ana.phone));
  await page.getByRole('button', { name: 'Enviar otro código' }).click();
  await expect(page.getByRole('main').getByRole('status')).toContainText('te llegará otro código');
  await confirm(page, CODE);
  await expect(isConfirmed(page)).toBeVisible();
});

test('the last one to sign up with an email keeps it', async ({ page, browser }) => {
  const stranger = visitor();
  const ana = visitor({ email: stranger.email, password: 'la clave que eligió Ana' });
  await page.goto('/crear-cuenta');
  await signUp(page, stranger);
  await expect(confirmPage(page)).toBeVisible();

  aMinuteLater(emailHash(stranger.email), phoneHash(stranger.phone));
  const hers = await (await browser.newContext()).newPage();
  await hers.goto('/crear-cuenta');
  await signUp(hers, ana);
  await expect(confirmPage(hers)).toBeVisible();

  await confirm(page, CODE);
  await expect(alert(page)).toContainText('No pudimos confirmar tu correo con ese código');
  await confirm(hers, CODE);
  await expect(isConfirmed(hers)).toBeVisible();
  expect(accountsOf(ana)).toEqual([{ status: 'CLOSED', verified: false }, { status: 'ACTIVE', verified: true }]);

  await enter(page, stranger.email, stranger.password);
  await expect(alert(page)).toContainText('El correo o la contraseña no son correctos');
  await enter(hers, ana.email, ana.password);
  await expect(currentActor(hers)).toHaveText('Tu cuenta');
  await hers.context().close();
});
