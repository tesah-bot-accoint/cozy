import { expect, test } from '@playwright/test';
import { draw, look, open, settle, toScreen, type P } from './app.ts';

type Page = import('@playwright/test').Page;
const HOUSE: P[] = [[-4, -3], [4, -3], [4, 3], [-4, 3], [-4, -3]];
const kinds = (page: Page) => page.evaluate(() => window.cozy.editor.doc.things.map((t) => t.kind));
const click = async (page: Page, x: number, z: number, y = 0) => { const [q] = await toScreen(page, [[x, z]], y); await page.mouse.click(...q); };

test('trees, bushes and flowers are planted around and inside a house', async ({ page }) => {
  const errors = await open(page); await look(page, [3, 13, 17], [0, 0, 1]);
  await draw(page, HOUSE); await click(page, 0, 3.25, 0.5);
  await page.click('#tool-tree'); for (const [x, z] of [[8.5, -4], [7, 4.5], [7.5, 0], [8.2, 2.3], [-4.9, 8]]) await click(page, x, z);
  expect(await kinds(page)).toEqual(Array(5).fill('tree'));
  await page.click('#tool-bush'); await draw(page, [[1.6, 4.3], [4.4, 4.3]]);
  await page.click('#tool-flowers'); await draw(page, [[-3.6, 4.2], [-1.5, 4.2]]);
  const all = await kinds(page); expect(all.filter((k) => k === 'bush')).toHaveLength(3); expect(all.filter((k) => k === 'flowers')).toHaveLength(3);
  await settle(page); await page.screenshot({ path: 'test-results/greens.png' });
  await look(page, [-3, 3.5, 14], [0, 1.3, 2]); await settle(page); await page.screenshot({ path: 'test-results/greens-low.png' });
  await look(page, [2, 11, 9], [0, 0, 0]); await page.click('#lift');
  await page.click('#tool-tree'); await click(page, -2.4, -1.5); await click(page, 2.4, -1.5); await page.click('#tool-flowers'); await click(page, 0, -2); await page.click('#tool-bush'); await click(page, -2.4, 0.3);
  const inside = await page.evaluate(() => { const w = window.cozy.editor.world; window.cozy.editor.finish(); return w.things().filter((t) => w.stature(t).indoors).length; });
  expect(inside).toBe(4);
  await settle(page); await page.screenshot({ path: 'test-results/greens-indoors.png' });
  expect(errors).toEqual([]);
});
