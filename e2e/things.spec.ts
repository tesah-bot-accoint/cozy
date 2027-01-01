import { expect, test } from '@playwright/test';
import { draw, look, open, settle, toScreen, walls, type P } from './app.ts';

type Page = import('@playwright/test').Page;
const HOUSE: P[] = [[-4, -3], [4, -3], [4, 3], [-4, 3], [-4, -3]];
const things = (page: Page) => page.evaluate(() => window.cozy.editor.doc.things.map((t) => [t.kind, +t.x.toFixed(1), +t.z.toFixed(1)]));
const click = async (page: Page, x: number, z: number, y = 0) => { const [q] = await toScreen(page, [[x, z]], y); await page.mouse.click(...q); };

test('lamps are put up, moved, taken away and undone, and light up in the evening', async ({ page }) => {
  const errors = await open(page); await look(page, [3, 13, 17], [0, 0, 2]);
  await draw(page, HOUSE); await click(page, 0, 3.25, 0.5); await click(page, 2.2, 3.25, 1.5); await click(page, -2.2, 3.25, 1.5);
  await page.click('#tool-brick'); await draw(page, [[0, 2], [0, 5], [1.5, 8]]);
  await page.click('#tool-lamp'); await click(page, 1.6, 4.5);
  expect(await things(page)).toEqual([['lamp', 1.6, 4.5]]);
  await draw(page, [[-5.4, 5.5], [-1.3, 5.5]]);
  expect(await things(page)).toHaveLength(3);
  // The same tool takes one away again.
  await click(page, 1.6, 4.5, 1.2); expect(await things(page)).toHaveLength(2);
  await page.click('#undo'); expect(await things(page)).toHaveLength(3);
  await page.click('#tool-move'); const [a] = await toScreen(page, [[1.6, 4.5]], 1), [b] = await toScreen(page, [[4.5, 5.5]], 1);
  await page.mouse.move(...a); await page.mouse.down(); await page.mouse.move(...b, { steps: 6 }); await page.mouse.up();
  expect((await things(page))[0]).toEqual(['lamp', 4.5, 5.5]);
  const doc = await page.evaluate(() => JSON.stringify(window.cozy.editor.doc));
  await settle(page); await page.screenshot({ path: 'test-results/lamps-day.png' });
  await page.click('#evening'); await settle(page); await page.screenshot({ path: 'test-results/lamps-evening.png' });
  await expect(page.locator('#evening')).toHaveAttribute('aria-pressed', 'true');
  expect(await page.evaluate(() => JSON.stringify(window.cozy.editor.doc))).toBe(doc);
  await look(page, [3, 3.5, 13], [0, 1, 3]); await settle(page); await page.screenshot({ path: 'test-results/lamps-evening-low.png' });
  await page.keyboard.press('v'); await look(page, [3, 13, 17], [0, 0, 2]);
  await page.click('#tool-erase'); await click(page, 4.5, 5.5, 1); expect(await things(page)).toHaveLength(2); expect(await walls(page)).toBe(1);
  while (await page.locator('#undo').isEnabled()) await page.click('#undo');
  expect(await page.evaluate(() => { const d = window.cozy.editor.doc; return d.walls.length + d.lanes.length + d.things.length; })).toBe(0);
  expect(errors).toEqual([]);
});

test('a click on a wall puts a lamp in front of it; one on a roof says why not; with the roofs off there is light inside', async ({ page }) => {
  await open(page); await look(page, [0, 10, 16], [0, 0, 0]);
  await draw(page, HOUSE); await page.click('#tool-lamp');
  await click(page, 1, 3.25, 1);
  const [[, , z]] = await things(page) as [string, number, number][]; expect(z).toBeGreaterThan(3.2); expect(z).toBeLessThan(4.5);
  await click(page, 0, 0, 2.6); expect(await things(page)).toHaveLength(1);
  await expect(page.locator('#hint')).toContainText('Lift the roofs');
  await look(page, [0, 18, 10], [0, 0, 0]); await page.click('#lift'); await click(page, 0, 0);
  expect((await things(page))[1]).toEqual(['lamp', 0, 0]);
});
