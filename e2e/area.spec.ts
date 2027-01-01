import { expect, test } from '@playwright/test';
import { draw, look, open, settle, toScreen, type P } from './app.ts';

const box = (x: number, z: number, w: number, d: number): P[] => [[x, z], [x + w, z], [x + w, z + d], [x, z + d], [x, z]];

test('one can build far from the middle, and it is there again after a reload', async ({ page }) => {
  const errors = await open(page);
  for (const [x, z] of [[70, -50], [-75, 45]]) { await look(page, [x, 20, z + 26], [x, 0, z]); await draw(page, box(x - 4, z - 3, 8, 6)); }
  await page.click('#tool-lamp'); const [q] = await toScreen(page, [[-75, 53]]); await page.mouse.click(...q); await settle(page);
  const scene = () => page.evaluate(() => [window.cozy.editor.world.roofs().length, JSON.stringify(window.cozy.editor.doc)]), was = await scene();
  expect(was[0]).toBe(2); expect(await page.evaluate(() => window.cozy.editor.doc.things.length)).toBe(1);
  await page.screenshot({ path: 'test-results/area-far.png' });
  await page.waitForTimeout(700); await page.reload(); await page.waitForFunction(() => !!window.cozy?.editor.world.roofs().length); expect(await scene()).toEqual(was); expect(errors).toEqual([]);
});
test('the arrow keys travel over the land, as far as its edge, and stop when let go', async ({ page }) => {
  await open(page); await look(page, [0, 12, 20], [0, 0, 0]);
  const at = () => page.evaluate(() => { const v = window.cozy.view, t = v.controls.target, c = v.camera.position; return [t.x, t.z, Math.hypot(c.x - t.x, c.z - t.z)]; });
  const [, , far] = await at(); await page.keyboard.down('ArrowUp'); await page.waitForTimeout(900); await page.keyboard.up('ArrowUp');
  const a = await at(); expect(a[1]).toBeLessThan(-1); expect(Math.abs(a[0])).toBeLessThan(0.01); expect(a[2]).toBeCloseTo(far, 1);
  await page.waitForTimeout(300); expect(await at()).toEqual(a);
  await page.keyboard.down('ArrowRight'); await page.waitForTimeout(900); await page.keyboard.up('ArrowRight'); expect((await at())[0]).toBeGreaterThan(1);
  await look(page, [99, 12, 20], [99, 0, 0]); await page.keyboard.down('ArrowRight'); await page.waitForTimeout(900); await page.keyboard.up('ArrowRight');
  const b = await at(); expect(Math.hypot(b[0], b[1])).toBeLessThan(100.01);
  // On the time of day the arrows still set the time.
  const t = await page.evaluate(() => window.cozy.view.time); await page.locator('input[type=range]').focus(); await page.keyboard.press('ArrowRight'); expect(await page.evaluate(() => window.cozy.view.time)).not.toBe(t); expect(await at()).toEqual(b);
});

// As in breaker36.spec.ts, where the spots on the screen were sky over the small board.
test('a click beyond the edge of the land puts nothing down and says why', async ({ page }) => {
  await open(page); for (let i = 0; i < 2; i++) await look(page, [86, 6, 0], [100, 0, 3]);
  await settle(page); await page.screenshot({ path: 'test-results/area-sky.png' });
  for (const tool of ['lamp', 'tree']) for (const [x, y] of [[250, 75], [200, 70], [290, 90]]) {
    await page.click(`#tool-${tool}`); await page.mouse.click(x, y);
    expect(await page.evaluate(() => window.cozy.editor.doc.things.length), `${tool} ${x}, ${y}`).toBe(0); await expect(page.locator('#hint')).toContainText(/off the board/i);
  }
});
