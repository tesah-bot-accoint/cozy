import { expect, test } from '@playwright/test';
import { draw, look, open, toScreen, type P } from './app.ts';

// Problems found in the thirty-fifth review.
const HOUSE: P[] = [[-3, -4], [3, -4], [3, 0], [-3, 0], [-3, -4]];
const inside = ([x, z]: number[]) => Math.abs(x) < 3 && z > -4 && z < 0;
type Page = import('@playwright/test').Page;
const things = (page: Page) => page.evaluate(() => window.cozy.editor.doc.things.map((t) => [t.x, t.z]));

test('between a house and a road nothing slips into the house, put down or moved', async ({ page }) => {
  await open(page); await look(page, [1, 13, 17], [0, 0, 1]); await draw(page, HOUSE); await page.click('#tool-brick'); await draw(page, [[-4, 1.2], [4, 1.2]]);
  for (const [tool, x] of [['lamp', -1], ['person', 0], ['bush', 1], ['flowers', 2]] as const) {
    await page.click(`#tool-${tool}`); const had = (await things(page)).length, [q] = await toScreen(page, [[x, 0.5]]); await page.mouse.click(...q);
    const now = await things(page); expect(now.filter(inside), tool).toEqual([]);
    if (now.length === had) await expect(page.locator('#hint')).toContainText('no room');
  }
  await page.click('#tool-lamp'); const [far] = await toScreen(page, [[-3, 5]]); await page.mouse.click(...far);
  const n = (await things(page)).length; await page.click('#tool-move'); await draw(page, [[-3, 5], [0, 0.5]], 0.5);
  const all = await things(page); expect(all).toHaveLength(n); expect(all.filter(inside)).toEqual([]);
});

test('a path cannot be slid out of sight under a roof', async ({ page }) => {
  await open(page); await look(page, [0, 13, 17], [0, 0, 1]); await draw(page, [[-3, -4], [3, -4], [3, 1], [-3, 1], [-3, -4]]);
  await page.click('#tool-path'); await draw(page, [[-1, 4], [1, 4]]); await page.click('#tool-move'); await draw(page, [[0, 4], [0, -1.5]]);
  const pts = await page.evaluate(() => window.cozy.editor.doc.lanes[0].pts);
  expect(Math.max(...pts.map(([, z]) => z))).toBeGreaterThan(1); await expect(page.locator('#hint')).toContainText('Lift the roofs');
});
