import { expect, test } from '@playwright/test';
import { draw, look, open, toScreen, type P } from './app.ts';

// Problems found in the thirty-sixth review.
type Page = import('@playwright/test').Page;
const HOUSE: P[] = [[-4, -3], [2, -3], [2, 2], [-4, 2], [-4, -3]];
const things = (page: Page) => page.evaluate(() => window.cozy.editor.doc.things.map((t) => [t.x, t.z, +window.cozy.editor.world.enclosed(t.x, t.z)]));

test('a thing let go on the wall of a closed house does not end up inside', async ({ page }) => {
  await open(page); await look(page, [0, 14, 20], [0, 0, 0]); await draw(page, HOUSE);
  for (const [n, z] of [1.95, 1.85, 1.75].entries()) {
    await page.click(n ? '#tool-person' : '#tool-animal'); const [home] = await toScreen(page, [[-1 + n * 2.5, 6]]); await page.mouse.click(...home);
    await page.click('#tool-move'); const [from] = await toScreen(page, [[-1 + n * 2.5, 6]], 0.3), [to] = await toScreen(page, [[-1.5, z]], 0.3);
    await page.mouse.move(...from); await page.mouse.down(); await page.mouse.move(...to, { steps: 10 }); await page.mouse.up();
    const all = await things(page); expect(all).toHaveLength(n + 1);
    expect(all.filter((t) => t[2]), `z ${z}`).toEqual([]); expect(all[n][1]).toBeLessThan(5.9);
  }
});

test('a click on the sky puts nothing down and says why', async ({ page }) => {
  await open(page); await look(page, [3, 6, 18], [0, 0, 0]); await draw(page, HOUSE);
  for (const tool of ['animal', 'lamp', 'tree']) for (const [x, y] of [[300, 75], [200, 70], [420, 90]]) {
    await page.click(`#tool-${tool}`); await page.mouse.click(x, y);
    expect(await things(page), `${tool} ${x}, ${y}`).toEqual([]); await expect(page.locator('#hint')).toContainText(/off the board|roof is in the way/i);
  }
});
