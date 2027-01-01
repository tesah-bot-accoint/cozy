import { expect, test } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { circle, draw, look, open, settle, toScreen, type P } from './app.ts';

const roofs = (page: import('@playwright/test').Page) => page.evaluate(() => { window.cozy.editor.finish(); return window.cozy.editor.world.roofs().map((r) => [...r.outline]); });

test('square, L-shaped and round loops drawn by mouse get roofs', async ({ page }) => {
  const errors = await open(page);
  await look(page, [0, 26, 22], [0, 0, 0]);
  await draw(page, [[-9, -3], [-4, -3], [-4, 2], [-9, 2], [-9, -3]]);
  expect(await roofs(page)).toHaveLength(1);
  await draw(page, [[-1.5, -4], [4, -4], [4, -1], [1.5, -1], [1.5, 2], [-1.5, 2], [-1.5, -4]]);
  await draw(page, circle(8, 0, 2.2));
  await draw(page, [[-8, 5], [2, 6]]);
  expect(await roofs(page)).toHaveLength(3);
  await settle(page); await page.screenshot({ path: 'test-results/roofs-top.png' });
  await look(page, [-6, 6, 16], [0, 1.5, 0]);
  await settle(page); await page.screenshot({ path: 'test-results/roofs-low.png' });
  expect(errors).toEqual([]);
});

test('dragging a wall with the Move tool reshapes the roof', async ({ page }) => {
  await open(page);
  const c: P[] = [[-3, -3], [3, -3], [3, 3], [-3, 3], [-3, -3]];
  await draw(page, c);
  const before = Math.max(...(await roofs(page))[0].filter((_, i) => i % 2 === 1));
  await page.click('#tool-move');
  const [[x0, y0], [x1, y1]] = [...(await toScreen(page, [[0, 3.25]], 1)), ...(await toScreen(page, [[0, 6.25]], 1))];
  await page.mouse.move(x0, y0); await page.mouse.down(); await page.mouse.move(x1, y1, { steps: 10 });
  await settle(page);
  const during = Math.max(...(await roofs(page))[0].filter((_, i) => i % 2 === 1));
  await page.mouse.up();
  expect(during).toBeGreaterThan(before + 2.5);
  expect(Math.max(...(await roofs(page))[0].filter((_, i) => i % 2 === 1))).toBeCloseTo(during, 1);
  await settle(page); await page.screenshot({ path: 'test-results/roof-moved.png' });
});
test('no sunlight gets through a roof', async ({ page }) => {
  await open(page); await draw(page, [[-3, -3], [3, -3], [3, 3], [-3, 3], [-3, -3]]); await settle(page);
  // Look straight down at the floor from just under the roof: in full shade, nothing there is bright.
  const lit = await page.evaluate(async () => {
    const v = window.cozy.view, gl = v.renderer.getContext(), w = v.canvas.width, h = v.canvas.height, px = new Uint8Array(w * h * 4);
    v.camera.position.set(0, 2.3, 0.01); v.controls.target.set(0, 0, 0); v.camera.lookAt(0, 0, 0); v.camera.updateMatrixWorld();
    v.renderer.shadowMap.needsUpdate = true; v.renderer.render(v.scene, v.camera); gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, px);
    const light = Array.from({ length: w * h }, (_, i) => px[4 * i] + px[4 * i + 1] + px[4 * i + 2]), mid = [...light].sort((a, b) => a - b)[light.length >> 1];
    return { mid, share: light.filter((q) => q > mid * 1.25).length / light.length };
  });
  expect(lit.mid).toBeGreaterThan(20);
  expect(lit.share).toBeLessThan(0.0005);
});
test('no specks of sunlight under the eaves of a sloppy house', async ({ page }) => {
  await open(page);
  const specks = await page.evaluate((doc) => {
    const { editor, view: v } = window.cozy, gl = v.renderer.getContext(), w = v.canvas.width, h = v.canvas.height;
    editor.commit(doc); editor.finish(); v.ripen();
    v.camera.position.set(11 * Math.cos(2.17), 3.4, 11 * Math.sin(2.17)); v.camera.lookAt(0, 1.3, 0); v.camera.updateMatrixWorld();
    const shot = () => { const px = new Uint8Array(w * h * 4); v.renderer.shadowMap.needsUpdate = true; v.renderer.render(v.scene, v.camera); gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, px); return px; };
    const now = shot();
    // The same with everything that makes up the roofs throwing shadow from both of its sides.
    v.scene.traverse((o) => { const m = (o as unknown as { material?: { flatShading?: boolean; shadowSide: number } }).material; if (m?.flatShading) m.shadowSide = 2; });
    const shade = shot(), light = (p: Uint8Array, i: number) => p[i] + p[i + 1] + p[i + 2];
    let n = 0, seen = 0;
    for (let i = 0; i < now.length; i += 4) { if (light(now, i) - light(shade, i) > 60) n++; if (light(now, i) > 0) seen++; }
    return { n, seen };
  }, JSON.parse(readFileSync('tests/data/sloppy.json', 'utf8')));
  expect(specks.seen).toBeGreaterThan(100_000);
  expect(specks.n).toBe(0);
});
