import { expect, test } from '@playwright/test';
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
