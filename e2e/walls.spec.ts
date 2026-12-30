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
