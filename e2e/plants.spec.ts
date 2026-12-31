import { expect, test } from '@playwright/test';
import { draw, open, settle } from './app.ts';

test('plants come up by themselves and make way for a house', async ({ page }) => {
  const errors = await open(page, '', true);
  // Nobody has touched anything yet.
  await expect.poll(() => page.evaluate(() => window.cozy.view.growing), { timeout: 20000 }).toBe(false);
  await page.screenshot({ path: 'test-results/meadow.png' });
  const inside = () => page.evaluate(() => { window.cozy.editor.finish(); return window.cozy.editor.world.plants().filter((p) => Math.abs(p.x) < 3 && Math.abs(p.z) < 3).length; });
  expect(await inside()).toBeGreaterThan(20);
  await draw(page, [[-3, -3], [3, -3], [3, 3], [-3, 3], [-3, -3]]);
  expect(await inside()).toBe(0);
  // Ivy on the new walls. (Not `growing`: it may have finished coming up while the wall was still being drawn.)
  expect(await page.evaluate(() => window.cozy.editor.world.plants().filter((p) => p.kind === 'ivy').length)).toBeGreaterThan(20);
  await settle(page); await page.screenshot({ path: 'test-results/ivy.png' });
  await page.click('#undo'); expect(await inside()).toBeGreaterThan(20);
  expect(errors).toEqual([]);
});
