import { expect, test } from '@playwright/test';
import { draw, look, open, settle, toScreen, walls, type P } from './app.ts';

type Page = import('@playwright/test').Page;
const HOUSE: P[] = [[-4, -3], [4, -3], [4, 3], [-4, 3], [-4, -3]];
const roofs = (page: Page) => page.evaluate(() => { window.cozy.editor.finish(); return window.cozy.editor.world.roofs().length; });
/** Is any roof drawn? Counted by what the renderer would show. */
const drawn = (page: Page) => page.evaluate(() => { let n = 0; window.cozy.view.scene.traverseVisible((o) => { if ((o as unknown as { isInstancedMesh?: boolean }).isInstancedMesh && o.parent?.userData.roof) n++; }); return n; });
const doc = (page: Page) => page.evaluate(() => JSON.stringify(window.cozy.editor.doc));
const lift = '#lift';

test('the button lifts all roofs and puts them back, without touching the scene', async ({ page }) => {
  const errors = await open(page);
  await draw(page, HOUSE); await settle(page);
  const was = await doc(page);
  expect(await drawn(page)).toBe(1);
  await expect(page.locator(lift)).toHaveAttribute('aria-pressed', 'false');
  await page.click(lift); await settle(page);
  await expect(page.locator(lift)).toHaveAttribute('aria-pressed', 'true');
  expect(await drawn(page)).toBe(0); expect(await roofs(page)).toBe(1);
  await page.screenshot({ path: 'test-results/lifted.png' });
  await page.keyboard.press('r'); await settle(page);
  expect(await drawn(page)).toBe(1); expect(await doc(page)).toBe(was);
  expect(errors).toEqual([]);
});

test('with the roofs off, walls inside can be drawn, moved, given a door and erased', async ({ page }) => {
  await open(page); await look(page, [0, 18, 14], [0, 0, 0]);
  await draw(page, HOUSE); await page.click(lift);
  await draw(page, [[0, -3], [0, 3]]);
  expect(await walls(page)).toBe(2); expect(await page.evaluate(() => { window.cozy.editor.finish(); return window.cozy.editor.world.rooms.list.length; })).toBe(2);
  expect(await drawn(page)).toBe(0);
  await settle(page); await page.screenshot({ path: 'test-results/inside.png' });
  const inner = () => page.evaluate(() => window.cozy.editor.doc.walls[1]?.pts.map((p) => p[0]));
  const [top] = await toScreen(page, [[0, 0]], 2.3);
  await page.click('#tool-move'); const [to] = await toScreen(page, [[1.5, 0]], 2.3);
  await page.mouse.move(...top); await page.mouse.down(); await page.mouse.move(...to, { steps: 8 }); await page.mouse.up();
  for (const x of (await inner())!) expect(x).toBeGreaterThan(1.2);
  await page.click('#tool-build'); await look(page, [-9, 9, 0], [1, 0.5, 0]);
  const [low] = await toScreen(page, [[1.25, 0]], 0.5); await page.mouse.click(...low);
  expect(await page.evaluate(() => window.cozy.editor.doc.openings.map((o) => [o.wall === window.cozy.editor.doc.walls[1].id, o.kind]))).toEqual([[true, 'door']]);
  await settle(page); await page.screenshot({ path: 'test-results/inside-door.png' });
  await page.click('#tool-erase'); const [face] = await toScreen(page, [[1.25, 1.8]], 1.5); await page.mouse.click(...face);
  expect(await walls(page)).toBe(1);
});

test('with the roofs back on, what they hide is safe again; new houses get hidden roofs while they are off', async ({ page }) => {
  await open(page); await look(page, [0, 18, 14], [0, 0, 0]);
  await draw(page, HOUSE); await draw(page, [[0, -3], [0, 3]]); await page.click('#tool-erase');
  const [top] = await toScreen(page, [[0, 0]], 2.3);
  await page.click(lift); await page.click(lift); await page.mouse.click(...top);
  expect(await walls(page)).toBe(2);
  await page.click(lift); await page.click('#tool-build'); await draw(page, [[6, -2], [9, -2], [9, 2], [6, 2], [6, -2]]);
  expect(await roofs(page)).toBe(2); await settle(page); expect(await drawn(page)).toBe(0);
  await page.click('#undo'); await page.click('#redo'); await settle(page); expect(await drawn(page)).toBe(0);
  await page.click(lift); await settle(page); expect(await drawn(page)).toBe(2);
  await page.click(lift); await page.reload(); await page.waitForFunction(() => !!window.cozy); await settle(page);
  expect(await drawn(page)).toBe(2);
});

test('a pressed button stays readable under the pointer', async ({ page }) => {
  await open(page);
  for (const id of ['#lift', '#tool-move']) {
    await page.click(id);
    const colours = () => page.locator(id).evaluate((b) => [getComputedStyle(b).color, getComputedStyle(b).backgroundColor]);
    const over = await colours(); await page.mouse.move(5, 300);
    expect(over).toEqual(await colours());
  }
});
