import { expect, test } from '@playwright/test';
import { circle, draw, look, open, settle, toScreen, walls, type P } from './app.ts';

type Page = import('@playwright/test').Page;
const HOUSE: P[] = [[-4, -3], [4, -3], [4, 3], [-4, 3], [-4, -3]];
const lanes = (page: Page) => page.evaluate(() => window.cozy.editor.doc.lanes.map((l) => l.kind));
const scene = (page: Page) => page.evaluate(() => { const e = window.cozy.editor; e.finish(); const text = (v: unknown) => { const s = JSON.stringify(v); let h = 0; for (let i = 0; i < s.length; i++) h = (Math.imul(h, 31) + s.charCodeAt(i)) | 0; return [s.length, h]; }; return JSON.stringify([e.doc.nextId && e.doc.walls.length, e.doc.lanes, text(e.world.paving()), text(e.world.plants().map((q) => JSON.stringify(q)).sort())]); });

test('a path and a brick road are drawn with the mouse, moved, erased, and undone', async ({ page }) => {
  const errors = await open(page); await look(page, [0, 19, 23], [-1, 0, 2]);
  const empty = await scene(page);
  await draw(page, HOUSE);
  const [door] = await toScreen(page, [[0, 3.25]], 0.5); await page.mouse.click(...door);
  await page.click('#tool-brick'); await expect(page.locator('#tool-brick')).toHaveAttribute('aria-pressed', 'true');
  await draw(page, [[0, 2], [0, 5], [1.5, 7.5], [5, 8.5]]);
  await page.click('#tool-path'); await draw(page, [[-7, 5.5], [-3, 6.5], [0, 6], [4, 5.5], [7, 4]]);
  await draw(page, circle(-7, 1, 1.6));
  expect(await walls(page)).toBe(1); expect(await lanes(page)).toEqual(['brick', 'path', 'path']);
  await settle(page); await page.screenshot({ path: 'test-results/lanes.png' });
  await look(page, [3, 3.5, 11], [0, 0.5, 4]); await settle(page); await page.screenshot({ path: 'test-results/lanes-low.png' });
  await look(page, [0, 19, 23], [-1, 0, 2]);
  const was = await scene(page);
  // Slide the path.
  await page.click('#tool-move'); await draw(page, [[5, 5.1], [6, 7]]);
  const at = await page.evaluate(() => window.cozy.editor.doc.lanes[1].pts[0]);
  expect(at[0]).toBeGreaterThan(-6.4); expect(at[1]).toBeGreaterThan(6.5);
  // Erase the brick road in front of the house; the house stays.
  await page.click('#tool-erase'); const [spot] = await toScreen(page, [[3.5, 8.1]]); await page.mouse.click(...spot);
  expect(await lanes(page)).toEqual(['path', 'path']); expect(await walls(page)).toBe(1);
  await page.click('#undo'); await page.click('#undo'); expect(await scene(page)).toBe(was);
  for (let i = 0; i < 5; i++) await page.click('#undo');
  expect(await scene(page)).toBe(empty); await expect(page.locator('#undo')).toBeDisabled();
  expect(errors).toEqual([]);
});

test('roads are there again after a reload, and Clear takes them along', async ({ page }) => {
  await open(page); await look(page, [0, 19, 23], [-1, 0, 2]);
  await page.keyboard.press('n'); await draw(page, [[-4, 0], [4, 3]]);
  await page.keyboard.press('p'); await draw(page, [[-3, 4], [5, -3]]);
  const was = await scene(page);
  await page.waitForTimeout(700); await page.reload(); await page.waitForFunction(() => !!window.cozy);
  expect(await scene(page)).toBe(was);
  await page.click('#clear'); expect(await lanes(page)).toEqual([]);
  await expect(page.locator('#clear')).toBeDisabled();
});

test('a click with a road tool does nothing, and a road through a house can be reached with the roof off', async ({ page }) => {
  await open(page); await look(page, [0, 18, 14], [0, 0, 0]);
  await draw(page, HOUSE); await page.click('#tool-brick');
  const [c] = await toScreen(page, [[6, 5]]); await page.mouse.click(...c);
  expect(await lanes(page)).toEqual([]); expect(await walls(page)).toBe(1);
  await page.click('#lift'); await draw(page, [[-2.5, 0], [2.5, 0.5]]); expect(await lanes(page)).toEqual(['brick']);
  await settle(page); await page.screenshot({ path: 'test-results/lanes-floor.png' });
  await page.click('#tool-erase'); await page.click('#lift');
  const [floor] = await toScreen(page, [[0, 0.2]]); await page.mouse.click(...floor);
  expect(await lanes(page)).toEqual(['brick']); expect(await walls(page)).toBe(1);
  await page.click('#lift'); await page.mouse.click(...floor); expect(await lanes(page)).toEqual([]);
});
