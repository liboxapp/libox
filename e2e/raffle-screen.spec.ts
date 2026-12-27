import { randomUUID } from 'node:crypto';
import { expect, test, type Page } from '@playwright/test';
import { queryAsOwner, setMarket } from './database';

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
  await expect(page.getByText('solo se recuerda en esta pestaña')).toBeVisible();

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
  await openAs(page, RISK.option);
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
const actAs = (page: Page, name: string) => page.getByRole('button', { name: `Actuar como ${name}` }).click();

async function createRaffle(page: Page, title: string, prize = '500', net = '800') {
  await openAs(page, TOMAS.option);
  await page.getByRole('link', { name: 'Crear sorteo' }).click();
  await page.getByLabel('Nombre del premio').fill('Bicicleta urbana');
  await page.getByLabel('Valor del premio').fill(prize);
  await page.getByLabel('Título del sorteo').fill(title);
  await page.getByLabel('Lo que quieres recibir').fill(net);
  await page.getByLabel('Precio del boleto').fill('10');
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

/**
 * The same, with the page dying at once while it waits. A reload would let it hear that the call was
 * cut, and write down what it knows, so what the tab had before goes back in its place.
 */
async function dieBeforeTheAnswer(page: Page, send: () => Promise<void>) {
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
  await send();
  await done;
  const kept = await page.evaluate(() => sessionStorage.getItem('libox_raffles'));
  await page.reload();
  await page.evaluate((raffles) => sessionStorage.setItem('libox_raffles', String(raffles)), kept);
  await page.reload();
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

test('a raffle goes on screen from its draft to the first paid ticket', async ({ page }) => {
  const raffle = await createRaffle(page, 'Sorteo de punta a punta');

  await test.step('the owner writes the terms, changes them, signs and sends', async () => {
    await form(page, 'Bases').getByLabel('Bases del sorteo').fill('Un primer texto');
    await page.getByRole('button', { name: 'Guardar bases' }).click();
    await expect(page.getByText('Guardaste las bases.')).toBeVisible();
    await page.getByText('Cambiar las bases').click();
    await form(page, 'Bases').getByLabel('Bases del sorteo').fill(TERMS);
    await loseNextAnswer(page);
    await page.getByRole('button', { name: 'Guardar cambios' }).click();
    // Nobody knows which text the database has: nothing goes on until it is sent again.
    await expect(form(page, 'Bases').getByRole('alert')).toContainText('puede que ya esté hecho');
    await expect(form(page, 'Declaración jurada')).toHaveCount(0);
    await page.reload();
    await expect(form(page, 'Bases').getByRole('alert')).toContainText('puede que ya esté hecho');
    const sameTerms = page.getByRole('button', { name: 'Enviar las mismas bases' });
    const letTermsGo = await holdNextAnswer(page);
    await sameTerms.click();
    await expect(sameTerms).toBeDisabled();
    await expect(sameTerms).toBeFocused();
    await expect(form(page, 'Bases')).toContainText('El premio se entrega en Lima.');
    letTermsGo();
    await expect(page.getByRole('status')).toBeFocused();

    await page.getByRole('button', { name: 'Aceptar declaración' }).click();
    await expect(form(page, 'Declaración jurada').getByRole('alert')).toContainText('Marca la casilla');
    await page.getByLabel(/Acepto la declaración jurada/).check();
    await page.getByRole('button', { name: 'Aceptar declaración' }).click();
    await page.getByRole('button', { name: 'Enviar a revisión' }).click();
    await expect(status(page)).toHaveText('En valoración');
    await expect(page.getByText('Cambiar las bases')).toHaveCount(0);
  });

  await test.step('it is still there after reading the page again', async () => {
    await page.reload();
    await expect(status(page)).toHaveText('En valoración');
  });

  await test.step('the valuator brings two prices and approves the value', async () => {
    await expect(page.getByText('Le toca a Patricia Rivas · Valoración')).toBeVisible();
    await actAs(page, 'Patricia Rivas');
    await addPrice(page, 'Comercio Uno', '500');
    await expect(page.getByRole('list', { name: 'Precios encontrados' })).toHaveText('Comercio UnoS/ 500.00');
    await expect(form(page, 'Aprobar el valor')).toHaveCount(0);
    await addPrice(page, 'Comercio Dos', '500');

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
    await dieBeforeTheAnswer(page, () => decision.getByRole('button').click());
    await expect(decision).toContainText('S/ 500');
    await expect(page.getByText('Añadir otro precio')).toHaveCount(0);
    await decision.getByRole('button', { name: 'Enviar la misma aprobación' }).click();
    await page.getByRole('button', { name: 'Pasar a revisión legal' }).click();
    await expect(status(page)).toHaveText('En revisión legal');
  });

  await test.step('Legal lets it through and Moderation publishes it', async () => {
    await actAs(page, 'Hugo Salinas');
    await expect(page.getByRole('region', { name: 'Bases del sorteo' })).toContainText('El premio se entrega en Lima.');
    await page.getByRole('button', { name: 'Dar por pasada' }).click();
    await actAs(page, 'Nadia Flores');
    await expect(form(page, 'Publicación')).toContainText('63 boletos, S/ 625.00');
    await page.getByRole('button', { name: 'Publicar sorteo' }).click();
    await expect(status(page)).toHaveText('A la venta');
  });

  await test.step('neither the staff nor the owner is let in to buy', async () => {
    await page.getByRole('link', { name: 'Comprar boletos' }).click();
    await expect(page.getByText('El personal de Libox no puede comprar boletos.')).toBeVisible();
    await page.getByLabel('Quién actúa').selectOption({ label: TOMAS.option });
    await expect(page.getByText('No puedes comprar boletos de tu propio sorteo.')).toBeVisible();
    await actAs(page, 'Elena Rojas');
  });

  await test.step('the buyer proves who she is, accepts the rules, reserves and pays', async () => {
    await page.getByLabel('Resultado de la verificación').selectOption({ label: 'Pasa' });
    await page.getByRole('button', { name: 'Registrar verificación' }).click();
    await page.getByLabel(/Acepto el reglamento/).check();
    await page.getByRole('button', { name: 'Aceptar reglamento' }).click();
    await page.getByLabel('¿Cuántos boletos?').fill('90');
    await page.getByRole('button', { name: 'Reservar boletos' }).click();
    await expect(form(page, 'Boletos').getByRole('alert')).toContainText('máximo por persona');
    await page.getByLabel('¿Cuántos boletos?').fill('2');
    await page.getByRole('button', { name: 'Reservar boletos' }).click();
    // The first answer brings the reference of the payment, and the second says that it was charged.
    await loseNextAnswer(page, 1);
    await page.getByRole('button', { name: 'Pagar S/ 20.00' }).click();
    await expect(form(page, 'Pago').getByRole('alert')).toContainText('puede que ya esté hecho');
    await page.reload();
    await expect(form(page, 'Pago').getByRole('alert')).toContainText('puede que ya esté hecho');
    await expect(page.getByRole('button', { name: 'Empezar otra compra' })).toHaveCount(0);
    await page.getByRole('button', { name: 'Pagar S/ 20.00' }).click();
    await expect(page.getByTestId('bought-tickets')).toHaveText('2');
  });

  expect(queryAsOwner(`SELECT r.status, r.tickets_issued, t.content, t.frozen_at IS NOT NULL AS frozen,
      (SELECT count(DISTINCT trace_id) FROM state_transitions s WHERE s.entity_type = 'raffle' AND s.entity_id = r.id) AS traces
      FROM raffles r JOIN raffle_terms t ON t.raffle_id = r.id WHERE r.id = '${raffle}'`))
    .toEqual([{ status: 'ACTIVE', tickets_issued: 2, content: TERMS, frozen: true, traces: 1 }]);
  expect(queryAsOwner(`SELECT o.status, o.quantity, p.status AS payment, p.amount FROM orders o JOIN payments p ON p.order_id = o.id
      WHERE o.raffle_id = '${raffle}'`)).toEqual([{ status: 'PAID', quantity: 2, payment: 'APPROVED', amount: 2000 }]);

  await test.step('an order whose answer is lost is asked for again, and is only one', async () => {
    await page.getByRole('button', { name: 'Comprar más boletos' }).click();
    await expect(form(page, 'Boletos').getByText(/^Cada boleto cuesta/)).toBeFocused();
    await page.getByLabel('¿Cuántos boletos?').fill('3');
    await loseNextAnswer(page);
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
    await expect(page.getByRole('button', { name: 'Pagar S/ 30.00' })).toBeVisible();
    expect(queryAsOwner(`SELECT count(*) AS orders FROM orders WHERE raffle_id = '${raffle}' AND quantity = 3`)).toEqual([{ orders: 1 }]);
  });

  await test.step('money that comes in while the market is suspended is said as it is', async () => {
    setMarket('SUSPENDED_L1');
    try {
      await page.getByRole('button', { name: 'Pagar S/ 30.00' }).click();
      await expect(page.getByRole('main').getByRole('alert')).toContainText('No pagues otra vez');
      await expect(page.getByRole('main').getByRole('alert')).toBeFocused();
      await expect(page.getByText('ERR_MARKET_SUSPENDED')).toBeVisible();
      await expect(page.getByRole('button', { name: 'Comprar más boletos' })).toHaveCount(0);
    } finally {
      setMarket('ACTIVE');
    }
  });
});

test('a raffle whose sending got no answer goes on, and a prize over the limit stops it', async ({ page }) => {
  const raffle = await createRaffle(page, 'Sorteo de una laptop', '1500', '2000');
  await prepare(page);
  await dieBeforeTheAnswer(page, () => page.getByRole('button', { name: 'Enviar a revisión' }).click());
  await expect(form(page, 'Envío a revisión').getByRole('alert')).toContainText('puede que ya esté hecho');
  await page.getByRole('button', { name: 'Enviar a revisión' }).click();
  await expect(status(page)).toHaveText('En valoración');
  expect(queryAsOwner(`SELECT count(*) AS sent FROM state_transitions WHERE entity_type = 'raffle' AND entity_id = '${raffle}'
      AND to_state = 'PENDING_VALUATION'`)).toEqual([{ sent: 1 }]);

  await actAs(page, 'Patricia Rivas');
  await addPrice(page, 'Comercio Uno', '1500');
  await expect(page.getByRole('main').getByRole('alert')).toContainText('Hay que crear otro sorteo');
  await expect(form(page, 'Añadir un precio')).toHaveCount(0);

  // The way back to it is the list, and only in this tab.
  await page.getByRole('link', { name: 'Organizadores', exact: true }).click();
  await expect(page.getByRole('link', { name: 'Sorteo de una laptop' })).toBeVisible();
  const other = await page.context().newPage();
  await other.goto(`/organizadores/sorteos/${raffle}`);
  await expect(other.getByRole('heading', { name: 'Este sorteo no está en esta pestaña' })).toBeVisible();
});
