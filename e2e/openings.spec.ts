import { expect, test, type Page } from '@playwright/test';
import { draw, open, settle, toScreen, walls, type P } from './app.ts';

const scene = (page: Page) => page.evaluate(() => { const e = window.cozy.editor; e.finish(); return JSON.stringify(e.world.stones()); });
const kinds = (page: Page) => page.evaluate(() => { const e = window.cozy.editor; e.finish(); return e.world.openings().map((o) => o.kind); });
/** Click a point on the front of a wall that runs along z = `z`. */
async function click(page: Page, x: number, y: number, z: number) { const [s] = await toScreen(page, [[x, z + 0.25]] as P[], y); await page.mouse.click(...s); }

test('clicking a wall cuts a door low down and a window higher up, clicking them again heals it', async ({ page }) => {
  const errors = await open(page);
  await draw(page, [[-4, 2], [4, 2]]);
  const whole = await scene(page);
  await click(page, -1.5, 0.4, 2); expect(await kinds(page)).toEqual(['door']);
  await click(page, 1.5, 1.4, 2); expect(await kinds(page)).toEqual(['door', 'window']);
  expect(await scene(page)).not.toBe(whole);
  await settle(page); await page.screenshot({ path: 'test-results/openings.png' });
  await click(page, -1.5, 1.2, 2); expect(await kinds(page)).toEqual(['window']);
  await click(page, 1.5, 1.4, 2); expect(await kinds(page)).toEqual([]);
  expect(await scene(page)).toBe(whole);
  await page.click('#undo'); expect(await kinds(page)).toEqual(['window']);
  expect(errors).toEqual([]);
});
test('a click on a roof does not cut the wall hidden under it, a click where there is no room says so', async ({ page }) => {
  await open(page);
  await draw(page, [[-3, -3], [3, -3], [3, 3], [-3, 3], [-3, -3]]);
  expect(await page.evaluate(() => { window.cozy.editor.finish(); return window.cozy.editor.world.roofs().length; })).toBe(1);
  const [s] = await toScreen(page, [[0, 0]], 4); await page.mouse.click(...s);
  expect(await kinds(page)).toEqual([]);
  await click(page, 0, 0.5, 3); expect(await kinds(page)).toEqual(['door']);
  await page.click('#clear');
  await draw(page, [[0, 0], [1, 0]]); expect(await walls(page)).toBe(1);
  await click(page, 0.5, 0.5, 0); expect(await kinds(page)).toEqual([]);
  await expect(page.locator('#hint')).toContainText('room');
});
