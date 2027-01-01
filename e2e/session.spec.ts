import { expect, test, type Page } from '@playwright/test';
import { actAs, CARMEN, CODE, currentActor, ELENA, JORGE, LUIS, PASSWORD, signIn, signInElsewhere } from './people';

const SEEDED = 'Sorteos Huamán';
const FORM = '/organizadores/nuevo?desde=correo';

const signInForm = (page: Page) => page.getByRole('heading', { name: 'Ingresa a Libox' });
const alert = (page: Page) => page.getByRole('main').getByRole('alert');
const accessOf = async (page: Page) => (await page.context().cookies()).find(({ name }) => name === 'libox_access');

/** The same answer twice is another notice: a screen reader says nothing of one that does not change. */
async function sayAgain(page: Page, act: () => Promise<void>) {
  const said = await alert(page).textContent();
  await alert(page).evaluate((notice) => notice.setAttribute('data-said', ''));
  await act();
  await expect(page.getByRole('main').locator('[role=alert]:not([data-said])')).toHaveText(said!);
}

/** Whoever has the token is in: the service, asked without a browser. */
const api = (page: Page, method: 'get' | 'post', path: string, token: string, data?: object) =>
  page.request[method](`${process.env.LIBOX_E2E_API_URL}/api/v2/auth${path}`, { headers: { Authorization: `Bearer ${token}` }, data });

/** What a tab that nobody used for a while has: the short token is over, and the long one is not. */
async function outlive(page: Page) {
  const access = await accessOf(page);
  await page.context().addCookies([{ ...access!, value: 'over' }]);
}

/** A reason that the service refuses: the file is approved by now, and with a good one Risk would activate it. */
const TOO_SHORT = 'Corto';
const REFUSED = 'Explica el motivo con más detalle';

async function openOrganizer(page: Page) {
  await page.getByRole('link', { name: SEEDED }).click();
  await expect(page.getByRole('heading', { name: SEEDED, level: 1 })).toBeVisible();
}

test('every private page asks to sign in, and then goes back to it', async ({ page }) => {
  for (const path of ['/organizadores', FORM, '/organizadores/boletos', '/organizadores/revision', '/organizadores/x', '/organizadores/x/sorteos/nuevo',
    '/organizadores/sorteos/x', '/organizadores/sorteos/x/comprar']) {
    await page.goto(path);
    await expect(page, path).toHaveURL(`/ingresar?volver=${encodeURIComponent(path)}`);
  }

  await page.goto(FORM);
  await signIn(page, LUIS);
  await expect(page).toHaveURL(FORM);
  await expect(page.getByLabel('Resultado de la verificación')).toBeVisible();
  // Whoever is in already has nothing to do there.
  await page.goto('/ingresar');
  await expect(page.getByRole('heading', { name: 'Organizadores', level: 1 })).toBeVisible();
});

test('the public pages know who is signed in, lead to what is theirs, and let them out', async ({ page, context }) => {
  const header = page.getByRole('banner');
  await page.goto('/');
  await expect(header.getByRole('link', { name: 'Ingresar' })).toBeVisible();
  await expect(header.getByRole('button', { name: 'Salir' })).toHaveCount(0);

  await signInElsewhere(page, LUIS);
  await page.reload();
  await expect(header.getByRole('link', { name: 'Ingresar' })).toHaveCount(0);
  await header.getByRole('link', { name: `${LUIS.name} Mis boletos` }).click();
  await expect(page).toHaveURL('/organizadores/boletos');

  // The short token ends, and the page that is public renews it like the others.
  await context.clearCookies({ name: 'libox_access' });
  await page.goto('/sorteos/no-existe');
  await page.goto('/');
  await expect(header.getByRole('link', { name: LUIS.name })).toBeVisible();

  await header.getByRole('button', { name: 'Salir' }).click();
  await expect(page).toHaveURL('/ingresar');
  await page.goto('/');
  await expect(header.getByRole('link', { name: 'Ingresar' })).toBeVisible();
});

test('the header with a name fits in the room that the page leaves for it', async ({ page }) => {
  for (const actor of [LUIS, CARMEN]) {
    await signInElsewhere(page, actor);
    await page.goto('/');
    await expect(page.getByRole('banner').getByRole('link', { name: actor.name })).toBeVisible();
    for (const size of ['100%', '200%']) {
      for (let width = 320; width <= 1000; width += 20) {
        await page.setViewportSize({ width, height: 700 });
        const { over, height, room } = await page.evaluate((fontSize) => {
          const root = document.documentElement;
          root.style.fontSize = fontSize;
          return {
            over: root.scrollWidth - root.clientWidth,
            height: document.querySelector('[data-sticky-header]')!.getBoundingClientRect().height,
            room: parseFloat(getComputedStyle(root).scrollPaddingTop),
          };
        }, size);
        const where = `${actor.name}, ${width} px, ${size}`;
        expect(over, where).toBe(0);
        expect(height, where).toBeLessThanOrEqual(room);
      }
    }
  }
});

test('a link of somebody else does not take whoever signs in out of Libox', async ({ page }) => {
  await page.goto('/ingresar?volver=//example.test/organizadores');
  await signIn(page, LUIS);
  await expect(page).toHaveURL('/organizadores');

  for (const path of ['/ingresar', '/ingresar/codigo']) {
    await page.goto(`${path}?volver=//example.test/organizadores`);
    await expect(page, path).toHaveURL('/organizadores');
  }
});

test('a wrong password says so, and keeps the address', async ({ page }) => {
  await page.goto('/ingresar');
  await page.getByRole('button', { name: /^Luis Mamani/ }).click();
  await expect(page.getByLabel('Correo')).toHaveValue(LUIS.email);
  await page.getByLabel('Contraseña').fill('otra');
  await page.keyboard.press('Enter');

  await expect(alert(page)).toHaveText('El correo o la contraseña no son correctos.');
  await sayAgain(page, async () => {
    await page.getByLabel('Contraseña').fill('otra más');
    await page.keyboard.press('Enter');
  });
  await expect(page.getByLabel('Correo')).toHaveValue(LUIS.email);
  await expect(page.getByLabel('Contraseña')).toHaveValue('');
  await page.goto('/organizadores');
  await expect(signInForm(page)).toBeVisible();
});

test('the staff gets nowhere with the password alone', async ({ page }) => {
  await page.goto('/organizadores/revision');
  await page.getByLabel('Correo').fill(CARMEN.email);
  await page.getByLabel('Contraseña').fill(PASSWORD);
  await page.getByRole('button', { name: 'Ingresar', exact: true }).click();
  const code = page.getByLabel('Código', { exact: true });
  await expect(code).toBeVisible();
  for (const path of ['/organizadores', '/ingresar']) {
    await page.goto(path);
    await expect(code).toBeVisible();
    await expect(page.getByText(SEEDED)).toHaveCount(0);
  }

  await code.fill('000 000');
  await page.getByRole('button', { name: 'Confirmar' }).click();
  await expect(alert(page)).toContainText('El código no es correcto');
  await sayAgain(page, async () => {
    await code.fill('000 001');
    await page.getByRole('button', { name: 'Confirmar' }).click();
  });
  await code.fill(`${CODE.slice(0, 3)} ${CODE.slice(3)}`);
  await page.getByRole('button', { name: 'Confirmar' }).click();
  await expect(currentActor(page)).toHaveText(CARMEN.label);
});

test('signing in goes on when an answer gets lost, with the password and with the code', async ({ page }) => {
  const cut = () => page.route('**/ingresar**', (route) => (route.request().method() === 'POST' ? route.abort() : route.fallback()));
  await page.goto('/ingresar');
  await page.getByLabel('Correo').fill(CARMEN.email);
  await page.getByLabel('Contraseña').fill(PASSWORD);
  await cut();
  await page.getByRole('button', { name: 'Ingresar', exact: true }).click();
  await expect(alert(page)).toContainText('no pudimos confirmar tu ingreso');
  await expect(page.getByLabel('Correo')).toHaveValue(CARMEN.email);

  await page.unrouteAll();
  await page.getByLabel('Contraseña').fill(PASSWORD);
  await page.getByRole('button', { name: 'Ingresar', exact: true }).click();
  const code = page.getByLabel('Código', { exact: true });
  await code.fill(CODE);
  await cut();
  await page.getByRole('button', { name: 'Confirmar' }).click();
  await expect(alert(page)).toContainText('no pudimos confirmar el código');

  await page.unrouteAll();
  await code.fill(CODE);
  await page.getByRole('button', { name: 'Confirmar' }).click();
  await expect(currentActor(page)).toHaveText(CARMEN.label);
});

test('no script of the page can read the session', async ({ page }) => {
  await actAs(page, ELENA);
  await page.getByRole('button', { name: 'Salir' }).click();
  await signIn(page, ELENA);

  const session = (await page.context().cookies()).filter(({ name }) => name.startsWith('libox_'));
  expect(session.map(({ name, httpOnly, sameSite }) => ({ name, httpOnly, sameSite }))).toEqual([
    { name: 'libox_access', httpOnly: true, sameSite: 'Lax' },
    { name: 'libox_refresh', httpOnly: true, sameSite: 'Lax' },
  ]);
  expect(await page.evaluate(() => document.cookie)).not.toContain('libox_');
  const html = await page.content();
  for (const { value } of session) expect(html).not.toContain(value);
});

test('a session goes on by itself, in a page and in a form', async ({ page }) => {
  await actAs(page, JORGE);
  await openOrganizer(page);
  await outlive(page);
  await page.reload();
  await expect(currentActor(page)).toHaveText(JORGE.label);
  expect((await accessOf(page))?.value).not.toBe('over');

  const activation = page.getByRole('form', { name: 'Activar organizador' });
  await activation.getByLabel('Motivo').fill(TOO_SHORT);
  await outlive(page);
  // The browser has the same tokens the second time: the answer to a form brings it no others.
  for (const time of ['once', 'twice']) {
    await activation.getByRole('button').click();
    // The answer is the one of the service, and not that the session is over.
    await expect(alert(page), time).toContainText(REFUSED);
    await expect(activation.getByLabel('Motivo'), time).toHaveValue(TOO_SHORT);
  }
  await page.reload();
  await expect(currentActor(page)).toHaveText(JORGE.label);
  expect((await accessOf(page))?.value).not.toBe('over');
});

test('what was typed is not lost when the session ends by itself, nor when it is of somebody else', async ({ page }) => {
  await actAs(page, JORGE);
  await openOrganizer(page);
  const reason = page.getByRole('form', { name: 'Activar organizador' }).getByLabel('Motivo');
  const send = page.getByRole('button', { name: 'Activar organizador' });
  const typed = 'Un motivo largo de escribir';

  await test.step('it is of somebody else, and it has to be renewed', async () => {
    await signInElsewhere(page, CARMEN);
    // What the page reads in advance would renew it before the form does.
    await page.waitForLoadState('networkidle');
    await reason.fill(typed);
    await outlive(page);
    await send.click();
    await expect(alert(page)).toContainText(`ahora actúa ${CARMEN.name}`);
    await expect(reason).toHaveValue(typed);
  });

  await test.step('it is over, and the browser does not know yet', async () => {
    await signInElsewhere(page, JORGE);
    await page.reload();
    await page.waitForLoadState('networkidle');
    await reason.fill(typed);
    const { value } = (await accessOf(page))!;
    expect((await api(page, 'post', '/sessions/revoke', value, { scope: 'CURRENT' })).status()).toBe(200);
    await outlive(page);
    await send.click();
    await expect(alert(page)).toContainText('Tu sesión venció');
    await expect(reason).toHaveValue(typed);
    await expect(page).toHaveURL(/\/organizadores\/[^/]+$/);
  });
});

test('signing in from a form that was open closes the session that there was', async ({ page }) => {
  await page.goto('/ingresar');
  await signInElsewhere(page, ELENA);
  const { value } = (await accessOf(page))!;
  await signIn(page, LUIS);
  await expect(currentActor(page)).toHaveText(LUIS.label);
  expect((await api(page, 'get', '/session', value)).status()).toBe(401);
});

test('leaving in one tab leaves in all of them, and what was typed in another is not lost', async ({ page }) => {
  await actAs(page, JORGE);
  await openOrganizer(page);
  const reason = page.getByRole('form', { name: 'Activar organizador' }).getByLabel('Motivo');
  await reason.fill(TOO_SHORT);
  const before = await accessOf(page);

  const other = await page.context().newPage();
  await other.goto('/organizadores');
  await other.getByRole('button', { name: 'Salir' }).click();
  await expect(signInForm(other)).toBeVisible();

  const send = page.getByRole('button', { name: 'Activar organizador' });
  await send.click();
  await expect(alert(page)).toContainText('Tu sesión venció');
  await expect(reason).toHaveValue(TOO_SHORT);

  await test.step('the token that was in use is of no use any more', async () => {
    expect((await api(page, 'get', '/session', before!.value)).status()).toBe(401);
  });

  await test.step('it is sent after signing in in another tab', async () => {
    const [door] = await Promise.all([page.waitForEvent('popup'), alert(page).getByRole('link', { name: 'Ingresar' }).click()]);
    await signIn(door, JORGE);
    await send.click();
    await expect(alert(page)).toContainText(REFUSED);
    await expect(reason).toHaveValue(TOO_SHORT);
  });

  await test.step('and with another account it is not', async () => {
    await signInElsewhere(page, CARMEN);
    await send.click();
    await expect(alert(page)).toContainText(`ahora actúa ${CARMEN.name}`);
  });
});
