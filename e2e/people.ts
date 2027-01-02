import { createHmac } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { expect, type Page } from '@playwright/test';

type Account = { id: string; name: string; role: string; email: string; subrole: string | null };
type Grant = { access_token: string; refresh_token: string };

const fixtures = JSON.parse(readFileSync('local/fixtures.json', 'utf8')) as {
  people: Account[]; test_password: string; test_code: string; test_keys: { email: string; phone: string };
};
export const { people: PEOPLE, test_password: PASSWORD, test_code: CODE } = fixtures;

const hashOf = (purpose: 'email' | 'phone', value: string) =>
  createHmac('sha256', Buffer.from(fixtures.test_keys[purpose], 'hex')).update(`${purpose}:${value}`).digest('hex');

/** How the database knows an email, which is never there as it is. */
export const emailHash = (email: string) => hashOf('email', email);
/** And a phone, from its 9 numbers. */
export const phoneHash = (phone: string) => hashOf('phone', `+51${phone}`);

function person(name: string) {
  const found = PEOPLE.find((one) => one.name.startsWith(name));
  if (!found) throw new Error(`${name} is not in local/fixtures.json`);
  return { ...found, label: `${found.name} ${found.role}` };
}

export type Person = ReturnType<typeof person>;
export const ROSA = person('Rosa');
export const LUIS = person('Luis');
export const JULIA = person('Julia');
export const TOMAS = person('Tomás');
export const ELENA = person('Elena');
export const CARMEN = person('Carmen');
export const JORGE = person('Jorge');
export const PATRICIA = person('Patricia');
export const HUGO = person('Hugo');
export const NADIA = person('Nadia');

const API = `${process.env.LIBOX_E2E_API_URL}/api/v2`;

async function call<T>(path: string, body?: object, token?: string): Promise<T> {
  const response = await fetch(`${API}${path}`, {
    method: body ? 'POST' : 'GET',
    headers: { 'Content-Type': 'application/json', ...(token && { Authorization: `Bearer ${token}` }) },
    body: body && JSON.stringify(body),
  });
  expect(response.ok, `${path}: ${response.status}`).toBe(true);
  return (await response.json()) as T;
}

/** A session of its own, through the same door as the page. The staff also gives the code. */
export async function newSession({ email, subrole }: Person): Promise<Grant> {
  const granted = await call<Grant>('/auth/login', { email, password: PASSWORD });
  if (!subrole) return granted;
  const { items } = await call<{ items: { factor_id: string }[] }>('/auth/mfa/factors', undefined, granted.access_token);
  return call<Grant>('/auth/mfa/challenge', { factor_id: items[0].factor_id, code: CODE }, granted.access_token);
}

const bearers = new Map<string, Promise<Grant>>();

/** What a scenario calls the service with, without a page. One session is enough for all of them. */
export async function bearerOf(id: string): Promise<string> {
  const who = fixtures.people.find((one) => one.id === id);
  if (!who) throw new Error(`${id} is not in local/fixtures.json`);
  if (!bearers.has(id)) bearers.set(id, newSession(person(who.name)));
  return `Bearer ${(await bearers.get(id)!).access_token}`;
}

export const currentActor = (page: Page) => page.getByTestId('current-actor');

/** Somebody else signs in, in another tab: this page does not know yet. */
export async function signInElsewhere(page: Page, who: Person) {
  const { access_token, refresh_token } = await newSession(who);
  await page.context().addCookies(
    [['libox_access', access_token], ['libox_refresh', refresh_token]].map(([name, value]) => ({
      name, value, url: process.env.LIBOX_E2E_URL!, httpOnly: true, sameSite: 'Lax' as const,
    })),
  );
}

/** The page goes on as somebody else, without going through the form. */
export async function actAs(page: Page, who: Person) {
  await signInElsewhere(page, who);
  await (page.url() === 'about:blank' ? page.goto('/organizadores') : page.reload());
  await expect(currentActor(page)).toHaveText(who.label);
}

/** Fills the form that is on screen, and the code after it. */
export async function signIn(page: Page, { email, subrole, label }: Person) {
  await page.getByLabel('Correo').fill(email);
  await page.getByLabel('Contraseña').fill(PASSWORD);
  await page.getByRole('button', { name: 'Ingresar', exact: true }).click();
  if (subrole) {
    await page.getByLabel('Código', { exact: true }).fill(CODE);
    await page.getByRole('button', { name: 'Confirmar' }).click();
  }
  await expect(currentActor(page)).toHaveText(label);
}

/** The step is for somebody else: leaves, and comes back to it with their account. */
export async function switchTo(page: Page, who: Person) {
  const here = page.url();
  await page.getByRole('button', { name: 'Entrar con otra cuenta' }).click();
  await signIn(page, who);
  await expect(page).toHaveURL(here);
}
