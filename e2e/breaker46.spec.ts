import { expect, test } from '@playwright/test';
import { draw, look, open, settle, toScreen, type P } from './app.ts';

// Problems found in the forty-sixth review: hills. Those at the edge of the board moved out with it.
type Page = import('@playwright/test').Page;
const box = (x: number, z: number, w: number, d: number): P[] => [[x, z], [x + w, z], [x + w, z + d], [x, z + d], [x, z]];
const go = (page: Page, k: string) => page.evaluate((k) => window.cozy.editor.goTo(k as never), k);
/** How uneven is the ground along the walls of each house? */
const uneven = (page: Page) => page.evaluate(() => { const g = window.cozy.view.ground; return window.cozy.editor.world.roofs().map((r) => { const h: number[] = []; for (let i = 0; i < r.outline.length; i += 2) h.push(g.at(r.outline[i], r.outline[i + 1])); return Math.max(...h) - Math.min(...h); }); });
/** Turn the camera down to its lowest angle with the mouse. */
const sink = async (page: Page) => { await page.mouse.move(500, 200); await page.mouse.down({ button: 'right' }); await page.mouse.move(500, 20, { steps: 8 }); await page.mouse.up({ button: 'right' }); };

test('with the camera low at the edge of the board one can still click the ground', async ({ page }) => {
  await open(page); await look(page, [-101.8, 6, 19.3], [-92, 0.8, 18]); await sink(page); await settle(page); await page.screenshot({ path: 'test-results/b46-edge.png' });
  await page.click('#tool-lamp'); let n = 0;
  for (const [x, y] of [[300, 370], [500, 340], [720, 370]]) { await page.mouse.click(x, y); await expect(page.locator('#hint')).not.toContainText('off the board'); expect(await page.evaluate(() => window.cozy.editor.doc.things.length)).toBe(++n); }
});
test('the camera stays above the ground outside the board as well', async ({ page }) => {
  await open(page); await go(page, 'mountains'); const low: string[] = [];
  for (let i = 0; i < 24; i++) {
    const a = i * 0.262, c = Math.cos(a), s = Math.sin(a); await look(page, [110 * c + 6 * s, 3, 110 * s - 6 * c], [98 * c, 0.8, 98 * s]);
    const over = await page.evaluate(() => { const v = window.cozy.view, { x, y, z } = v.camera.position; return y - Math.max(Math.hypot(x, z) < 101 ? v.ground.at(x, z) : -99, v.land.height(x, z)); }); if (over < 0.4) low.push(`${i}: ${over}`);
  }
  expect(low).toEqual([]);
});
test('a house near the edge takes the land outside along', async ({ page }) => {
  await open(page); await look(page, [18, 12, -124], [11, 0, -94]); await draw(page, box(8, -96.5, 7, 5.6)); await settle(page); await page.screenshot({ path: 'test-results/b46-rim.png' });
  await go(page, 'mountains'); await page.evaluate(() => { const e = window.cozy.editor; e.commit({ ...e.doc, nextId: 9, walls: [{ id: 1, closed: true, pts: [[-23.8, -92], [0.2, -92], [0.2, -72.8], [-23.8, -72.8]] }] }); });
  const apart = await page.evaluate(() => { const v = window.cozy.view; let most = -9, least = 9; for (let a = 0; a < 6.28; a += 0.02) { const x = Math.cos(a), z = Math.sin(a), d = v.ground.at(101 * x, 101 * z) - v.land.height(102 * x, 102 * z); most = Math.max(most, d); least = Math.min(least, d); } return [least, most]; });
  expect(apart[0]).toBeGreaterThan(-0.6); expect(apart[1]).toBeLessThan(1.6);
  await look(page, [-34, 14, -128], [-12, 0, -86]); await settle(page); await page.screenshot({ path: 'test-results/b46-rim2.png' });
});
test('a hill hides what stands behind it from the pointer too', async ({ page }) => {
  await open(page); await go(page, 'mountains'); await page.evaluate(() => { const e = window.cozy.editor; e.commit({ ...e.doc, nextId: 2, things: [{ id: 1, kind: 'lamp', x: -12.73, z: -4.73 }] }); });
  // Look for a view in which the ground hides the lamp, and click where it would be.
  const at = await page.evaluate(() => { const v = window.cozy.view, L = { x: -12.73, z: -4.73 }; for (let a = 0; a < 6.28; a += 0.1) for (let r = 12; r < 46; r += 3) { const x = L.x + r * Math.cos(a), z = L.z + r * Math.sin(a); if (Math.hypot(x, z) > 36) continue; v.controls.target.set(L.x, v.ground.at(L.x, L.z) + 0.8, L.z); v.camera.position.set(x, v.ground.at(x, z) + 1.2, z); v.controls.update(); v.camera.updateMatrixWorld(); const [sx, sy] = v.toScreen(L.x, 1, L.z); if (sx < 200 || sx > 800 || sy < 100 || sy > 520) continue; const p = v.onPlane(sx, sy); if (p && Math.hypot(p[0] - x, p[1] - z) < r - 5) return [sx, sy]; } return null; });
  expect(at).not.toBeNull(); await page.keyboard.press('e'); await page.mouse.click(at![0], at![1]); expect(await page.evaluate(() => window.cozy.editor.doc.things.length)).toBe(1);
});
test('houses stand level while one is dragged, and after a press in the middle of building', async ({ page }) => {
  await open(page); await go(page, 'mountains'); await look(page, [0, 22, 30], [-6, 0, 2]); await draw(page, box(-6, 4, 6, 5));
  await page.keyboard.press('m'); const [a, b] = await toScreen(page, [[-3, 9.25], [-14, -2]], 1); await page.mouse.move(...a); await page.mouse.down(); await page.mouse.move(...b, { steps: 6 }); await page.waitForTimeout(400);
  expect(await page.evaluate(() => window.cozy.editor.busy)).toBe(true); expect(Math.max(...await uneven(page))).toBeLessThan(1e-3); await page.screenshot({ path: 'test-results/b46-drag.png' }); await page.mouse.up(); await settle(page); expect(Math.max(...await uneven(page))).toBeLessThan(1e-3);
  await page.evaluate(() => { const e = window.cozy.editor; e.commit({ ...e.doc, nextId: 9, walls: [[-20, -26, 14, 12], [4, -14, 14, 12], [-22, 4, 12, 10]].map(([x, z, w, d], i) => ({ id: i + 1, closed: true, pts: [[x, z], [x + w, z], [x + w, z + d], [x, z + d]] as [number, number][] })) }); });
  await page.waitForTimeout(700); await page.reload(); await page.waitForFunction(() => !!window.cozy); await page.keyboard.press('m'); await page.mouse.move(500, 620); await page.mouse.down(); await page.waitForTimeout(500); await page.mouse.up(); await settle(page);
  const now = await uneven(page); expect(now).toHaveLength(3); expect(Math.max(...now)).toBeLessThan(1e-3);
});
test('walls and small things on a steep bank hold together', async ({ page }) => {
  await open(page); await go(page, 'mountains');
  await page.evaluate(() => { const e = window.cozy.editor, q = (id: number, x: number, z: number) => ({ id, closed: true, pts: [[x, z], [x + 6, z], [x + 6, z + 6], [x, z + 6]] as [number, number][] }); e.commit({ ...e.doc, nextId: 20, walls: [q(1, -19, -26), q(2, -4, -26), { id: 3, closed: false, pts: [[-13, -23], [-4, -23]] }], things: [{ id: 5, kind: 'bush', x: -8, z: -19.5 }, { id: 6, kind: 'bush', x: -9.5, z: -19.3 }, { id: 7, kind: 'flowers', x: -8, z: -21 }, { id: 8, kind: 'lamp', x: -7.2, z: -18 }] }); });
  await look(page, [-8, 5, -12], [-8, 0.5, -22]); await settle(page); await page.waitForTimeout(600); await page.screenshot({ path: 'test-results/b46-bank.png' });
  expect(await page.evaluate(() => { const l = (window.cozy.view as never as { layer: { rough: Set<number>; bent: Set<number> } }).layer; return [l.rough.size, l.bent.size > 0]; })).toEqual([0, true]);
});
