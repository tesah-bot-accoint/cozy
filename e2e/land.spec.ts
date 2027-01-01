import { expect, test, type Page } from '@playwright/test';
import { draw, look, open, settle, walls } from './app.ts';

const place = (page: Page) => page.evaluate(() => window.cozy.editor.doc.place ?? null);
const openMap = async (page: Page) => { await page.click('#map-open'); await expect(page.locator('#map')).toBeVisible(); };
/** Wait until the whole map is drawn. */
const drawn = (page: Page) => expect(page.locator('#map canvas')).toHaveAttribute('data-done', 'true', { timeout: 20000 });
const clickMap = async (page: Page, x: number, z: number) => { const b = (await page.locator('#map canvas').boundingBox())!; await page.mouse.click(b.x + ((x + 1200) / 2400) * b.width, b.y + ((z + 800) / 1600) * b.height); };

test('the land is there from the start, on every side, and the village can move by a click on the map', async ({ page }) => {
  const errors = await open(page); await look(page, [14, 9, 30], [0, 2, 0]); await settle(page); await page.screenshot({ path: 'test-results/land-home.png' });
  await draw(page, [[-3, -2], [3, -2], [3, 2], [-3, 2], [-3, -2]]); expect(await walls(page)).toBe(1);
  await openMap(page); await drawn(page); await page.screenshot({ path: 'test-results/land-map.png' });
  await clickMap(page, 330, 310); await expect(page.locator('#map')).toBeHidden(); await expect(page.locator('#hint')).toContainText('in the desert');
  const p = (await place(page))!; expect(Math.hypot(p[0] - 330, p[1] - 310)).toBeLessThan(6); expect(await walls(page)).toBe(1);
  await settle(page); await page.screenshot({ path: 'test-results/land-desert.png' });
  // Undo goes back home; the browser remembers where the village was.
  await page.click('#undo'); expect(await place(page)).toBeNull(); await page.click('#redo'); expect(await place(page)).toEqual(p);
  await page.waitForTimeout(400); await page.reload(); await page.waitForFunction(() => !!window.cozy); expect(await place(page)).toEqual(p); expect(await walls(page)).toBe(1);
  await page.click('#undo'); await page.click('#undo'); expect(await page.evaluate(() => window.cozy.editor.empty)).toBe(true); expect(errors).toEqual([]);
});
test('every region has a button, which works by keyboard too', async ({ page }) => {
  await open(page); await page.keyboard.press('g'); await expect(page.locator('#map')).toBeVisible();
  const names = await page.locator('#map [data-region]').allTextContents(); expect(names.length).toBeGreaterThanOrEqual(8);
  await expect(page.locator('#map [data-region="meadow"]')).toHaveAttribute('aria-pressed', 'true');
  await page.locator('#map [data-region="snow"]').focus(); await page.keyboard.press('Enter'); await expect(page.locator('#map')).toBeHidden(); await expect(page.locator('#hint')).toContainText('snow');
  await page.click('#map-open'); await expect(page.locator('#map [data-region="snow"]')).toHaveAttribute('aria-pressed', 'true');
  await page.locator('#map [data-region="snow"]').click(); await expect(page.locator('#map')).toBeHidden();
  expect(await page.evaluate(() => window.cozy.editor.history.steps.length)).toBe(2);
});
test('after a move the new country is in sight, also for someone who looked straight down', async ({ page }) => {
  await open(page); await look(page, [0, 40, 0.01], [0, 0, 0]); await openMap(page); await page.click('#map [data-region="mountains"]');
  const top = () => page.evaluate(() => { const v = window.cozy.view; return v.rayAt(innerWidth / 2, 2).direction.y; });
  expect(await top()).toBeGreaterThan(0.03); await settle(page); await page.screenshot({ path: 'test-results/land-arrive.png' });
  await look(page, [14, 5, 28], [0, 2, 0]); const c = await page.evaluate(() => window.cozy.view.camera.position.toArray()); await openMap(page); await page.click('#map [data-region="desert"]');
  expect(await page.evaluate(() => window.cozy.view.camera.position.toArray())).toEqual(c);
});
test('the open map follows when another window moves the village', async ({ page, context }) => {
  await open(page); const other = await context.newPage(); await open(other); await openMap(page); await other.evaluate(() => window.cozy.editor.goTo('mountains'));
  await expect(page.locator('#map [data-region="mountains"]')).toHaveAttribute('aria-pressed', 'true', { timeout: 15000 }); await expect(page.locator('#map [data-region="meadow"]')).toHaveAttribute('aria-pressed', 'false');
});
test('a click in the sea goes to the nearest shore', async ({ page }) => {
  await open(page); await openMap(page); await clickMap(page, 1190, -790); const p = (await place(page))!; expect(p).not.toBeNull(); expect(p[0]).toBeGreaterThan(200); expect(p[1]).toBeLessThan(0);
});
test('while the map is open nothing else happens, and it closes without moving', async ({ page }) => {
  await open(page); await draw(page, [[-3, 0], [3, 0]]);
  for (const close of ['key', 'button', 'outside'] as const) {
    await openMap(page); for (const k of ['e', 'v', 'r', 'Control+z']) await page.keyboard.press(k);
    if (close === 'key') await page.keyboard.press('Escape'); else if (close === 'button') await page.click('#map-close'); else await page.mouse.click(4, 4);
    await expect(page.locator('#map')).toBeHidden();
    expect(await page.evaluate(() => { const { editor, view } = window.cozy; return [editor.tool, view.lifted, view.evening, editor.doc.walls.length, editor.doc.place ?? null]; })).toEqual(['build', false, false, 1, null]);
  }
  await draw(page, [[-3, 4], [3, 4]]); expect(await walls(page)).toBe(2);
});
for (const [width, height] of [[1280, 720], [820, 1180], [390, 844], [320, 568], [844, 390], [568, 320]]) {
  test(`the map fits a window of ${width} by ${height}`, async ({ page }) => {
    await page.setViewportSize({ width, height }); await open(page); await openMap(page); await drawn(page); await page.screenshot({ path: `test-results/land-map-${width}x${height}.png` });
    const c = (await page.locator('#map canvas').boundingBox())!; expect(c.width / c.height).toBeCloseTo(1.5, 1); expect(c.width).toBeGreaterThan(Math.min(width * 0.5, height * 0.6));
    for (const q of await page.locator('#map canvas, #map button').all()) { const b = (await q.boundingBox())!; expect(b.x).toBeGreaterThanOrEqual(0); expect(b.y).toBeGreaterThanOrEqual(0); expect(b.x + b.width).toBeLessThanOrEqual(width); expect(b.y + b.height).toBeLessThanOrEqual(height); expect(Math.min(b.width, b.height)).toBeGreaterThan(22); }
  });
}
test('no tree of the land stands in front of the board', async ({ page }) => {
  await open(page); await page.evaluate(() => { const { editor } = window.cozy; editor.goTo('forest'); });
  await look(page, [0, 7, 84], [0, 0, 0]); await settle(page); await page.screenshot({ path: 'test-results/land-low.png' });
  await draw(page, [[-8, 10], [8, 10]]); expect(await walls(page)).toBe(1); await settle(page); await page.screenshot({ path: 'test-results/land-low-wall.png' });
});
