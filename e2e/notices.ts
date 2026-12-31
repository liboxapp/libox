import { expect, type Locator } from '@playwright/test';

/** A screen reader says nothing of a notice that stays where it was, so an equal one has to take its place. */
export async function expectToBeToldAgain(notice: Locator, send: () => Promise<void>) {
  const before = await notice.elementHandle();
  await send();
  await expect.poll(() => before?.evaluate((node) => node.isConnected)).toBe(false);
  await expect(notice).toBeVisible();
}
