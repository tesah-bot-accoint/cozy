import { expect, test, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { circle, draw, open, settle, toScreen, walls } from './app.ts';

const scene = (page: Page) => page.evaluate(() => { const e = window.cozy.editor, w = e.world; e.finish(); return JSON.stringify([w.stones().map((s) => [s.key, s.y0, s.y1, ...s.outer]).sort(), w.roofs().map((r) => [...r.surface.v]), w.openings(), w.plants()]); });
const loaded = (page: Page) => page.waitForFunction(() => !!window.cozy);
async function house(page: Page) {
  await draw(page, [[-5, -3], [1, -3], [1, 3], [-5, 3], [-5, -3]]); await draw(page, circle(6, 0, 2.5));
  const [s] = await toScreen(page, [[-2, 3.25]], 0.5); await page.mouse.click(...s);
  expect(await page.evaluate(() => window.cozy.editor.doc.openings.length)).toBe(1);
}

test('closing and opening the page brings back the same scene, and it can still be undone to nothing', async ({ page }) => {
  const errors = await open(page), empty = await scene(page);
  await house(page); await settle(page);
  const before = await scene(page);
  await page.reload(); await loaded(page); await settle(page);
  expect(await scene(page) === before).toBe(true);
  await page.screenshot({ path: 'test-results/reloaded.png' });
  let n = 0;
  while (await page.locator('#undo').isEnabled()) { await page.click('#undo'); n++; }
  expect(n).toBe(3); expect(await scene(page) === empty).toBe(true);
  for (let i = 0; i < n; i++) await page.keyboard.press('Control+Shift+Z');
  expect(await scene(page) === before).toBe(true);
  expect(errors).toEqual([]);
});
test('a saved file opens again in a fresh browser', async ({ page, browser }) => {
  await open(page); await house(page);
  const [file] = await Promise.all([page.waitForEvent('download'), page.click('#save')]), path = await file.path(), before = await scene(page);
  const other = await (await browser.newContext()).newPage();
  await open(other); await other.setInputFiles('#file', path);
  await expect.poll(() => walls(other)).toBe(2);
  expect(await scene(other) === before).toBe(true);
  await other.setInputFiles('#file', { name: 'x.json', mimeType: 'application/json', buffer: Buffer.from(readFileSync(path).subarray(0, 100)) });
  await expect(other.locator('#hint')).toContainText('not');
  expect(await walls(other)).toBe(2);
});
