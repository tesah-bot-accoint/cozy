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

// Problems found in the fifty-first review.
test('the rim of the land reaches down to the country and the water outside, however deep they lie', async ({ page }) => {
  await open(page); const bad: string[] = [];
  for (const place of [[0, 510], [-70, 390], [140, 510], [140, 90], 'snow', 'meadow', 'coast', 'mountains'] as const) {
    await page.evaluate((p) => { const e = window.cozy.editor; if (typeof p === 'string') e.goTo(p as never); else e.commit({ ...e.doc, place: [p[0], p[1]] }); }, place as never); await settle(page);
    const gap = await page.evaluate(() => {
      const v = window.cozy.view, l = v.land as any, rim = l.shown.find((m: any) => m.userData.rim), p = rim.geometry.getAttribute('position'), low = new Map<number, number>(); let most = -Infinity;
      for (let i = 0; i < p.count; i++) { const x = p.getX(i), z = p.getZ(i), y = p.getY(i) + v.ground.at(x, z), a = Math.round((Math.atan2(z, x) / Math.PI) * 360); low.set(a, Math.min(low.get(a) ?? 99, y)); }
      for (const [a, y] of low) { const t = (a / 360) * Math.PI; for (const r of [102.9, 104]) most = Math.max(most, y - Math.max(l.water.position.y, v.land.height(Math.cos(t) * r, Math.sin(t) * r))); }
      return most;
    });
    if (gap > -0.3) bad.push(`${place}: ${gap}`);
  }
  expect(bad).toEqual([]);
  await page.evaluate(() => { const e = window.cozy.editor; e.commit({ ...e.doc, place: [-70, 390] }); }); await settle(page);
  for (let i = 0; i < 2; i++) await look(page, [-130, 12, 67], [-85, 2, 45]); await settle(page); await page.screenshot({ path: 'test-results/area-rim.png' });
  await page.evaluate(() => window.cozy.editor.goTo('snow' as never)); await settle(page);
  for (let i = 0; i < 2; i++) await look(page, [-16, 10, -135], [-11, 2, -95]); await settle(page); await page.screenshot({ path: 'test-results/area-rim2.png' });
});
test('a wall goes on while the arrow keys travel, though the mouse is still, and stays straight', async ({ page }) => {
  await open(page);
  // Once on open ground, and once from a wall that stands there.
  for (const n of [0, 1]) {
    await page.evaluate((n) => { const e = window.cozy.editor; e.clear(); window.cozy.view.controls.target.set(0, 0.8, 0); window.cozy.view.camera.position.set(0, 16, 22); window.cozy.view.controls.update(); if (n) e.commit({ ...e.doc, nextId: e.doc.nextId + 1, walls: [{ id: e.doc.nextId, closed: false, pts: [[-4, -4], [-4, 4]] }] }); }, n); await settle(page);
    const [from, to] = await toScreen(page, [[-4, 0], [0, 0]], n ? 0.6 : 0);
    await page.mouse.move(...from); await page.mouse.down(); await page.mouse.move(...to, { steps: 6 });
    await page.keyboard.down('ArrowRight'); await expect.poll(() => page.evaluate(() => window.cozy.view.controls.target.x), { timeout: 30000 }).toBeGreaterThan(14); await page.keyboard.up('ArrowRight'); await settle(page);
    await page.mouse.up(); await settle(page); await page.screenshot({ path: `test-results/area-travel${n}.png` });
    const r = await page.evaluate(([x, y]) => { const e = window.cozy.editor, w = e.doc.walls[e.doc.walls.length - 1].pts, q = window.cozy.view.onPlane(x, y)!; const [a, b] = [w[0], w[w.length - 1]], l = Math.hypot(b[0] - a[0], b[1] - a[1]); return { end: b, q, off: Math.max(...w.map((p) => Math.abs((p[0] - a[0]) * (b[1] - a[1]) - (p[1] - a[1]) * (b[0] - a[0])) / l)) }; }, to);
    expect(r.end[0], `${n}`).toBeGreaterThan(12); expect(Math.hypot(r.end[0] - r.q[0], r.end[1] - r.q[1])).toBeLessThan(0.8); expect(r.off).toBeLessThan(0.3);
  }
});
test('dragging the picture against the edge neither zooms nor tilts it', async ({ page }) => {
  await open(page); for (let i = 0; i < 2; i++) await look(page, [0, 14, 110], [0, 1, 92]); await settle(page);
  const pose = () => page.evaluate(() => { const v = window.cozy.view, c = v.camera.position, t = v.controls.target; return [c.distanceTo(t), Math.hypot(t.x, t.z), Math.hypot(c.x - t.x, c.z - t.z)]; }), was = await pose();
  for (let i = 0; i < 4; i++) { await page.mouse.move(500, 500); await page.mouse.down({ button: 'middle' }); await page.mouse.move(500, 200, { steps: 5 }); await page.mouse.up({ button: 'middle' }); }
  const now = await pose(); expect(now[1]).toBeLessThanOrEqual(100.01); expect(Math.abs(now[2] - was[2])).toBeLessThan(1.5);
});
