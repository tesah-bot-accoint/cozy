import { expect, test, type Page } from '@playwright/test';
import { circle, draw, open, settle, stones, toScreen, walls } from './app.ts';

test('dragging draws straight, curved and crossing walls', async ({ page }) => {
  const errors = await open(page);
  await draw(page, [[-6, -3], [4, -3]]);
  expect(await walls(page)).toBe(1);
  const one = await stones(page);
  expect(one).toBeGreaterThan(50);
  await draw(page, [[-2, -6], [-1, 2]]);
  await draw(page, circle(2, 2, 2.5));
  expect(await walls(page)).toBe(3);
  expect(await page.evaluate(() => window.cozy.editor.doc.walls.map((w) => w.closed))).toEqual([false, false, true]);
  await settle(page);
  await page.screenshot({ path: 'test-results/walls.png' });
  expect(errors).toEqual([]);
});

test('the wall appears while the mouse is still down, under the pointer', async ({ page }) => {
  await open(page);
  const [a, b] = await toScreen(page, [[-4, 1], [3, 1]]);
  await page.mouse.move(...a); await page.mouse.down(); await page.mouse.move(...b, { steps: 8 });
  await settle(page);
  expect(await stones(page)).toBeGreaterThan(30);
  expect(await walls(page)).toBe(0); // not recorded yet
  const near = await page.evaluate(() => window.cozy.editor.world.nearestWall(3, 1, 0.5));
  expect(near).not.toBeNull();
  await page.keyboard.press('Escape');
  expect(await stones(page)).toBe(0);
  await page.mouse.up();
  expect(await walls(page)).toBe(0);
});

test('a click on the ground builds nothing, erase takes a wall down', async ({ page }) => {
  await open(page);
  const [g] = await toScreen(page, [[0, 4]]);
  await page.mouse.click(...g);
  expect(await walls(page)).toBe(0);
  await draw(page, [[-4, 0], [4, 0]]);
  await page.click('#tool-erase');
  const [w] = await toScreen(page, [[0, 0.2]], 1);
  await page.mouse.click(...w);
  expect(await walls(page)).toBe(0);
  expect(await stones(page)).toBe(0);
});

test('right-drag turns the board without building', async ({ page }) => {
  await open(page);
  const before = await page.evaluate(() => window.cozy.view.camera.position.toArray());
  await page.mouse.move(400, 300); await page.mouse.down({ button: 'right' }); await page.mouse.move(550, 330, { steps: 5 }); await page.mouse.up({ button: 'right' });
  expect(await page.evaluate(() => window.cozy.view.camera.position.toArray())).not.toEqual(before);
  expect(await walls(page)).toBe(0);
});

test('a stroke that ends or starts on a wall face joins that wall and otherwise stays under the pointer', async ({ page }) => {
  await open(page);
  await draw(page, [[-5, 0], [5, 0]]);
  const [ground, side] = await toScreen(page, [[0, 5], [3, 5]]), [face, face2] = await toScreen(page, [[0, 0.25], [3, 0.25]], 1.8);
  await page.mouse.move(...ground); await page.mouse.down(); await page.mouse.move(...face, { steps: 12 }); await page.mouse.up();
  await page.mouse.move(...face2); await page.mouse.down(); await page.mouse.move(...side, { steps: 12 }); await page.mouse.up();
  const w = await page.evaluate(() => window.cozy.editor.doc.walls.slice(1).map((q) => [q.pts[0], q.pts[q.pts.length - 1]]));
  const near = (p: readonly number[], x: number, z: number) => expect(Math.hypot(p[0] - x, p[1] - z)).toBeLessThan(0.35);
  near(w[0][0], 0, 5); near(w[0][1], 0, 0);
  near(w[1][0], 3, 0); near(w[1][1], 3, 5);
});
test('dragging from between the tool buttons selects no text', async ({ page }) => {
  await open(page);
  const b = (await page.locator('#tools').boundingBox())!, m = (await page.locator('#tool-move').boundingBox())!;
  for (const [x, y] of [[m.x - 2, m.y + m.height / 2], [m.x + m.width / 2, b.y + 2], [m.x + m.width + 2, b.y + b.height - 2]]) {
    await page.mouse.move(x, y); await page.mouse.down(); await page.mouse.move(500, 300, { steps: 5 });
    expect(await page.evaluate(() => String(getSelection()))).toBe('');
    await page.mouse.up();
  }
});
test('the board comes back by itself after the graphics card was reset', async ({ page }) => {
  await open(page); await draw(page, circle(0, 0, 3)); await settle(page);
  // A picture of an empty screen takes far fewer bytes.
  const drawn = () => page.locator('#view').screenshot().then((b) => b.length);
  const before = await drawn();
  await page.evaluate(() => new Promise<void>((done) => {
    const v = window.cozy.view, x = v.renderer.getContext().getExtension('WEBGL_lose_context')!;
    v.canvas.addEventListener('webglcontextrestored', () => setTimeout(done, 1500));
    x.loseContext(); setTimeout(() => x.restoreContext(), 300);
  }));
  expect(await drawn()).toBeGreaterThan(before * 0.9);
});
test('Erase lets go of a wall if the mouse is dragged off it', async ({ page }) => {
  await open(page); await draw(page, [[-4, 0], [4, 0]]); await page.keyboard.press('e');
  const [w, g, v] = [...await toScreen(page, [[0, 0.2]], 1), ...await toScreen(page, [[0, 6]]), ...await toScreen(page, [[1, 0.2]], 1)];
  await page.mouse.move(...w); await page.mouse.down(); await page.mouse.move(...g, { steps: 5 }); await page.mouse.up();
  expect(await walls(page)).toBe(1);
  // A slip of the hand along the same wall is still a click on it.
  await page.mouse.move(...w); await page.mouse.down(); await page.mouse.move(...v, { steps: 3 }); await page.mouse.up();
  expect(await walls(page)).toBe(0);
});
test('shortcuts work with a keyboard that has no Latin letters', async ({ page }) => {
  await open(page); await draw(page, [[-4, 0], [4, 0]]);
  const press = (key: string, code: string, ctrlKey = false, shiftKey = false) => page.evaluate((o) => { dispatchEvent(new KeyboardEvent('keydown', { ...o, cancelable: true })); }, { key, code, ctrlKey, shiftKey });
  await press('я', 'KeyZ', true); expect(await walls(page)).toBe(0);
  await press('Я', 'KeyZ', true, true); expect(await walls(page)).toBe(1);
  await press('ь', 'KeyM'); expect(await page.evaluate(() => window.cozy.editor.tool)).toBe('move');
  // A Latin layout decides for itself which key is Z.
  await press('y', 'KeyZ', true); expect(await walls(page)).toBe(1);
});
/** Look from here, then drag from one spot (x, height, z) to the next, by a hand that shakes a little. */
async function from(page: Page, eye: number[]) {
  await page.evaluate((e) => { const c = window.cozy.view.camera; c.position.set(e[0], e[1], e[2]); c.lookAt(0, 0.8, 0); c.updateMatrixWorld(); }, eye);
}
async function drag3(page: Page, spots: number[][], shake = 1) {
  const p = await page.evaluate((q) => q.map(([x, y, z]) => window.cozy.view.toScreen(x, y, z)), spots);
  await page.mouse.move(p[0][0], p[0][1]); await page.mouse.down();
  for (let i = 1; i < p.length; i++) for (let k = 1; k <= 25; k++) {
    const t = k / 25, j = k < 25 ? shake : 0;
    await page.mouse.move(p[i - 1][0] + (p[i][0] - p[i - 1][0]) * t + j * Math.sin(k * 1.3), p[i - 1][1] + (p[i][1] - p[i - 1][1]) * t + j * Math.cos(k * 1.7));
  }
  await page.mouse.up();
}
const newest = (page: Page) => page.evaluate(() => window.cozy.editor.doc.walls.at(-1)!.pts.map((p) => [p[0], p[1]]));
/** How far the wall strays from the line through these corners. */
const strays = (pts: number[][], c: number[][]) => Math.max(...pts.map(([x, z]) => Math.min(...c.slice(1).map((b, i) => {
  const a = c[i], dx = b[0] - a[0], dz = b[1] - a[1], t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (z - a[1]) * dz) / (dx * dx + dz * dz)));
  return Math.hypot(x - a[0] - dx * t, z - a[1] - dz * t);
}))));

test('a wall drawn from the face or top of another one is straight, and closes the house', async ({ page }) => {
  test.setTimeout(240_000);
  await open(page);
  const bad: string[] = [];
  for (const [name, eye] of [['default', [11, 13, 19]], ['front', [0, 9, 18]], ['low', [4, 4, 16]], ['side', [5, 14, 18]]] as [string, number[]][]) for (const y of [0.05, 0.6, 1.2, 1.8, 2.38]) {
    await page.evaluate(() => { const e = window.cozy.editor; e.reset(); e.commit({ ...e.doc, nextId: 2, walls: [{ id: 1, pts: [[-3, 2], [-3, -2], [3, -2], [3, 2]], closed: false }] }); });
    await from(page, eye);
    // At the top the pointer is on the crown of the wall, lower down on the round end of it.
    const z = y > 2 ? 2 : 2.2;
    await drag3(page, [[-3, y, z], [3, y, z]]);
    const pts = await newest(page), off = strays(pts, [[-3, 2.1], [3, 2.1]]), roofs = await page.evaluate(() => { window.cozy.editor.finish(); return window.cozy.editor.world.roofs().length; });
    if (off > 0.35 || roofs !== 1) bad.push(`${name} ${y}: ${off.toFixed(2)} m off, ${roofs} roofs`);
  }
  expect(bad).toEqual([]);
});
test('extending a wall, turning a corner from it and ending on its top all go where the pointer goes', async ({ page }) => {
  await open(page);
  const bad: string[] = [];
  for (const [name, spots] of Object.entries({
    extend: [[3.9, 1.8, 0.2], [8, 0, 0]], 'extend from the top': [[3.9, 2.38, 0], [8, 0, 0]], corner: [[-4, 2.38, 0], [-4, 0, 5]],
    'from behind onto the top': [[1, 0, -5], [0, 2.38, 0]], 'onto the face': [[1, 0, 6], [0, 1.6, 0.25]],
    'from the top round a corner': [[4, 2.38, 0], [4, 0, 5], [-2, 0, 5]], 'round a corner onto the face': [[6, 0, 6], [0, 0, 6], [0, 1.6, 0.25]],
  })) {
    await page.evaluate(() => { const e = window.cozy.editor; e.reset(); e.commit({ ...e.doc, nextId: 2, walls: [{ id: 1, pts: [[-4, 0], [4, 0]], closed: false }] }); });
    await drag3(page, spots);
    const off = strays(await newest(page), spots.map((p) => [p[0], p[2]]));
    if (off > 0.35) bad.push(`${name}: ${off.toFixed(2)} m off`);
  }
  expect(bad).toEqual([]);
});
