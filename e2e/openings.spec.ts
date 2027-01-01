import { expect, test, type Page } from '@playwright/test';
import { draw, open, settle, toScreen, walls, type P } from './app.ts';

const scene = (page: Page) => page.evaluate(() => { const e = window.cozy.editor; e.finish(); return JSON.stringify(e.world.stones()); });
const kinds = (page: Page) => page.evaluate(() => { const e = window.cozy.editor; e.finish(); return e.world.openings().map((o) => o.kind); });
/** Click a point on the front of a wall that runs along z = `z`. */
async function click(page: Page, x: number, y: number, z: number) { const [s] = await toScreen(page, [[x, z + 0.25]] as P[], y); await page.mouse.click(...s); }

test('clicking a wall cuts a door low down and a window higher up, clicking them again heals it', async ({ page }) => {
  const errors = await open(page);
  await draw(page, [[-4, 2], [4, 2]]);
  const whole = await scene(page);
  await click(page, -1.5, 0.4, 2); expect(await kinds(page)).toEqual(['door']);
  await click(page, 1.5, 1.4, 2); expect(await kinds(page)).toEqual(['door', 'window']);
  expect(await scene(page)).not.toBe(whole);
  await settle(page); await page.screenshot({ path: 'test-results/openings.png' });
  await click(page, -1.5, 1.2, 2); expect(await kinds(page)).toEqual(['window']);
  await click(page, 1.5, 1.4, 2); expect(await kinds(page)).toEqual([]);
  expect(await scene(page)).toBe(whole);
  await page.click('#undo'); expect(await kinds(page)).toEqual(['window']);
  expect(errors).toEqual([]);
});
test('a click on a roof does not cut the wall hidden under it, a click where there is no room says so', async ({ page }) => {
  await open(page);
  await draw(page, [[-3, -3], [3, -3], [3, 3], [-3, 3], [-3, -3]]);
  expect(await page.evaluate(() => { window.cozy.editor.finish(); return window.cozy.editor.world.roofs().length; })).toBe(1);
  const [s] = await toScreen(page, [[0, 0]], 4); await page.mouse.click(...s);
  expect(await kinds(page)).toEqual([]);
  await click(page, 0, 0.5, 3); expect(await kinds(page)).toEqual(['door']);
  await page.click('#clear');
  await draw(page, [[0, 0], [1, 0]]); expect(await walls(page)).toBe(1);
  await click(page, 0.5, 0.5, 0); expect(await kinds(page)).toEqual([]);
  await expect(page.locator('#hint')).toContainText('room');
});
test('Erase and Move leave a wall alone that is hidden behind a roof', async ({ page }) => {
  await open(page);
  await draw(page, [[-2.5, -2], [2.5, -2], [2.5, 2], [-2.5, 2], [-2.5, -2]]);
  const doc = () => page.evaluate(() => { window.cozy.editor.finish(); return JSON.stringify(window.cozy.editor.doc.walls); }), before = await doc();
  const [[x, y]] = await toScreen(page, [[0, 0.3]], 3.6);
  await page.click('#tool-move');
  await page.mouse.move(x, y); await page.mouse.down(); await page.mouse.move(x + 60, y + 40, { steps: 5 }); await page.mouse.up();
  expect(await doc()).toBe(before);
  await page.click('#tool-erase');
  await page.mouse.click(x, y);
  expect(await doc()).toBe(before);
  // The wall itself can still be erased where it shows.
  await click(page, 0, 0.5, 2);
  expect(await walls(page)).toBe(0);
});
test('a shaky click on a wall still cuts a door, a real drag from it still draws', async ({ page }) => {
  await open(page); await draw(page, [[-4, 0], [4, 0]]);
  const doors = () => page.evaluate(() => window.cozy.editor.doc.openings.length);
  const [[x, y]] = await toScreen(page, [[0, 0.25]], 0.5);
  for (const [dx, dy] of [[3, 0], [6, 0], [-10, 0], [0, 8], [7, 7], [-11, 11], [16, 0]]) {
    await page.mouse.move(x, y); await page.mouse.down(); await page.mouse.move(x + dx, y + dy, { steps: 4 }); await page.mouse.up();
    expect([dx, dy, await doors(), await walls(page)]).toEqual([dx, dy, 1, 1]);
    await page.keyboard.press('Control+z'); expect(await doors()).toBe(0);
  }
  await page.mouse.move(x, y); await page.mouse.down(); await page.mouse.move(x, y + 90, { steps: 8 }); await page.mouse.up();
  expect([await doors(), await walls(page)]).toEqual([0, 2]);
});
test('clicking the same spot near a corner again takes the door away that the first click made', async ({ page }) => {
  await open(page); await draw(page, [[-3, -2], [3, -2], [3, 3], [-3, 3], [-3, -2]]);
  const n = () => page.evaluate(() => window.cozy.editor.doc.openings.length);
  for (const [x, y] of [[-2.75, 0.5], [2.8, 0.5], [2.75, 1.4], [0, 0.5]]) {
    const [p] = await toScreen(page, [[x, 3.25]], y);
    for (const want of [1, 0, 1, 0]) { await page.mouse.click(...p); expect([x, y, await n()]).toEqual([x, y, want]); }
  }
  // A second door further along is still a second door.
  const [a, b] = await toScreen(page, [[-1.6, 3.25], [1.6, 3.25]], 0.5);
  await page.mouse.click(...a); await page.mouse.click(...b); expect(await n()).toBe(2);
});
test('frames fill their holes, so no light gets in beside them', async ({ page }) => {
  await open(page); await draw(page, [[-4, 0], [4, 0]]);
  const [a, b] = await toScreen(page, [[-2, 0.25]], 0.5).then(async (q) => [q[0], (await toScreen(page, [[2, 0.25]], 1.4))[0]]);
  await page.mouse.click(...a); await page.mouse.click(...b); await settle(page);
  const holes = await page.evaluate(() => {
    const { editor, view } = window.cozy, out: number[][] = [];
    for (const o of editor.world.openings()) view.scene.traverse((g) => {
      const m = g as unknown as { isMesh?: boolean; geometry: { computeBoundingBox(): void; boundingBox: { min: { x: number; y: number }; max: { x: number; y: number } } } };
      if (!m.isMesh || !g.parent || Math.hypot(g.parent.position.x - o.x, g.parent.position.z - o.z) > 1e-6 || g !== g.parent.children[0]) return;
      m.geometry.computeBoundingBox(); const q = m.geometry.boundingBox;
      out.push([q.max.x - q.min.x - o.width, g.parent.position.y + q.max.y - o.y1, o.y0 - g.parent.position.y - q.min.y]);
    });
    return out;
  });
  expect(holes).toHaveLength(2);
  for (const h of holes) for (const more of h) expect(more).toBeGreaterThanOrEqual(0);
});
test('a second click between two doors takes away the one the first click made', async ({ page }) => {
  await open(page); await draw(page, [[-4, 0], [4, 0]]);
  const ids = () => page.evaluate(() => window.cozy.editor.doc.openings.map((o) => o.id)), [a, ...spots] = await toScreen(page, [[0, 0.25], ...[0.6, 0.64, 0.68, 0.7, 0.72, 0.76, 0.8, 1].map((x): [number, number] => [x, 0.25])], 0.3);
  await page.mouse.click(...a); const old = await ids(); expect(old).toHaveLength(1);
  for (const b of spots) { await page.mouse.click(...b); expect(await ids()).toHaveLength(2); await page.mouse.click(...b); expect(await ids()).toEqual(old); }
});
