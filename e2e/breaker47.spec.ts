import { expect, test } from '@playwright/test';
import { draw, look, open, settle, type P } from './app.ts';

// Problems found in the forty-seventh review: hills.
type Page = import('@playwright/test').Page;
const box = (x: number, z: number, w: number, d: number): P[] => [[x, z], [x + w, z], [x + w, z + d], [x, z + d], [x, z]];
/** Until every stone follows the ground. */
const fitted = async (page: Page) => { await settle(page); await page.waitForFunction(() => { const l = (window.cozy.view as any).layer; return l && !l.rough.size; }); await settle(page); };
/** Everything drawn of the stones and of the land around, number for number. Triangles may come in any order. */
const drawn = (page: Page) => page.evaluate(() => {
  const v = window.cozy.view as any, mix = (h: number, a: number) => (Math.imul(h, 31) + Math.round(a * 1e6)) | 0;
  const stones = [...v.layer.stones].map(([t, m]: [number, any]) => {
    const i = m.geometry.index.array, b = m.geometry.getAttribute('position').data, all: number[] = [];
    for (let q = 0; q < i.length; q += 3) { let h = 7; for (let k = 0; k < 3; k++) for (let c = 0; c < b.stride; c++) h = mix(h, b.array[i[q + k] * b.stride + c]); all.push(h); }
    return `${t}: ${i.length} ${all.sort((p, q) => p - q).reduce(mix, 7)}`;
  }).sort();
  return { stones, land: [...v.land.soil.getAttribute('position').array].reduce(mix, 7) };
});

test('a garden wall beside a house in the mountains does not hold up the page, nor does reloading', async ({ page }) => {
  const errors = await open(page); await page.click('#map-open'); await page.click('[data-region=mountains]'); await look(page, [0, 40, 34], [0, 0, 0]);
  await draw(page, box(-5.4, 9.1, 6, 5)); await draw(page, [[-5.8, 17], [-14.2, 18.2]]);
  expect(await page.evaluate(() => window.cozy.editor.doc.walls.length)).toBe(2);
  const t = Date.now(); await fitted(page); expect(Date.now() - t).toBeLessThan(6000);
  await page.screenshot({ path: 'test-results/b47-garden.png' });
  const now = await drawn(page); await page.reload(); await page.waitForFunction(() => !!window.cozy); await fitted(page);
  expect(await drawn(page)).toEqual(now); expect(errors).toEqual([]);
});
test('undo on hills brings back exactly what was drawn', async ({ page }) => {
  await open(page);
  for (const region of ['mountains', 'coast']) {
    await page.evaluate((r) => { window.cozy.editor.reset(); window.cozy.editor.goTo(r as never); }, region); const seen = [];
    const walls = [[-36, -8, 6, 7], [2, -16, 7, 6], [18, -15, 8, 8], [-20, 20, 7, 7], [26, -20, 5, 5]].map(([x, z, w, d], i) => ({ id: i + 1, closed: true, pts: box(x, z, w, d).slice(0, 4) }));
    for (let n = 1; n <= walls.length; n++) { await page.evaluate((w) => { const e = window.cozy.editor; e.commit({ ...e.doc, nextId: 20, walls: w as never }); }, walls.slice(0, n)); await fitted(page); seen.push(await drawn(page)); }
    for (let n = walls.length - 2; n >= 0; n--) { await page.keyboard.press('Control+z'); await fitted(page); expect(await drawn(page), `${region}, back to ${n + 1}`).toEqual(seen[n]); }
  }
});

// Found in the forty-eighth review.
test('the camera stays above the ground while a house is dragged, and the house under the pointer', async ({ page }) => {
  const errors = await open(page); await page.evaluate(() => { const e = window.cozy.editor; e.goTo('mountains' as never); e.commit({ ...e.doc, nextId: 2, walls: [{ id: 1, closed: true, pts: [[-11.54, -18.641], [-0.854, -18.641], [-0.854, -7.089], [-11.54, -7.089]] }] }); });
  await settle(page);
  // Twice: the first time the camera rides up or down with the ground it comes to.
  for (let i = 0; i < 2; i++) await look(page, [-0.745, 1.536, -21.089], [-4.396, 0.73, -15.546]);
  await settle(page);
  const over = () => page.evaluate(() => { const v = window.cozy.view, c = v.camera.position; return c.y - v.ground.at(c.x, c.z); }), corner = () => page.evaluate(() => window.cozy.editor.world.doc.walls[0].pts[1]);
  expect(await over()).toBeGreaterThan(1); await page.click('#tool-move'); const [x0, y0] = [123, 389]; await page.mouse.move(x0, y0); await page.mouse.down(); const low: number[] = [], way: number[][] = [];
  for (let i = 1; i <= 15; i++) { await page.mouse.move(x0 + ((478 - x0) * i) / 15, y0 + ((265 - y0) * i) / 15); await settle(page); low.push(await over()); way.push([...(await corner())]); }
  await page.screenshot({ path: 'test-results/b47-drag.png' });
  expect(Math.min(...low)).toBeGreaterThan(0.5);
  // Lifting the camera pushes the house nowhere: it goes where it went without, and stays put while the hand is still.
  expect(way[14][0]).toBeCloseTo(-4.1, 0); expect(way[14][1]).toBeCloseTo(-14.7, 0);
  await page.mouse.move(478, 265); await settle(page); const held = await corner(); expect(Math.hypot(held[0] - way[14][0], held[1] - way[14][1])).toBeLessThan(0.05);
  const y = await page.evaluate(() => window.cozy.view.camera.position.y); await page.mouse.up(); await settle(page); await page.screenshot({ path: 'test-results/b47-dropped.png' });
  expect(await over()).toBeGreaterThan(0.5); expect(await corner()).toEqual(held);
  expect(Math.abs((await page.evaluate(() => window.cozy.view.camera.position.y)) - y)).toBeLessThan(0.5); expect(errors).toEqual([]);
});
