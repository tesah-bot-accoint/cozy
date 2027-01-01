import { expect, test, type Page } from '@playwright/test';
import { draw, look, open, settle, toScreen, type P } from './app.ts';

const box = (x: number, z: number, w: number, d: number): P[] => [[x, z], [x + w, z], [x + w, z + d], [x, z + d], [x, z]];
const heights = (page: Page, pts: P[]) => page.evaluate((l) => l.map(([x, z]) => window.cozy.view.ground.at(x, z)), pts);

test('walls, a house, roads and things stand on the hills, where the mouse put them', async ({ page }) => {
  const errors = await open(page); await page.evaluate(() => window.cozy.editor.goTo('mountains')); await look(page, [0, 20, 30], [0, 0, 0]);
  const was = await heights(page, [[-8, -4], [0, 2], [8, -4], [-6, 9]]); expect(Math.max(...was) - Math.min(...was)).toBeGreaterThan(0.4);
  await draw(page, box(-5, -6, 8, 6)); const d = () => page.evaluate(() => window.cozy.editor.doc);
  const w = (await d()).walls[0]; expect(w.closed).toBe(true); expect(Math.min(...w.pts.map(([x, z]) => Math.hypot(x + 5, z + 6)))).toBeLessThan(0.4);
  // Level under the house once the mouse has let go.
  await settle(page); const under = await heights(page, [[-5, -6], [3, -6], [3, 0], [-5, 0], [-1, -3]]); expect(Math.max(...under) - Math.min(...under)).toBeLessThan(1e-3);
  await draw(page, [[-9, 5], [-2, 7], [6, 4], [12, 7]]); expect((await d()).walls).toHaveLength(2);
  // Doors and windows, with the height measured from the ground at that spot.
  const click = async (x: number, z: number, y = 0) => { const [q] = await toScreen(page, [[x, z]], y); await page.mouse.click(...q); };
  await click(-1, 0.25, 0.5); await click(-5.5, 6.25, 1.6); expect((await d()).openings.map((o) => o.kind)).toEqual(['door', 'window']);
  await page.click('#tool-lamp'); for (const [x, z] of [[8, -3], [0, 10], [-9, -4]]) await click(x, z);
  for (const [i, [x, z]] of [[8, -3], [0, 10], [-9, -4]].entries()) { const t = (await d()).things[i]; expect(Math.hypot(t.x - x, t.z - z)).toBeLessThan(0.1); }
  // Take a lamp by its lantern and move it; take one away again.
  await page.keyboard.press('m'); const [from] = await toScreen(page, [[8, -3]], 1.6), [to] = await toScreen(page, [[9, 1]], 1.6); await page.mouse.move(...from); await page.mouse.down(); await page.mouse.move(...to, { steps: 5 }); await page.mouse.up();
  expect(Math.hypot((await d()).things[0].x - 9, (await d()).things[0].z - 1)).toBeLessThan(0.4);
  await page.keyboard.press('e'); await click(0, 10, 1); expect((await d()).things).toHaveLength(2);
  await page.click('#tool-brick'); await draw(page, [[5, 2], [7, 0], [11, -2]]); expect((await d()).lanes).toHaveLength(1);
  await settle(page); await page.screenshot({ path: 'test-results/hills.png' }); await look(page, [-14, 7, 16], [0, 0.5, 2]); await settle(page); await page.screenshot({ path: 'test-results/hills-low.png' });
  // Gone again with the house: the ground is as it was.
  await page.evaluate(() => { while (window.cozy.editor.history.steps.length > 1 && window.cozy.editor.doc.walls.length) window.cozy.editor.undo(); window.cozy.editor.finish(); });
  expect(await heights(page, [[-8, -4], [0, 2], [8, -4], [-6, 9]])).toEqual(was); expect(errors).toEqual([]);
});
test('the camera rides over the hills and never goes into the ground', async ({ page }) => {
  await open(page); await page.evaluate(() => window.cozy.editor.goTo('mountains'));
  for (let i = 0; i < 40; i++) {
    const over = await page.evaluate((i) => { const v = window.cozy.view, a = i * 0.7, r = 4 + (i % 8) * 4; v.controls.target.set(r * Math.cos(a), 0.8, r * Math.sin(a)); v.camera.position.set(r * Math.cos(a) + 5, 1, r * Math.sin(a) + 3); v.controls.update(); const c = v.camera.position; return c.y - v.ground.at(c.x, c.z); }, i);
    expect(over).toBeGreaterThan(0.5);
  }
});
