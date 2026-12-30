import { expect, test } from '@playwright/test';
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
