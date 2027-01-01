import { expect, test } from '@playwright/test';
import { draw, look, open, settle, toScreen, type P } from './app.ts';

// Problems found in the thirty-second review.
type Page = import('@playwright/test').Page;
const HOUSE: P[] = [[-4, -3], [3, -3], [3, 3], [-4, 3], [-4, -3]];
const things = (page: Page) => page.evaluate(() => window.cozy.editor.doc.things.map((t) => [t.x, t.z] as [number, number]));
/** Press, slip by so many pixels, let go. */
const slip = async (page: Page, [x, y]: P, by: number) => { await page.mouse.move(x, y); await page.mouse.down(); await page.mouse.move(x + by, y, { steps: 3 }); await page.mouse.up(); };

test('a shaky click with a lamp is still a click', async ({ page }) => {
  await open(page); await page.click('#tool-lamp');
  for (const by of [6, 10, 15]) {
    const [foot] = await toScreen(page, [[0, 0]]), [half] = await toScreen(page, [[0, 0]], 1);
    await page.mouse.click(...foot); expect(await things(page)).toHaveLength(1);
    await slip(page, half, by); expect(await things(page), `${by} px`).toHaveLength(0);
  }
});

test('with the roofs on nothing is put down or lost under or behind one', async ({ page }) => {
  await open(page); await look(page, [0, 15, 20], [0, 0, 0]); await draw(page, HOUSE);
  const hint = page.locator('#hint'), [roof] = await toScreen(page, [[-0.5, 0]], 3);
  await page.click('#tool-lamp'); await slip(page, roof, 6); expect(await things(page)).toEqual([]); await expect(hint).toContainText('Lift the roofs');
  await draw(page, [[-8, 1], [7, 1]]);
  const row = await things(page); expect(row.length).toBeGreaterThan(0); for (const [x] of row) expect(x < -4 || x > 3).toBe(true);
  await expect(hint).toContainText('Lift the roofs');
  // Carried over the roof and let go there: it stays at the last spot in sight.
  await page.click('#tool-move'); const [a] = await toScreen(page, [row[0]], 1);
  await page.mouse.move(...a); await page.mouse.down(); await page.mouse.move(...roof, { steps: 12 }); await page.mouse.up();
  const now = (await things(page))[0]; expect(now[0]).toBeLessThan(-4); await expect(hint).toContainText('Lift the roofs');
  await page.click('#tool-path'); await page.mouse.move(roof[0] - 40, roof[1]); await page.mouse.down(); await page.mouse.move(roof[0] + 40, roof[1], { steps: 8 }); await page.mouse.up();
  expect(await page.evaluate(() => window.cozy.editor.doc.lanes.length)).toBe(0);
});

test('bricks stay in sight when the camera is far away', async ({ page }) => {
  await open(page); await page.click('#tool-brick'); await draw(page, [[-6, 1], [6, 1]]);
  await look(page, [0, 24, 42], [0, 0, 0]); await settle(page);
  // How much of the road shows bricks: compare with a picture in which the ground under them is bright green.
  const share = await page.evaluate(() => {
    const v = window.cozy.view, r = v.renderer, gl = r.getContext(), beds: any[] = [];
    v.scene.traverse((o: any) => { if (o.isMesh && !o.isInstancedMesh && o.material?.color?.getHexString() === '8d6f5c') beds.push(o); });
    const W = gl.drawingBufferWidth, H = gl.drawingBufferHeight, shot = () => { r.render(v.scene, v.camera); const p = new Uint8Array(W * H * 4); gl.readPixels(0, 0, W, H, gl.RGBA, gl.UNSIGNED_BYTE, p); return p; };
    const bed = beds[0], was = bed.material, a = shot(); bed.material = was.clone(); bed.material.color.set('#00ff00'); const b = shot();
    bed.visible = false; const c = shot(); bed.visible = true; bed.material = was; r.render(v.scene, v.camera);
    let bare = 0, all = 0;
    for (let i = 0; i < a.length; i += 4) { const g = Math.abs(a[i] - b[i]) + Math.abs(a[i + 1] - b[i + 1]) > 40; if (g) bare++; }
    // All of the road: bed or brick, against a picture without either.
    const bricks: any[] = []; v.scene.traverse((o: any) => { if (o.isInstancedMesh && o.visible && o.geometry.getAttribute('position').count === 30) bricks.push(o); });
    bricks.forEach((o) => { o.visible = false; }); bed.visible = false; const d = shot(); bricks.forEach((o) => { o.visible = true; }); bed.visible = true; r.render(v.scene, v.camera);
    for (let i = 0; i < a.length; i += 4) if (Math.abs(a[i] - d[i]) + Math.abs(a[i + 1] - d[i + 1]) + Math.abs(a[i + 2] - d[i + 2]) > 30) all++;
    return { bare, all, bricks: bricks.length, c: c.length };
  });
  await page.screenshot({ path: 'test-results/road-far.png' });
  expect(share.bricks).toBeGreaterThan(0); expect(share.all).toBeGreaterThan(300); expect(share.bare / share.all).toBeLessThan(0.5);
});
