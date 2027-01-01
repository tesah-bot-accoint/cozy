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
test('undo in the middle of a drag only lets go of the drag', async ({ page }) => {
  const errors = await open(page);
  await draw(page, [[-5, -3], [1, -3], [1, 3], [-5, 3], [-5, -3]]);
  const before = await scene(page);
  await page.keyboard.press('m');
  const [[x, y]] = await toScreen(page, [[-2, 3.25]], 1);
  await page.mouse.move(x, y); await page.mouse.down(); await page.mouse.move(x, y + 60, { steps: 4 });
  await page.keyboard.press('Control+z'); await page.mouse.up();
  expect(await walls(page)).toBe(1); expect(await scene(page) === before).toBe(true);
  await page.keyboard.press('Control+z'); expect(await walls(page)).toBe(0);
  expect(errors).toEqual([]);
});
test('a kept scene that cannot be read is put aside and the app still starts', async ({ page }) => {
  await open(page);
  await page.evaluate(() => { localStorage.setItem('hearthdoodle', '{"app":"hearthdoodle","version":1,"seed":7,"at":1,"steps":[{"next":2,"add":[{"id":1,"pts":[[1,1],[1,1]],"closed":false}]}]}'); });
  await page.reload(); await loaded(page);
  expect(await walls(page)).toBe(0);
  expect(await page.evaluate(() => localStorage.getItem('hearthdoodle:unreadable'))).toContain('[1,1]');
});
test('two tabs with the same scene keep each other up to date and lose nothing', async ({ page, context }) => {
  const errors = await open(page), other = await context.newPage(), more = await open(other);
  await page.bringToFront();
  await draw(page, [[-5, -3], [1, -3]]); await draw(page, [[-5, 3], [1, 3]]);
  await expect.poll(() => walls(other)).toBe(2);
  await other.bringToFront();
  await draw(other, [[4, -4], [4, 4]]);
  await expect.poll(() => walls(page)).toBe(3);
  await page.close({ runBeforeUnload: true }); await other.close({ runBeforeUnload: true });
  const again = await context.newPage(); await open(again);
  expect(await walls(again)).toBe(3);
  await again.keyboard.press('Control+z'); expect(await walls(again)).toBe(2);
  expect([...errors, ...more]).toEqual([]);
});
test('opening a file asks first, also when the walls were just cleared or undone', async ({ page }) => {
  await open(page);
  await draw(page, [[-5, -3], [1, -3]]);
  const [file] = await Promise.all([page.waitForEvent('download'), page.click('#save')]), path = await file.path();
  let asked = 0;
  page.on('dialog', (d) => { asked++; void d.dismiss(); });
  await draw(page, [[-5, 3], [1, 3]]);
  await page.click('#clear');
  await page.setInputFiles('#file', path); await expect.poll(() => asked).toBe(1);
  await page.keyboard.press('Control+z'); expect(await walls(page)).toBe(2);
  await page.keyboard.press('Control+z'); await page.keyboard.press('Control+z'); expect(await walls(page)).toBe(0);
  await page.setInputFiles('#file', path); await expect.poll(() => asked).toBe(2);
  await page.keyboard.press('Control+Shift+z'); await page.keyboard.press('Control+Shift+z'); expect(await walls(page)).toBe(2);
});
test('a wall being drawn in one window survives an edit that arrives from another', async ({ page, context }) => {
  const errors = await open(page), other = await context.newPage(), more = await open(other);
  for (let i = 0; i < 4; i++) {
    const x = -6 + 3 * i, [a, b] = await toScreen(other, [[x, 0], [x, 4]]);
    await other.mouse.move(...a);
    await draw(page, [[x, -6], [x, -3]]);
    await other.mouse.down(); await other.mouse.move(...b, { steps: 4 });
    // Hold still until the other window's wall is here. The one being drawn counts once the mouse lets go.
    await expect.poll(() => walls(other)).toBe(2 * i + 1);
    await other.mouse.up();
    await expect.poll(() => walls(page)).toBe(2 * i + 2);
    expect(await walls(other)).toBe(2 * i + 2);
  }
  expect([...errors, ...more]).toEqual([]);
});
test('walls drawn in two windows at the same moment are both kept', async ({ page, context }) => {
  const errors = await open(page), other = await context.newPage(), more = await open(other);
  for (let i = 0; i < 4; i++) {
    const x = -6 + 3 * i;
    await Promise.all([draw(page, [[x, -6], [x, -3]]), draw(other, [[x, 0], [x, 4]])]);
    await expect.poll(() => walls(page)).toBe(2 * i + 2); await expect.poll(() => walls(other)).toBe(2 * i + 2);
  }
  await page.reload(); await loaded(page); expect(await walls(page)).toBe(8);
  expect([...errors, ...more]).toEqual([]);
});
test('a history too long for the browser loses its oldest steps, not the scene', async ({ page }) => {
  await open(page);
  await page.evaluate(() => {
    const e = window.cozy.editor, h = e.history;
    let d = h.doc;
    for (let i = 0; i < 6000; i++) {
      const pts = Array.from({ length: 60 }, (_, k): [number, number] => [Math.round((i % 100) * 10 + 4000 * Math.cos((k / 60) * 6.2832)) / 1000, Math.round(4000 * Math.sin((k / 60) * 6.2832)) / 1000]);
      d = { ...d, nextId: 2, walls: [{ id: 1, closed: true, pts }] }; h.push(d);
    }
    e.load(h);
  });
  await draw(page, [[-9, 6], [-6, 6]]);
  await expect.poll(() => page.evaluate(() => localStorage.getItem('hearthdoodle')?.length ?? 0), { timeout: 20_000 }).toBeGreaterThan(1e6);
  const before = await scene(page);
  await page.reload(); await loaded(page);
  expect(await walls(page)).toBe(2); expect(await scene(page) === before).toBe(true);
  // Undoing all that is left still ends with an empty board.
  expect(await page.evaluate(() => { const e = window.cozy.editor; while (e.history.canUndo) e.history.undo(); return [e.history.doc.walls.length, e.history.steps.length > 1000]; })).toEqual([0, true]);
});
// As "survives an edit that arrives from another" above, but the edit arrives in the middle of the drag.
test('a drag under way goes on when an edit arrives from another window', async ({ page, context }) => {
  const errors = await open(page), other = await context.newPage(), more = await open(other);
  for (let i = 0; i < 4; i++) {
    const x = -6 + 3 * i, [a, b, c] = await toScreen(other, [[x, 0], [x, 2], [x, 4]]);
    await other.mouse.move(...a);
    await other.mouse.down(); await other.mouse.move(...b, { steps: 4 });
    await draw(page, [[x, -6], [x, -3]]);
    await expect.poll(() => walls(other)).toBe(2 * i + 1);
    await other.mouse.move(...c, { steps: 4 }); await other.mouse.up();
    expect(await walls(other)).toBe(2 * i + 2);
    expect(await other.evaluate(() => { const w = window.cozy.editor.doc.walls.at(-1)!.pts; return Math.hypot(w[0][0] - w.at(-1)![0], w[0][1] - w.at(-1)![1]); })).toBeGreaterThan(3.5);
    await expect.poll(() => walls(page)).toBe(2 * i + 2);
  }
  expect([...errors, ...more]).toEqual([]);
});
test('news from another tab that is already out of date changes nothing', async ({ page }) => {
  await open(page);
  await draw(page, [[-5, -3], [1, -3]]);
  const kept = () => page.evaluate(() => localStorage.getItem('hearthdoodle') ?? '');
  await expect.poll(kept).toContain('"at":1');
  const old = await kept();
  await draw(page, [[-5, 3], [1, 3]]);
  await expect.poll(kept).toContain('"at":2');
  await page.evaluate((old) => { dispatchEvent(new StorageEvent('storage', { key: 'hearthdoodle', newValue: old, storageArea: localStorage })); }, old);
  expect(await walls(page)).toBe(2);
});
test('an empty scene with another seed is remembered too', async ({ page }) => {
  await open(page);
  await page.setInputFiles('#file', { name: 'x.json', mimeType: 'application/json', buffer: Buffer.from('{"app":"hearthdoodle","version":1,"seed":9,"at":0,"steps":[]}') });
  const seed = () => page.evaluate(() => window.cozy.editor.doc.seed);
  await expect.poll(seed).toBe(9);
  await page.reload(); await loaded(page);
  expect(await seed()).toBe(9);
});
test('says so if the browser does not allow keeping a scene', async ({ page }) => {
  await page.addInitScript(() => { Object.defineProperty(window, 'localStorage', { get() { throw new DOMException('no', 'SecurityError'); } }); });
  await open(page); await draw(page, [[-4, 0], [4, 0]]);
  await expect(page.locator('#hint')).toContainText('does not allow');
  expect(await walls(page)).toBe(1);
});
