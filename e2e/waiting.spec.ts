import { expect, test, type Page } from '@playwright/test';
import { actAs, ELENA } from './people';

const waiting = (page: Page) => page.getByRole('status').filter({ hasText: 'Cargando la página' });

/** Holds what the browser asks for to go to a page, until it is let go. */
async function hold(page: Page, path: string) {
  let letGo = () => {};
  const held = new Promise<void>((resolve) => {
    letGo = resolve;
  });
  await page.route(`**${path}?*`, async (route) => {
    await held;
    await route.fallback();
  });
  return letGo;
}

test('a page that takes its time says that it is on its way', async ({ page }) => {
  await actAs(page, ELENA);
  const letGo = await hold(page, '/organizadores/boletos');
  await expect(waiting(page)).toHaveCount(0);

  await page.getByRole('link', { name: 'Mis boletos' }).click();
  await expect(waiting(page)).toBeVisible();
  // It takes no room: nothing moves when it comes.
  await expect(page.getByRole('heading', { name: 'Organizadores', level: 1 })).toBeVisible();

  letGo();
  await expect(page).toHaveURL('/organizadores/boletos');
  await expect(waiting(page)).toHaveCount(0);
});

test('on a phone, what is for sale comes before the seals, and on a desktop after them', async ({ page }) => {
  const top = async (name: string) => (await page.getByRole('heading', { name }).boundingBox())!.y;
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto('/');
  expect(await top('Sorteos a la venta')).toBeLessThan(await top('Sorteos verificables'));
  await page.setViewportSize({ width: 1280, height: 800 });
  expect(await top('Sorteos a la venta')).toBeGreaterThan(await top('Sorteos verificables'));
});
