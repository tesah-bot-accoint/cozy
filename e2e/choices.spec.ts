import { expect, test, type Page } from '@playwright/test';
import { look, open, settle, toScreen } from './app.ts';

const things = (page: Page) => page.evaluate(() => window.cozy.editor.doc.things.map((t) => [t.kind, t.form ?? null]));
const click = async (page: Page, x: number, z: number) => { const [q] = await toScreen(page, [[x, z]]); await page.mouse.click(...q); };

test('pick one from the pictures, and that one comes every time', async ({ page }) => {
  const errors = await open(page); await look(page, [0, 12, 18], [0, 0, 0]);
  await page.click('#tool-tree'); await expect(page.locator('#choices')).toBeVisible(); await expect(page.locator('#choices button')).toHaveCount(12);
  // Every picture shows something, and no two are the same.
  const pics = await page.locator('#choices canvas').evaluateAll((l) => l.map((c) => (c as HTMLCanvasElement).toDataURL())); expect(new Set(pics).size).toBe(12);
  await page.screenshot({ path: 'test-results/choices-tree.png' });
  await page.click('#choices [data-form="6"]'); await expect(page.locator('#choices')).toBeHidden();
  for (const x of [0, 3, 6]) await click(page, x, 0); expect(await things(page)).toEqual(Array(3).fill(['tree', 6]));
  // The same button again, or another tool and back, does not change what was chosen.
  await page.click('#tool-build'); await page.click('#tool-tree'); await expect(page.locator('#choices [data-form="6"]')).toHaveAttribute('aria-pressed', 'true'); await page.click('#tool-tree'); await click(page, 9, 0); expect((await things(page))[3]).toEqual(['tree', 6]);
  await page.click('#tool-animal'); await expect(page.locator('#choices button')).toHaveCount(15); await page.screenshot({ path: 'test-results/choices-animal.png' }); await page.click('#choices [data-kind="sheep"][data-form="2"]'); await expect(page.locator('#tool-animal')).toHaveText('Sheep');
  await click(page, 0, 4); await page.click('#tool-animal'); await expect(page.locator('#tool-animal')).toHaveText('Sheep'); await page.keyboard.press('Escape'); await expect(page.locator('#choices')).toBeHidden(); await click(page, 3, 4);
  await page.keyboard.press('a'); await expect(page.locator('#tool-animal')).toHaveText('Sheep');
  await page.click('#tool-person'); await expect(page.locator('#choices button')).toHaveCount(12); await page.screenshot({ path: 'test-results/choices-person.png' }); await page.click('#choices [data-form="10"]'); await click(page, 5.5, 4); await click(page, 7.3, 4);
  expect((await things(page)).slice(4)).toEqual([['sheep', 2], ['sheep', 2], ['person', 10], ['person', 10]]);
  await settle(page); await page.screenshot({ path: 'test-results/choices.png' });
  // Moving the village changes none of it.
  const was = await things(page); await page.click('#map-open'); await page.click('#map [data-region="snow"]'); expect(await things(page)).toEqual(was); await settle(page); await page.screenshot({ path: 'test-results/choices-snow.png' });
  expect(errors).toEqual([]);
});
test('a press on the board puts the pictures away and builds at once', async ({ page }) => {
  await open(page); await page.click('#tool-bush'); await expect(page.locator('#choices button')).toHaveCount(3); await click(page, 2, 2); await expect(page.locator('#choices')).toBeHidden(); expect(await things(page)).toEqual([['bush', 0]]);
});
test('the explanations can be turned off and on, and stay so', async ({ page }) => {
  await open(page); const hint = page.locator('#hint'), tips = page.locator('#tips');
  await expect(hint).toContainText('Drag to draw walls'); await expect(tips).toHaveAttribute('aria-pressed', 'true');
  await tips.click(); await expect(hint).toBeHidden(); await expect(tips).toHaveAttribute('aria-pressed', 'false'); await page.click('#tool-erase'); await expect(hint).toBeHidden(); await page.screenshot({ path: 'test-results/tips-off.png' });
  // Why something did not work is still said, for a moment.
  await page.click('#tool-lamp'); await look(page, [0, 4, 84], [0, 0, 0]); await page.mouse.click(500, 90); await expect(hint).toContainText('off the board'); await expect(hint).toBeHidden({ timeout: 8000 });
  await page.reload(); await page.waitForFunction(() => !!window.cozy); await expect(hint).toBeHidden(); await expect(tips).toHaveAttribute('aria-pressed', 'false');
  await tips.click(); await expect(hint).toBeVisible(); await page.reload(); await page.waitForFunction(() => !!window.cozy); await expect(hint).toContainText('Drag to draw walls');
});
for (const [width, height] of [[1280, 720], [820, 1180], [390, 844], [320, 568], [844, 390], [568, 320]]) {
  test(`the pictures fit a window of ${width} by ${height}`, async ({ page }) => {
    await page.setViewportSize({ width, height }); await open(page);
    for (const id of ['tree', 'animal', 'person']) {
      await page.click(`#tool-${id}`); await page.screenshot({ path: `test-results/choices-${id}-${width}x${height}.png` });
      for (const b of await page.locator('#choices button').all()) { const r = (await b.boundingBox())!; expect(r.x).toBeGreaterThanOrEqual(0); expect(r.y).toBeGreaterThanOrEqual(0); expect(r.x + r.width).toBeLessThanOrEqual(width); expect(r.y + r.height).toBeLessThanOrEqual(height); expect(Math.min(r.width, r.height)).toBeGreaterThanOrEqual(36); }
      // The pictures hide no tool button, and choosing one brings the explanation back.
      const on = await page.evaluate(() => { const c = document.querySelector('#choices')!.getBoundingClientRect(), r = document.querySelector('#extras')!.getBoundingClientRect(); return r.right > c.left && r.left < c.right && r.bottom > c.top && r.top < c.bottom; }); expect(on, id).toBe(false);
      await page.locator('#choices button').last().click(); await expect(page.locator('#choices')).toBeHidden(); await expect(page.locator('#hint')).toBeVisible();
    }
  });
}
