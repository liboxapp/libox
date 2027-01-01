import { randomUUID } from 'node:crypto';
import { expect, test, type APIRequestContext, type Page } from '@playwright/test';
import { queryAsOwner, setMarket } from './database';
import { expectToBeToldAgain } from './notices';
import { actAs, bearerOf, CARMEN, ELENA, HUGO, JORGE, JULIA, NADIA, PATRICIA, switchTo, TOMAS, type Person } from './people';

// Tomás signs up here, so that no other scenario depends on this one. See local/fixtures.json.
const ORGANIZER = 'Rifas Tomás';

let organizer: string;

test.describe.configure({ mode: 'serial' });

const poster = (request: APIRequestContext) => async (actor: string, path: string, data: object = {}) => {
  const response = await request.post(`${process.env.LIBOX_E2E_API_URL}/api/v2${path}`, {
    data, headers: { Authorization: await bearerOf(actor), 'X-Trace-Id': randomUUID() },
  });
  expect(response.ok(), `${path}: ${await response.text()}`).toBe(true);
  return response.json();
};

test.beforeAll(async ({ request }) => {
  const post = poster(request);
  await post(TOMAS.id, '/local/identity-verifications', { result: 'PASS' });
  organizer = (await post(TOMAS.id, '/clients', { kind: 'NATURAL', display_name: ORGANIZER, market: 'PE' })).client_id;
  await post(TOMAS.id, `/clients/${organizer}/kyb`);
});

async function openAs(page: Page, person: Person) {
  await actAs(page, person);
  await page.goto('/organizadores');
  await page.getByRole('link', { name: ORGANIZER }).click();
  await expect(page.getByRole('heading', { name: ORGANIZER, level: 1 })).toBeVisible();
}

test('an organizer that is not active yet is offered no raffle', async ({ page }) => {
  await openAs(page, TOMAS);
  await expect(page.getByRole('link', { name: 'Crear sorteo' })).toHaveCount(0);

  await page.goto(`/organizadores/${organizer}/sorteos/nuevo`);
  await expect(page.getByText('todavía no está activo')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Crear sorteo' })).toHaveCount(0);
});

test('an active organizer creates a raffle and sees its accounts', async ({ page, request }) => {
  for (const [actor, path, data] of [
    [CARMEN.id, 'kyb/decisions', { outcome: 'APPROVED', reason: 'Expediente completo y revisado', expires_on: `${new Date().getFullYear() + 1}-12-01` }],
    [JORGE.id, 'activation', { reason: 'Organizador revisado, se activa' }],
  ] as const) {
    const response = await request.post(`${process.env.LIBOX_E2E_API_URL}/api/v2/clients/${organizer}/${path}`, {
      data, headers: { Authorization: await bearerOf(actor) },
    });
    expect(response.ok()).toBe(true);
  }

  await openAs(page, TOMAS);
  await page.getByRole('link', { name: 'Crear sorteo' }).click();
  await expect(page.getByText('Hoy solo se aprueban premios de hasta S/ 1,000')).toBeVisible();

  const create = page.getByRole('button', { name: 'Crear sorteo' });
  const alert = page.getByRole('main').getByRole('alert');
  const problemOf = (label: string) => expect(page.getByLabel(label)).toHaveAccessibleDescription(/^(?:Escribe|Con un premio)/);
  // All that is missing is said at once, each next to its field, and it goes on from the first.
  await create.click();
  await expect(alert).toHaveText('No se envió: hay 5 campos por corregir.');
  for (const label of ['Nombre del premio', 'Valor del premio', 'Título del sorteo', 'Lo que quieres recibir', 'Precio del boleto']) await problemOf(label);
  await expect(page.locator('main [aria-invalid]')).toHaveCount(5);
  await expect(page.getByLabel('Nombre del premio')).toBeFocused();

  await page.getByLabel('Nombre del premio').fill('Bicicleta urbana');
  await page.getByLabel('Valor del premio').fill('1.000');
  await page.getByLabel('Título del sorteo').fill('Sorteo de la bici de Tomás');
  await page.getByLabel('Lo que quieres recibir').fill('800');
  await page.getByLabel('Precio del boleto').fill('30');
  await page.getByLabel('¿Ya tienes el premio?').selectOption({ label: 'No, lo consigo después' });
  await page.getByLabel('Si nadie reclama el premio').selectOption({ label: 'Se sortea otra vez' });
  await create.click();

  // An amount that can be read in two ways is asked again, and nothing that was typed is lost.
  await expect(alert).toContainText('con punto para los céntimos');
  await problemOf('Valor del premio');
  await expect(page.getByLabel('Valor del premio')).toBeFocused();
  await expect(page.locator('main [aria-invalid]')).toHaveCount(1);
  await expect(page.getByLabel('Título del sorteo')).toHaveValue('Sorteo de la bici de Tomás');
  await expect(page.getByLabel('¿Ya tienes el premio?')).toHaveValue('PRODUCIBLE');
  await expect(page.getByLabel('Si nadie reclama el premio')).toHaveValue('REDRAW');
  // Nobody could approve this one, and it would be left in its valuation.
  await page.getByLabel('Valor del premio').fill('1,000.01');
  await create.click();
  await expect(alert).toContainText('más de S/ 1,000');
  await expect(page.getByLabel('Valor del premio')).toHaveValue('1,000.01');
  await page.getByLabel('Valor del premio').fill('500');

  // A date that is half written is not sent as if it were empty, and what there is of it stays.
  const ends = page.getByLabel('Fin de la venta');
  const before = await ends.inputValue();
  await ends.focus();
  for (const key of ['Tab', 'Tab', 'Backspace']) await page.keyboard.press(key);
  const isHalf = () => ends.evaluate((input: HTMLInputElement) => input.validity.badInput);
  expect(await isHalf()).toBe(true);
  await create.click();
  await expect(ends).toBeFocused();
  expect(await isHalf()).toBe(true);
  await ends.fill(before);
  await create.click();

  await expect(page.getByRole('heading', { name: 'Sorteo de la bici de Tomás', level: 1 })).toBeVisible();
  await expect(page.getByTestId('raffle-status')).toHaveText('Borrador');
  const code = await page.getByTestId('raffle-code').textContent();
  expect(code).toMatch(/^LBX-\d{6}-[A-Z0-9]{5}$/);
  await expect(page.getByTestId('raffle-accounts')).toHaveText(
    'Recaudación que hace faltaS/ 1,000.00Comisión de LiboxS/ 200.00Con esa recaudación, recibe el organizadorS/ 800.00',
  );
  await expect(page.getByText('Si se vende menos, recibe menos.')).toBeVisible();
  // 34 tickets of S/ 30 are more than the S/ 1,000 it takes: the accounts are not those of selling them all.
  await expect(page.getByTestId('raffle-tickets')).toHaveText('34');
  await expect(page.getByText('todos los boletos')).toHaveCount(0);

  const kept = queryAsOwner<Record<string, unknown>>(`SELECT r.id, p.id AS prize_id, r.status, r.slug, r.title, r.client_id, p.title AS prize,
      p.declared_value, p.regime, r.unclaimed_route FROM raffles r JOIN prizes p ON p.raffle_id = r.id WHERE r.raffle_code = '${code}'`);
  await expect(page).toHaveURL(new RegExp(`/organizadores/sorteos/${kept[0].id}$`));
  expect(kept).toEqual([{
    id: kept[0].id, prize_id: kept[0].prize_id, regime: 'PRODUCIBLE', unclaimed_route: 'REDRAW',
    status: 'DRAFT', slug: 'sorteo-de-la-bici-de-tomas', title: 'Sorteo de la bici de Tomás', client_id: organizer,
    prize: 'Bicicleta urbana', declared_value: 50000,
  }]);
});

test('the staff is not offered to create the raffle of an organizer', async ({ page }) => {
  await openAs(page, JORGE);
  await expect(page.getByTestId('client-status')).toHaveText('Activo');
  await expect(page.getByRole('link', { name: 'Crear sorteo' })).toHaveCount(0);

  await page.goto(`/organizadores/${organizer}/sorteos/nuevo`);
  await expect(page.getByText('El sorteo lo crea el titular')).toBeVisible();
});

// --- the path of a raffle -------------------------------------------------------------------

const TERMS = 'Bases del sorteo.\nEl premio se entrega en Lima.  \n';

/** The part of the page where one step is taken. */
const form = (page: Page, name: string) => page.getByRole('form', { name });
const status = (page: Page) => page.getByTestId('raffle-status');

async function createRaffle(page: Page, title: string) {
  await openAs(page, TOMAS);
  await page.getByRole('link', { name: 'Crear sorteo' }).click();
  await page.getByLabel('Nombre del premio').fill('Bicicleta urbana');
  await page.getByLabel('Valor del premio').fill('500');
  await page.getByLabel('Título del sorteo').fill(title);
  await page.getByLabel('Lo que quieres recibir').fill('800');
  await page.getByLabel('Precio del boleto').fill('10');
  await page.getByLabel('Descripción del premio').fill('Nueva, en su caja');
  await page.getByRole('button', { name: 'Crear sorteo' }).click();
  await expect(page.getByRole('heading', { name: title, level: 1 })).toBeVisible();
  return page.url().split('/').at(-1) as string;
}

async function prepare(page: Page) {
  await form(page, 'Bases').getByLabel('Bases del sorteo').fill(TERMS);
  await page.getByRole('button', { name: 'Guardar bases' }).click();
  await page.getByLabel(/Acepto la declaración jurada/).check();
  await page.getByRole('button', { name: 'Aceptar declaración' }).click();
}

async function addPrice(page: Page, shop: string, price: string) {
  const prices = form(page, 'Añadir un precio');
  await prices.getByLabel('Comercio').fill(shop);
  await prices.getByLabel('Página del producto').fill(`https://${shop.replace(' ', '-').toLowerCase()}.test/bici`);
  await prices.getByLabel('Precio').fill(price);
  await prices.getByRole('button', { name: 'Añadir precio' }).click();
}

/** What the page sends next is done, and its answer never gets to the browser. `skip` lets some through first. */
async function loseNextAnswer(page: Page, skip = 0) {
  let left = skip;
  await page.route('**/organizadores/**', async (route) => {
    if (left < 0 || route.request().method() !== 'POST') return route.fallback();
    left -= 1;
    if (left >= 0) return route.fallback();
    await route.fetch();
    await route.abort();
  });
}

/** What the page sends next never gets there. */
async function dropNextRequest(page: Page) {
  let dropped = false;
  await page.route('**/organizadores/**', async (route) => {
    if (dropped || route.request().method() !== 'POST') return route.fallback();
    dropped = true;
    await route.abort();
  });
}

/** The tab is closed while the page waits. What it sent is done, and whoever goes on does it in another tab. */
async function closeBeforeTheAnswer(page: Page, send: () => Promise<void>) {
  let isDone = () => {};
  const done = new Promise<void>((resolve) => {
    isDone = resolve;
  });
  let held = false;
  await page.route('**/organizadores/**', async (route) => {
    if (held || route.request().method() !== 'POST') return route.fallback();
    held = true;
    await route.fetch();
    isDone();
  });
  const url = page.url();
  await send();
  await done;
  const other = await page.context().newPage();
  await page.close();
  await other.goto(url);
  return other;
}

/** What the page sends next waits until it is let go. */
async function holdNextAnswer(page: Page) {
  let letGo = () => {};
  const free = new Promise<void>((resolve) => {
    letGo = resolve;
  });
  let held = false;
  await page.route('**/organizadores/**', async (route) => {
    if (held || route.request().method() !== 'POST') return route.fallback();
    held = true;
    await free;
    await route.fallback();
  });
  return letGo;
}

test('a raffle goes on screen from its draft to the first paid ticket', async ({ page: first, browser }) => {
  let page = first;
  const raffle = await createRaffle(page, 'Sorteo de punta a punta');

  await test.step('nobody finds a draft, not even by its address', async () => {
    const visitor = await (await browser.newContext()).newPage();
    await visitor.goto('/');
    await expect(visitor.getByRole('heading', { name: 'Sorteos a la venta' })).toBeVisible();
    await expect(visitor.getByText('Sorteo de punta a punta')).toHaveCount(0);
    for (const ref of ['sorteo-de-punta-a-punta', raffle]) {
      expect((await visitor.goto(`/sorteos/${ref}`))?.status()).toBe(404);
    }
    await visitor.context().close();
  });

  await test.step('the owner writes the terms, changes them, signs and sends', async () => {
    await form(page, 'Bases').getByLabel('Bases del sorteo').fill('Un primer texto');
    await page.getByRole('button', { name: 'Guardar bases' }).click();
    await expect(page.getByText('Guardaste las bases.')).toBeVisible();
    await page.getByText('Cambiar las bases').click();
    await form(page, 'Bases').getByLabel('Bases del sorteo').fill(TERMS);
    await loseNextAnswer(page);
    await page.getByRole('button', { name: 'Guardar cambios' }).click();
    // The answer was lost, and the page finds out by itself that the database has the new text.
    await expect(page.getByRole('status')).toContainText('ya consta como hecho');
    await page.getByText('Cambiar las bases').click();
    await expect(form(page, 'Bases').getByLabel('Bases del sorteo')).toHaveValue(TERMS);
    const unchanged = page.getByRole('button', { name: 'Guardar cambios' });
    const letTermsGo = await holdNextAnswer(page);
    await unchanged.click();
    await expect(unchanged).toBeDisabled();
    await expect(unchanged).toBeFocused();
    letTermsGo();
    await expect(page.getByText('Guardaste las bases.')).toBeVisible();

    await page.getByRole('button', { name: 'Aceptar declaración' }).click();
    await expect(form(page, 'Declaración jurada').getByRole('alert')).toContainText('Marca la casilla');
    await page.getByLabel(/Acepto la declaración jurada/).check();
    await page.getByRole('button', { name: 'Aceptar declaración' }).click();
    await page.getByRole('button', { name: 'Enviar a revisión' }).click();
    await expect(status(page)).toHaveText('En valoración');
    await expect(page.getByText('Cambiar las bases')).toHaveCount(0);
  });

  await test.step('it goes on in another tab, from the list of the organizer', async () => {
    const other = await page.context().newPage();
    await page.close();
    page = other;
    await openAs(page, TOMAS);
    await page.getByRole('link', { name: 'Sorteo de punta a punta' }).click();
    await expect(status(page)).toHaveText('En valoración');
    await page.getByText('Leer las bases').click();
    await expect(page.getByRole('region', { name: 'Bases del sorteo' })).toContainText('El premio se entrega en Lima.');
  });

  await test.step('the valuator brings two prices and approves the value', async () => {
    await expect(page.getByText('Le toca a Valoración.')).toBeVisible();
    await switchTo(page, PATRICIA);
    await expect(page.getByText('Bicicleta urbana')).toBeVisible();
    await expect(page.getByText('Nueva, en su caja')).toBeVisible();
    await addPrice(page, 'Comercio Uno', '500');
    await expect(page.getByRole('list', { name: 'Precios encontrados' })).toContainText(/^Comercio UnoVisto el \d\d\/\d\d\/\d{4}S\/ 500\.00$/);
    await expect(form(page, 'Aprobar el valor')).toHaveCount(0);
    await loseNextAnswer(page);
    await addPrice(page, 'Comercio Dos', '500');
    // The answer was lost, and the price is there: nothing is asked for again.
    await expect(page.getByRole('status')).toContainText('ya consta como hecho');
    await expect(page.getByRole('list', { name: 'Precios encontrados' }).getByRole('listitem')).toHaveCount(2);

    const decision = form(page, 'Aprobar el valor');
    await expect(decision.getByLabel('Valor aprobado')).toHaveValue('500.00');
    await decision.getByLabel('Motivo').fill('Precio contrastado en dos comercios');
    await decision.getByLabel('Valor aprobado').fill('400');
    await decision.getByRole('button').click();
    await expect(decision.getByRole('alert')).toContainText('Es menos de lo declarado');
    await expect(decision.getByLabel('Motivo')).toHaveValue('Precio contrastado en dos comercios');
    // The tick is for that amount, and not for a lower one.
    await decision.getByLabel(/apruebo por S\/ 400/).check();
    await decision.getByLabel('Valor aprobado').fill('40');
    await decision.getByRole('button').click();
    await expect(decision.getByLabel(/apruebo por S\/ 40,/)).not.toBeChecked();
    await decision.getByLabel('Valor aprobado').fill('500');
    page = await closeBeforeTheAnswer(page, () => decision.getByRole('button').click());
    await expect(form(page, 'Pasar a revisión legal')).toContainText('El valor está aprobado en S/ 500.00');
    await page.getByRole('button', { name: 'Pasar a revisión legal' }).click();
    await expect(status(page)).toHaveText('En revisión legal');
  });

  await test.step('Legal lets it through and Moderation publishes it', async () => {
    await switchTo(page, HUGO);
    await expect(page.getByRole('region', { name: 'Bases del sorteo' })).toContainText('El premio se entrega en Lima.');
    await page.getByRole('button', { name: 'Dar por pasada' }).click();
    await switchTo(page, NADIA);
    await expect(form(page, 'Publicación')).toContainText('63 boletos, S/ 625.00');
    await page.getByRole('button', { name: 'Publicar sorteo' }).click();
    await expect(status(page)).toHaveText('A la venta');
    await expect(page.getByRole('list', { name: 'Camino del sorteo' }).getByText('Hecho')).toHaveCount(7);
  });

  await test.step('those who manage it see how the sale goes, and are not let in to buy', async () => {
    for (const person of [TOMAS, NADIA]) {
      await actAs(page, person);
      await expect(page.getByRole('region', { name: 'Venta' })).toContainText(/0 de 100 boletos vendidos.*La venta cierra el/);
      await expect(page.getByRole('link', { name: 'Comprar boletos' })).toHaveCount(0);
    }
    await page.getByRole('link', { name: 'Ver la página pública' }).click();
    await page.getByRole('link', { name: 'Comprar boletos' }).click();
    await expect(page.getByText('El personal de Libox no puede comprar boletos.')).toBeVisible();
    await switchTo(page, TOMAS);
    await expect(page.getByText('No puedes comprar boletos de tu propio sorteo.')).toBeVisible();
    await switchTo(page, ELENA);
  });

  const pay = (amount: string) => page.getByRole('button', { name: `Pagar ${amount}` });

  await test.step('the buyer proves who she is, accepts the documents and reserves', async () => {
    await page.getByLabel('Resultado de la verificación').selectOption({ label: 'Pasa' });
    await loseNextAnswer(page);
    await page.getByRole('button', { name: 'Registrar verificación' }).click();
    // The page finds out by itself that it was done.
    await expect(page.getByText('Tu identidad quedó verificada.')).toBeVisible();
    await page.unrouteAll();
    await page.getByRole('button', { name: 'Aceptar documento' }).click();
    await expect(form(page, 'Documentos').getByRole('alert')).toContainText('Marca la casilla');
    await page.getByLabel(/^Acepto «Reglamento/).check();
    await page.getByRole('button', { name: 'Aceptar documento' }).click();
    await page.getByLabel('¿Cuántos boletos?').fill('90');
    await page.getByRole('button', { name: 'Reservar boletos' }).click();
    await expect(form(page, 'Boletos').getByRole('alert')).toContainText('máximo por persona');
    await page.getByLabel('¿Cuántos boletos?').fill('2');
  });

  const old = await page.context().newPage();
  await old.goto(page.url());
  await old.getByLabel('¿Cuántos boletos?').fill('3');

  await test.step('the tab is closed after reserving, and the purchase goes on in another', async () => {
    page = await closeBeforeTheAnswer(page, () => page.getByRole('button', { name: 'Reservar boletos' }).click());
    await expect(form(page, 'Pago')).toContainText('2 boletos, S/ 20.00');
    await expect(form(page, 'Pago')).toContainText('Reservados hasta las');
    await expect(page.getByRole('button', { name: 'Reservar boletos' })).toHaveCount(0);
  });

  await test.step('a page that was open since before does not make a second purchase', async () => {
    await old.getByRole('button', { name: 'Reservar boletos' }).click();
    await expect(old.getByText('Ya tienes otra compra en este sorteo')).toBeVisible();
    await expect(form(old, 'Pago')).toContainText('2 boletos, S/ 20.00');
    await old.close();
  });

  await test.step('the answer to the payment is lost, and the page finds out that it was charged', async () => {
    await loseNextAnswer(page);
    await pay('S/ 20.00').click();
    await expect(page.getByTestId('bought-tickets')).toHaveText('2');
    await expect(page.getByRole('status')).toContainText('Pago recibido');
    await expect(page.getByRole('list', { name: 'Tus números' }).getByRole('listitem')).toHaveText(['1', '2']);
  });

  expect(queryAsOwner(`SELECT r.status, r.tickets_issued, t.content, t.frozen_at IS NOT NULL AS frozen,
      (SELECT count(DISTINCT trace_id) FROM state_transitions s WHERE s.entity_type = 'raffle' AND s.entity_id = r.id) AS traces
      FROM raffles r JOIN raffle_terms t ON t.raffle_id = r.id WHERE r.id = '${raffle}'`))
    .toEqual([{ status: 'ACTIVE', tickets_issued: 2, content: TERMS, frozen: true, traces: 1 }]);
  expect(queryAsOwner(`SELECT o.status, o.quantity, p.status AS payment, p.amount FROM orders o JOIN payments p ON p.order_id = o.id
      WHERE o.raffle_id = '${raffle}'`)).toEqual([{ status: 'PAID', quantity: 2, payment: 'APPROVED', amount: 2000 }]);

  const buying = `/organizadores/sorteos/${raffle}/comprar`;

  await test.step('what was bought is there in any tab, and the management of the raffle is not for the buyer', async () => {
    const other = await page.context().newPage();
    await other.goto(`/organizadores/sorteos/${raffle}`);
    await expect(other.getByRole('heading', { name: 'No encontramos este sorteo' })).toBeVisible();
    await other.goto(buying);
    await expect(other.getByTestId('bought-tickets')).toHaveText('2');
    await other.getByRole('link', { name: 'Ver mis boletos' }).click();
    await expect(other.getByRole('heading', { name: 'Mis boletos', level: 1 })).toBeVisible();
    const held = other.getByRole('region', { name: 'Sorteo de punta a punta' });
    await expect(held.getByTestId('tickets-in-force')).toHaveText('2');
    await expect(held.getByRole('list', { name: 'Tus números' }).getByRole('listitem')).toHaveText(['1', '2']);
    await other.close();
  });

  await test.step('nobody else sees what she bought', async () => {
    await actAs(page, JULIA);
    await expect(page.getByRole('list', { name: 'Camino de la compra' })).toBeVisible();
    await expect(page.getByTestId('bought-tickets')).toHaveCount(0);
    await page.goto('/organizadores/boletos');
    await expect(page.getByText('Todavía no tienes boletos.')).toBeVisible();
    await actAs(page, ELENA);
    await expect(page.getByTestId('tickets-in-force')).toHaveText('2');
  });

  await test.step('anybody finds it in the home page, and its page leads to the purchase', async () => {
    const [{ slug }] = queryAsOwner<{ slug: string }>(`SELECT slug FROM raffles WHERE id = '${raffle}'`);
    const visitor = await (await browser.newContext()).newPage();
    await visitor.goto('/');
    const ticket = visitor.getByRole('listitem').filter({ hasText: 'Sorteo de punta a punta' });
    await expect(ticket).toContainText('2 de 100 boletos vendidos');
    await expect(ticket).toContainText('Lo organiza Rifas Tomás');
    await ticket.getByRole('link').click();
    await expect(visitor).toHaveURL(new RegExp(`/sorteos/${slug}$`));
    await expect(visitor.getByTestId('raffle-status')).toHaveText('A la venta');
    await expect(visitor.getByRole('region', { name: 'Bases del sorteo' })).toContainText('El premio se entrega en Lima.');
    await expect(visitor.getByText('Lo organiza Rifas Tomás')).toBeVisible();
    await visitor.getByRole('link', { name: 'Comprar boletos' }).click();
    // Buying asks to sign in first, and comes back to it.
    await expect(visitor).toHaveURL(`/ingresar?volver=${encodeURIComponent(buying)}`);
    await visitor.context().close();
    await page.goto(buying);
    await expect(page.getByText('Premio: Bicicleta urbana')).toBeVisible();
    await expect(page.getByText(/no vende boletos ahora|no se venden boletos/)).toHaveCount(0);
  });

  await test.step('an order that did not get there is asked for again, and is only one', async () => {
    await page.getByRole('button', { name: 'Comprar más boletos' }).click();
    await expect(form(page, 'Boletos').getByText(/^Cada boleto cuesta/)).toBeFocused();
    await page.getByLabel('¿Cuántos boletos?').fill('3');
    await dropNextRequest(page);
    await page.getByRole('button', { name: 'Reservar boletos' }).click();
    await expect(form(page, 'Boletos').getByRole('alert')).toContainText('puede que ya esté hecho');
    // Another number of tickets would be another order.
    await expect(page.getByLabel('¿Cuántos boletos?')).toHaveCount(0);
    await page.reload();
    await expect(form(page, 'Boletos').getByRole('alert')).toContainText('puede que ya esté hecho');
    const samePurchase = page.getByRole('button', { name: 'Enviar la misma compra' });
    const letPurchaseGo = await holdNextAnswer(page);
    await samePurchase.click();
    await expect(samePurchase).toBeDisabled();
    await expect(page.getByLabel('¿Cuántos boletos?')).toHaveCount(0);
    letPurchaseGo();
    await expect(pay('S/ 30.00')).toBeVisible();
    await pay('S/ 30.00').click();
    await expect(page.getByTestId('bought-tickets')).toHaveText('3');
  });

  await test.step('an order whose answer is lost is found by the page, with the trace that it was sent with', async () => {
    await page.getByRole('button', { name: 'Comprar más boletos' }).click();
    await page.getByLabel('¿Cuántos boletos?').fill('4');
    await loseNextAnswer(page);
    await page.getByRole('button', { name: 'Reservar boletos' }).click();
    await expect(pay('S/ 40.00')).toBeVisible();
    await expect(page.getByRole('status')).toContainText('Reservaste tus boletos');
    expect(queryAsOwner(`SELECT quantity, count(*) AS orders FROM orders WHERE raffle_id = '${raffle}' GROUP BY quantity ORDER BY quantity`))
      .toEqual([{ quantity: 2, orders: 1 }, { quantity: 3, orders: 1 }, { quantity: 4, orders: 1 }]);
  });

  await test.step('nobody pays while the market is suspended, and money that comes in without tickets is said as it is', async () => {
    const [{ id: order }] = queryAsOwner<{ id: string }>(`SELECT id FROM orders WHERE raffle_id = '${raffle}' AND quantity = 4`);
    const post = poster(page.request);
    const { provider_reference } = await post(ELENA.id, `/local/orders/${order}/payments`);
    await page.reload();
    await expect(form(page, 'Pago')).toContainText('El cobro ya se abrió');
    setMarket('SUSPENDED_L1');
    try {
      await pay('S/ 40.00').click();
      await expect(page.getByRole('main').getByRole('alert')).toContainText('Pagarlo ahora no daría los boletos');
      await expect(page.getByRole('button', { name: /^(Pagar|Reservar)/ })).toHaveCount(0);
      await expect(page.getByText('Por ahora no se venden boletos en ningún sorteo de Libox.')).toBeVisible();
      expect(queryAsOwner(`SELECT count(*) AS charged FROM payments WHERE order_id = '${order}' AND status = 'APPROVED'`)).toEqual([{ charged: 0 }]);
      // The provider had already charged it.
      await post(ELENA.id, '/local/payment-approvals', { provider_reference, amount: { amount: '4000', currency: 'PEN' } });
    } finally {
      setMarket('ACTIVE');
    }
    expect(queryAsOwner(`SELECT status FROM payments WHERE order_id = '${order}'`)).toEqual([{ status: 'APPROVED' }]);
    const other = await page.context().newPage();
    await page.close();
    page = other;
    await page.goto(buying);
    await expect(page.getByRole('main').getByRole('alert')).toContainText('No pagues otra vez');
    await expect(page.getByText(order)).toBeVisible();
    await expect(page.getByRole('button', { name: /^(Pagar|Reservar|Comprar)/ })).toHaveCount(0);
  });

  await test.step('a raffle that is not published is nobody\'s to buy', async () => {
    const draft = await createRaffle(page, 'Sorteo sin publicar');
    await actAs(page, ELENA);
    await page.goto(`/organizadores/sorteos/${draft}/comprar`);
    await expect(page.getByRole('heading', { name: 'No encontramos este sorteo' })).toBeVisible();
  });
});

test('a raffle whose sending got no answer goes on, and a prize over the limit stops it', async ({ page, request }) => {
  // The form does not take such a prize, and the service does.
  const { raffle_id: raffle } = await poster(request)(TOMAS.id, '/raffles', {
    client_id: organizer, title: 'Sorteo de una laptop', slug: 'sorteo-de-una-laptop', unclaimed_route: 'CANCEL',
    target_net: { amount: '200000', currency: 'PEN' }, ticket_price: { amount: '1000', currency: 'PEN' },
    ends_at: new Date(Date.now() + 10 * 86_400_000).toISOString(),
    prize: { category: 'P_A', regime: 'EXISTENTE', title: 'Laptop', description: '', declared_value: { amount: '150000', currency: 'PEN' } },
  });
  await openAs(page, TOMAS);
  await page.getByRole('link', { name: 'Sorteo de una laptop' }).click();
  await prepare(page);
  await loseNextAnswer(page);
  await page.getByRole('button', { name: 'Enviar a revisión' }).click();
  await expect(page.getByRole('status')).toContainText('ya consta como hecho');
  await expect(status(page)).toHaveText('En valoración');
  expect(queryAsOwner(`SELECT count(*) AS sent FROM state_transitions WHERE entity_type = 'raffle' AND entity_id = '${raffle}'
      AND to_state = 'PENDING_VALUATION'`)).toEqual([{ sent: 1 }]);

  await actAs(page, PATRICIA);
  await addPrice(page, 'Comercio Uno', '1500');
  await expect(page.getByRole('main').getByRole('alert')).toContainText('Hay que crear otro sorteo');
  await expect(form(page, 'Añadir un precio')).toHaveCount(0);

  // Whoever opens it later finds the same.
  await page.getByRole('link', { name: 'Sorteos del organizador' }).click();
  await page.getByRole('link', { name: 'Sorteo de una laptop' }).click();
  await expect(page.getByRole('main').getByRole('alert')).toContainText('Hay que crear otro sorteo');
});

test('what changes in one tab is not lost nor hidden in another', async ({ page, request }) => {
  const raffle = await createRaffle(page, 'Sorteo en dos pestañas');
  const url = page.url();
  const other = await page.context().newPage();

  const saveElsewhere = (content: string) =>
    poster(request)(TOMAS.id, `/raffles/${raffle}/terms`, { content, template_version_id: 'a3000000-0000-4000-8000-000000000005' });
  const written = form(page, 'Bases').getByLabel('Bases del sorteo');
  const saved = page.getByRole('region', { name: 'Bases del sorteo' });

  const change = page.getByText('Cambiar las bases');
  const alert = page.getByRole('main').getByRole('alert');

  await test.step('the form always starts from the terms that are saved', async () => {
    await written.fill('Texto A');
    await page.getByRole('button', { name: 'Guardar bases' }).click();
    await expect(page.getByText('Guardaste las bases.')).toBeVisible();
    await saveElsewhere('Texto B');
    // Another step reads the page again.
    await page.getByLabel(/Acepto la declaración jurada/).check();
    await page.getByRole('button', { name: 'Aceptar declaración' }).click();
    await expect(page.getByRole('button', { name: 'Enviar a revisión' })).toBeVisible();
    await change.click();
    await expect(written).toHaveValue('Texto B');

    await saveElsewhere('Texto C');
    await page.getByRole('button', { name: 'Enviar a revisión' }).click();
    await expect(alert).toContainText('Las bases cambiaron');
    await expect(saved).toHaveText('Texto C');
    await change.click();
    await expect(written).toHaveValue('Texto C');
  });

  await test.step('the terms that were not seen are not sent, and what was being typed stays', async () => {
    await expect(page.getByText('Tienes cambios sin guardar')).toHaveCount(0);
    await written.fill('Texto a medias');
    await expect(page.getByText('Tienes cambios sin guardar')).toBeVisible();
    await saveElsewhere('Texto nuevo');
    await page.getByRole('button', { name: 'Enviar a revisión' }).click();
    await expect(form(page, 'Envío a revisión').getByRole('alert')).toContainText('Las bases cambiaron');
    await expect(status(page)).toHaveText('Borrador');
    await expect(saved).toHaveText('Texto nuevo');
    await expect(written).toBeVisible();
    await expect(written).toHaveValue('Texto a medias');
  });

  await test.step('without a text they are not sent, and only their field says it', async () => {
    const typed = await written.inputValue();
    await written.fill(' ');
    await page.getByRole('button', { name: 'Guardar cambios' }).click();
    await expect(alert).toHaveText('Escribe las bases del sorteo.');
    await expect(written).toBeFocused();
    await written.fill(typed);
  });

  await test.step('the terms that were not seen are not written over', async () => {
    await saveElsewhere('Texto de otra ventana');
    await page.getByRole('button', { name: 'Guardar cambios' }).click();
    await expect(alert).toContainText('no se guardaron');
    await expect(saved).toHaveText('Texto de otra ventana');
    await expect(written).toHaveValue('Texto a medias');
    await page.getByRole('button', { name: 'Guardar cambios' }).click();
    await expect(page.getByRole('main').getByRole('status')).toContainText('Guardaste las bases');
    await expect(saved).toHaveCount(0);
    await expect(written).toBeHidden();
    await page.getByText('Cambiar las bases').click();
    await expect(written).toHaveValue('Texto a medias');
    await page.getByRole('button', { name: 'Enviar a revisión' }).click();
    await expect(status(page)).toHaveText('En valoración');
  });

  await test.step('a price that is refused comes back with what was typed', async () => {
    await actAs(page, PATRICIA);
    await expect(form(page, 'Añadir un precio')).toBeVisible();
    await other.goto(url);
    await addPrice(other, 'Comercio Uno', '500');
    await expect(other.getByRole('list', { name: 'Precios encontrados' })).toBeVisible();
    const prices = form(page, 'Añadir un precio');
    // Only the service looks for what cannot be seen in a name.
    const unseen = 'Comercio\u200e Dos';
    await prices.getByLabel('Comercio').fill(unseen);
    await prices.getByLabel('Página del producto').fill('https://dos.test/bici');
    await prices.getByLabel('Precio').fill('500');
    await prices.getByRole('button').click();
    await expect(page.getByRole('list', { name: 'Precios encontrados' })).toBeVisible();
    await expect(prices.getByRole('alert')).toBeVisible();
    await expect(prices.getByLabel('Comercio')).toHaveValue(unseen);
    await expect(prices.getByLabel('Página del producto')).toHaveValue('https://dos.test/bici');
    await expect(prices.getByLabel('Precio')).toHaveValue('500');

    // With the second price the page offers the approval, and the form of the prices folds.
    await addPrice(other, 'Comercio Tres', '500');
    await expect(form(other, 'Aprobar el valor')).toBeVisible();
    await prices.getByRole('button').click();
    await expect(form(page, 'Aprobar el valor')).toBeVisible();
    await expect(prices.getByRole('alert')).toBeVisible();
    await expect(prices.getByLabel('Comercio')).toHaveValue(unseen);
  });

  await test.step('whoever cannot read the valuation is not told whose turn it is', async () => {
    await actAs(page, CARMEN);
    await expect(page.getByText('Este paso lo lleva Valoración.')).toBeVisible();
    await expect(page.getByText('Le toca a')).toHaveCount(0);
  });
});

test('what is being typed is compared with the terms it started from, however often the page is read', async ({ page, request }) => {
  const raffle = await createRaffle(page, 'Sorteo releído');
  const post = poster(request);
  const saveElsewhere = (content: string) => post(TOMAS.id, `/raffles/${raffle}/terms`, { content, template_version_id: 'a3000000-0000-4000-8000-000000000005' });
  const written = form(page, 'Bases').getByLabel('Bases del sorteo');
  const alert = page.getByRole('main').getByRole('alert');
  await written.fill('Texto A');
  await page.getByRole('button', { name: 'Guardar bases' }).click();
  await page.getByText('Cambiar las bases').click();
  await written.fill('Texto A corregido');
  await saveElsewhere('Texto B');
  await page.getByLabel(/Acepto la declaración jurada/).check();
  await page.getByRole('button', { name: 'Aceptar declaración' }).click();
  await expect(page.getByRole('button', { name: 'Enviar a revisión' })).toBeVisible();
  await expect(written).toHaveValue('Texto A corregido');
  await page.getByRole('button', { name: 'Guardar cambios' }).click();
  await expect(alert).toContainText('no se guardaron');
  await expect(page.getByRole('region', { name: 'Bases del sorteo' })).toHaveText('Texto B');
  await expect(written).toHaveValue('Texto A corregido');

  await test.step('it is not lost when another tab sends the raffle', async () => {
    await saveElsewhere('Texto C');
    await post(TOMAS.id, `/raffles/${raffle}/submit`);
    await page.getByRole('button', { name: 'Guardar cambios' }).click();
    await expect(alert).toContainText('ya se envió a revisión con otras bases');
    await expect(status(page)).toHaveText('En valoración');
    await expect(page.getByText('Texto A corregido')).toBeVisible();
  });
});

test('an affidavit that is missing can still be accepted after the raffle was sent', async ({ page, request }) => {
  const raffle = await createRaffle(page, 'Sorteo sin declaración');
  const post = poster(request);
  await post(TOMAS.id, `/raffles/${raffle}/terms`, { content: TERMS, template_version_id: 'a3000000-0000-4000-8000-000000000005' });
  await post(TOMAS.id, `/raffles/${raffle}/submit`);
  await page.reload();
  await expect(status(page)).toHaveText('En valoración');
  const step = page.getByRole('listitem').filter({ has: page.getByRole('heading', { name: 'Declaración jurada' }) });
  await expect(step.getByText('En curso')).toBeAttached();
  await page.getByLabel(/Acepto la declaración jurada/).check();
  await page.getByRole('button', { name: 'Aceptar declaración' }).click();
  await expect(step.getByText('Hecho')).toBeAttached();
  await expect(step.getByRole('status')).toContainText('Aceptaste la declaración');
});

test('whoever reviews finds the raffle in their queue, and only while it is theirs', async ({ page, request }) => {
  const TITLE = 'Sorteo para la cola';
  const raffle = await createRaffle(page, TITLE);
  const post = poster(request);
  await post(TOMAS.id, `/raffles/${raffle}/terms`, { content: TERMS, template_version_id: 'a3000000-0000-4000-8000-000000000005' });
  await post(TOMAS.id, `/raffles/${raffle}/submit`);

  const main = page.getByRole('main');
  const toQueue = page.getByRole('link', { name: 'Sorteos por revisar', exact: true });
  const row = main.getByRole('listitem').filter({ hasText: TITLE });
  const act = async (person: Person) => {
    await actAs(page, person);
    await page.goto('/organizadores');
    await expect(page.getByRole('heading', { name: 'Organizadores', level: 1 })).toBeVisible();
  };
  const openQueue = async (person: Person) => {
    await act(person);
    await toQueue.click();
    await expect(page.getByRole('heading', { name: 'Sorteos por revisar', level: 1 })).toBeVisible();
  };

  await test.step('neither the owner nor the staff that reviews nothing has a queue', async () => {
    for (const person of [TOMAS, JORGE]) {
      await act(person);
      await expect(toQueue).toHaveCount(0);
      await page.goto('/organizadores/revision');
      await expect(main.getByRole('alert')).toBeVisible();
      await expect(main.getByText(TITLE)).toHaveCount(0);
      await page.goto(`/organizadores/sorteos/${raffle}`);
      await expect(status(page)).toHaveText('En valoración');
      await expect(toQueue).toHaveCount(0);
    }
  });

  await test.step('Legal sees it from the valuation, and cannot approve the value', async () => {
    await openQueue(HUGO);
    await expect(row).toContainText(new RegExp(`^${TITLE}${ORGANIZER}Espera desde el .+En valoración$`));
    await row.getByRole('link').click();
    await expect(page.getByText('Este paso lo lleva Valoración.')).toBeVisible();
    await expect(main.getByRole('form')).toHaveCount(0);
  });

  await test.step('Valuation takes its two steps, and goes back to a queue without it', async () => {
    await openQueue(PATRICIA);
    await row.getByRole('link').click();
    await addPrice(page, 'Comercio Uno', '500');
    await expect(page.getByRole('list', { name: 'Precios encontrados' })).toContainText('Comercio Uno');
    await addPrice(page, 'Comercio Dos', '500');
    const decision = form(page, 'Aprobar el valor');
    await decision.getByLabel('Motivo').fill('Precio contrastado en dos comercios');
    await decision.getByRole('button').click();
    await page.getByRole('button', { name: 'Pasar a revisión legal' }).click();
    await expect(status(page)).toHaveText('En revisión legal');
    await page.getByRole('link', { name: 'Volver a los sorteos por revisar' }).click();
    await expect(page.getByRole('heading', { name: 'Sorteos por revisar', level: 1 })).toBeVisible();
    await expect(row).toHaveCount(0);
  });

  await test.step('it is in the queue of Legal with its new step', async () => {
    await openQueue(HUGO);
    await expect(row).toContainText('En revisión legal');
  });
});

test('a step that never got there says so, and keeps what was typed', async ({ page }) => {
  await createRaffle(page, 'Sorteo sin respuesta');
  await page.route('**/organizadores/**', (route) => (route.request().method() === 'POST' ? route.abort() : route.fallback()));
  await form(page, 'Bases').getByLabel('Bases del sorteo').fill(TERMS);
  await page.getByRole('button', { name: 'Guardar bases' }).click();
  await expect(form(page, 'Bases').getByRole('alert')).toContainText('puede que ya esté hecho');
  await expect(form(page, 'Bases').getByLabel('Bases del sorteo')).toHaveValue(TERMS);
});

test('a raffle whose creation never got there keeps what was typed, and says so every time', async ({ page }) => {
  const alert = page.getByRole('main').getByRole('alert');
  await openAs(page, TOMAS);
  await page.getByRole('link', { name: 'Crear sorteo' }).click();
  await page.getByLabel('Nombre del premio').fill('Bicicleta urbana');
  await page.route('**/organizadores/**', (route) => (route.request().method() === 'POST' ? route.abort() : route.fallback()));

  const create = page.getByRole('button', { name: 'Crear sorteo' });
  await create.click();
  await expect(alert).toContainText('puede que el sorteo ya exista');
  await expect(page.getByLabel('Nombre del premio')).toHaveValue('Bicicleta urbana');
  await expectToBeToldAgain(alert, () => create.click());
  await expect(page.getByLabel('Nombre del premio')).toHaveValue('Bicicleta urbana');
});

test('the raffles of an organizer come by pages, the last ones first', async ({ page, request }) => {
  for (let index = 1; index <= 21; index += 1) {
    const response = await request.post(`${process.env.LIBOX_E2E_API_URL}/api/v2/raffles`, {
      headers: { Authorization: await bearerOf(TOMAS.id) },
      data: {
        client_id: organizer, title: `Sorteo de la lista ${index}`, slug: `sorteo-de-la-lista-${index}`,
        target_net: { amount: '80000', currency: 'PEN' }, ticket_price: { amount: '1000', currency: 'PEN' }, unclaimed_route: 'CANCEL',
        ends_at: new Date(Date.now() + 10 * 86_400_000).toISOString(),
        prize: { category: 'P_A', regime: 'EXISTENTE', title: 'Bicicleta', description: '', declared_value: { amount: '50000', currency: 'PEN' } },
      },
    });
    expect(response.ok(), await response.text()).toBe(true);
  }

  await openAs(page, TOMAS);
  const raffles = page.getByRole('region', { name: 'Sorteos' }).getByRole('listitem');
  await expect(raffles).toHaveCount(20);
  await expect(raffles.first()).toContainText('Sorteo de la lista 21');
  await expect(raffles.last()).toContainText(/^Sorteo de la lista 2Borrador$/);
  await page.getByRole('link', { name: 'Ver los anteriores' }).click();
  await expect(raffles.first()).toContainText(/^Sorteo de la lista 1Borrador$/);
  await expect(raffles.filter({ hasText: 'Sorteo de punta a punta' })).toContainText('5 de 100 boletos vendidos');
  await page.getByRole('link', { name: 'Ver los más recientes' }).click();
  await expect(raffles.first()).toContainText('Sorteo de la lista 21');

  await page.goto(`/organizadores/${organizer}?sorteos=nada`);
  await expect(page.getByRole('main').getByRole('alert')).toContainText('Vuelve al principio');
  await page.getByRole('link', { name: 'Ver los más recientes' }).click();
  await expect(raffles).toHaveCount(20);
  await page.goto(`/organizadores/${organizer}?sorteos=`);
  await expect(raffles).toHaveCount(20);
});

test('with the text at double size, these pages fit a narrow phone', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 700 });
  const expectToFit = async (heading: string) => {
    await expect(page.getByRole('heading', { name: heading, level: 1 })).toBeVisible();
    const over = await page.evaluate(() => {
      document.documentElement.style.fontSize = '200%';
      return document.documentElement.scrollWidth - document.documentElement.clientWidth;
    });
    expect(over, page.url()).toBe(0);
    // A field that fits is of no use without room for an amount.
    const cramped = await page.locator('main input[type=text]').evaluateAll((fields: HTMLInputElement[]) =>
      fields.filter((field) => {
        const { paddingLeft, paddingRight, fontSize } = getComputedStyle(field);
        return field.offsetWidth && field.offsetWidth - parseFloat(paddingLeft) - parseFloat(paddingRight) < 3 * parseFloat(fontSize);
      }).map(({ name }) => name));
    expect(cramped, page.url()).toEqual([]);
  };

  await page.goto('/');
  await expectToFit('Tu próxima oportunidad.');
  // The header stays on top: taller than this room, it would cover what the page goes to.
  const header = await page.locator('[data-sticky-header]').evaluate((bar) => ({
    height: bar.getBoundingClientRect().height, room: parseFloat(getComputedStyle(document.documentElement).scrollPaddingTop),
  }));
  expect(header.height).toBeLessThanOrEqual(header.room);
  await page.goto('/sorteos/sorteo-de-punta-a-punta');
  await expectToFit('Sorteo de punta a punta');

  await page.goto('/ingresar');
  await expectToFit('Ingresa a Libox');

  await openAs(page, TOMAS);
  await expectToFit(ORGANIZER);
  await page.goto(`/organizadores/${organizer}/sorteos/nuevo`);
  await expectToFit('Crear sorteo');
  for (const label of ['Fin de la venta', '¿Ya tienes el premio?']) {
    const cut = await page.getByLabel(label).evaluate((control: HTMLElement) => {
      const width = control.offsetWidth;
      control.style.width = 'max-content';
      return control.offsetWidth - width;
    });
    expect(cut, `${label} is narrower than what it says`).toBeLessThanOrEqual(0);
  }

  await actAs(page, PATRICIA);
  await page.goto('/organizadores');
  await expectToFit('Organizadores');
  await page.goto('/organizadores/revision');
  await expectToFit('Sorteos por revisar');
  await page.getByRole('main').getByRole('listitem').getByRole('link').first().click();
  await expect(status(page)).toHaveText('En valoración');
  await expectToFit(await page.getByRole('heading', { level: 1 }).innerText());
  // A word breaks only when it is longer than a line. Between both sizes, the amount leaves the label less room.
  for (const size of ['150%', '175%']) {
    const broken = await page.getByTestId('raffle-accounts').locator('dt').evaluateAll((labels, fontSize) => {
      document.documentElement.style.fontSize = fontSize;
      const range = document.createRange();
      return labels.flatMap(({ firstChild: text }) => [...text!.textContent!.matchAll(/\S+/g)].filter(({ 0: word, index }) => {
        range.setStart(text!, index);
        range.setEnd(text!, index + word.length);
        return range.getClientRects().length > 1;
      }).map(([word]) => word));
    }, size);
    expect(broken, size).toEqual([]);
  }

  await actAs(page, JULIA);
  await page.goto('/sorteos/sorteo-de-punta-a-punta');
  await page.getByRole('link', { name: 'Comprar boletos' }).click();
  await expect(page).toHaveURL(/comprar$/);
  await expectToFit(await page.getByRole('heading', { level: 1 }).innerText());
});
