import { expect, test } from '@playwright/test';
import { draw, look, open, settle, toScreen, type P } from './app.ts';

type Page = import('@playwright/test').Page;
const HOUSE: P[] = [[-4, -3], [4, -3], [4, 3], [-4, 3], [-4, -3]];
const kinds = (page: Page) => page.evaluate(() => window.cozy.editor.doc.things.map((t) => t.kind));
const click = async (page: Page, x: number, z: number, y = 0) => { const [q] = await toScreen(page, [[x, z]], y); await page.mouse.click(...q); };
const where = (page: Page, i: number) => page.evaluate((i) => { const q = window.cozy.view.where(window.cozy.editor.doc.things[i]); return [q.x, q.z] as [number, number]; }, i);

test('animals and people are put down, the animal is the one chosen from the pictures', async ({ page }) => {
  const errors = await open(page); await look(page, [2, 8, 15], [0.4, 0.3, 5]);
  await draw(page, HOUSE); await click(page, 0, 3.25, 0.5);
  const spots: P[] = [[-2.2, 5], [-1, 6.5], [0.3, 5], [1.7, 6.3], [2.9, 5]];
  for (const [i, name] of ['Cat', 'Dog', 'Hen', 'Sheep', 'Rabbit'].entries()) { await page.click('#tool-animal'); await page.click(`#choices [data-kind="${name.toLowerCase()}"][data-form="0"]`); await expect(page.locator('#tool-animal')).toHaveText(name); await click(page, ...spots[i]); }
  await page.click('#tool-person'); for (const p of [[-0.6, 4.4], [1.3, 4.5], [4.3, 6.2], [3.4, 7.2], [-2.6, 7.2]] as P[]) await click(page, ...p);
  expect(await kinds(page)).toEqual(['cat', 'dog', 'hen', 'sheep', 'rabbit', ...Array(5).fill('person')]);
  await settle(page); await page.screenshot({ path: 'test-results/walkers.png' });
  await look(page, [0.8, 2.2, 9.6], [0.4, 0.5, 5]); await settle(page); await page.screenshot({ path: 'test-results/walkers-low.png' });
  expect(errors).toEqual([]);
});

test('they go for walks, can be picked up where they are, and a walk is no edit', async ({ page }) => {
  await open(page, '', true); await look(page, [2, 12, 12], [0, 0, 0]);
  await page.click('#tool-person'); await click(page, 0, 0);
  const doc = await page.evaluate(() => JSON.stringify(window.cozy.editor.doc));
  await expect.poll(async () => { const [x, z] = await where(page, 0); return Math.hypot(x, z) > 0.8; }, { timeout: 40000 }).toBe(true);
  expect(await page.evaluate(() => JSON.stringify(window.cozy.editor.doc))).toBe(doc);
  // Take hold of it under way and put it somewhere else: that is its home from now on.
  await page.keyboard.press('m');
  const grab = await page.evaluate(() => { const q = window.cozy.view.where(window.cozy.editor.doc.things[0]); return window.cozy.view.toScreen(q.x, 0.7, q.z); });
  const [to] = await toScreen(page, [[4, 3]], 0.7);
  await page.mouse.move(...grab); await page.mouse.down(); await page.mouse.move(...to, { steps: 3 }); await page.mouse.up();
  const home = await page.evaluate(() => { const t = window.cozy.editor.doc.things[0]; return [t.x, t.z]; });
  expect(Math.hypot(home[0] - 4, home[1] - 3)).toBeLessThan(0.7);
  await page.keyboard.press('h'); await click(page, ...(await where(page, 0)), 0.6); expect(await kinds(page)).toEqual([]);
});
