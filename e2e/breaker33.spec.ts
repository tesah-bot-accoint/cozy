import { expect, test } from '@playwright/test';
import { draw, look, open, settle, toScreen, type P } from './app.ts';

// Problems found in the thirty-third review.
type Page = import('@playwright/test').Page;
const HOUSE: P[] = [[-4, -3], [4, -3], [4, 3], [-4, 3], [-4, -3]];
const click = async (page: Page, x: number, z: number, y = 0) => { const [q] = await toScreen(page, [[x, z]], y); await page.mouse.click(...q); };
/** What is really on the screen, not what the scene says. */
const drawn = (page: Page) => page.evaluate(() => { const l = (window.cozy.view as any).layer, c: Record<string, number> = {}; l.group.traverse((o: any) => { if (o.isMesh || o.isPoints) { const n = (o.isInstancedMesh ? o.count : 1) * o.geometry.getAttribute('position').count; c.all = (c.all ?? 0) + n; } }); return { ...c, doors: l.openings.shown.size }; });

test('after a reload everything is drawn again: doors, windows, grass, roads, trees and animals', async ({ page }) => {
  const errors = await open(page); await look(page, [2, 13, 17], [0, 0, 1]);
  await draw(page, HOUSE); await click(page, 0, 3.25, 0.5); await click(page, 2.2, 3.25, 1.5);
  await page.click('#tool-brick'); await draw(page, [[0, 4], [0, 7]]);
  await page.click('#tool-tree'); await click(page, 6.5, 4); await page.click('#tool-animal'); await click(page, 3, 6); await page.click('#tool-lamp'); await click(page, -2.5, 5);
  await settle(page); const was = await drawn(page); expect(was.doors).toBe(2);
  const slow = await page.context().newCDPSession(page); await slow.send('Emulation.setCPUThrottlingRate', { rate: 4 });
  for (let i = 0; i < 3; i++) {
    await page.reload(); await page.waitForFunction(() => !!window.cozy);
    await expect.poll(() => drawn(page), { timeout: 30000 }).toEqual(was);
    await settle(page); expect(await drawn(page)).toEqual(was);
  }
  expect(errors).toEqual([]);
});
