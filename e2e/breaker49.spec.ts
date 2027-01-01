import { expect, test } from '@playwright/test';
import { look, open, settle } from './app.ts';

// Problems found in the forty-ninth review: a drag that lifts the camera, and what ends it.
type Page = import('@playwright/test').Page;
const eye = (page: Page) => page.evaluate(() => { const { x, y, z } = window.cozy.view.camera.position; return [x, y, z]; });
const far = (page: Page) => page.evaluate(() => { const v = window.cozy.view; return v.camera.position.distanceTo(v.controls.target); });
const close = (a: number[], b: number[]) => a.forEach((v, i) => expect(v).toBeCloseTo(b[i], 2));
async function low(page: Page) {
  await open(page); await page.evaluate(() => { const e = window.cozy.editor; e.goTo('mountains' as never); e.commit({ ...e.doc, nextId: 2, walls: [{ id: 1, closed: true, pts: [[-11.54, -18.641], [-0.854, -18.641], [-0.854, -7.089], [-11.54, -7.089]] }] }); });
  await settle(page); for (let i = 0; i < 2; i++) await look(page, [-0.745, 1.536, -21.089], [-4.396, 0.73, -15.546]);
  await settle(page); await page.click('#tool-move');
}
async function lift(page: Page) { const was = await eye(page); await page.mouse.move(123, 389); await page.mouse.down(); await page.mouse.move(478, 265, { steps: 15 }); await settle(page); expect((await eye(page))[1]).toBeGreaterThan(was[1] + 1); return was; }

test('the camera comes back when a drag that lifted it is called off', async ({ page }) => {
  await low(page);
  // As on a slow computer: the old house is not built again at once.
  await page.evaluate(() => { const e = window.cozy.editor as any, show = e.show.bind(e); let slow = 0; const run = () => { const w = e.world, was = w.run; w.run = function (ms?: number) { if (ms !== undefined && slow-- > 0) return false; delete w.run; return was.call(w, ms); }; }; e.show = (...a: unknown[]) => { if (!e.busy) { slow = 4; e.pool.show(a[0]); run(); } show(...a); }; });
  for (const how of ['Escape', 'Control+z', 'blur', 'back']) {
    const was = await lift(page);
    if (how === 'blur') await page.evaluate(() => dispatchEvent(new Event('blur'))); else if (how === 'back') await page.mouse.move(123, 389); else await page.keyboard.press(how);
    await page.mouse.up(); await page.waitForFunction(() => !(window.cozy.editor as any).unfinished); await settle(page);
    const now = await eye(page); expect(Math.abs(now[1] - was[1]), how).toBeLessThan(0.01); close(now, was);
  }
});
test('the wheel zooms for good, also while the camera is lifted', async ({ page }) => {
  await low(page); await lift(page); const a = await far(page); await page.mouse.wheel(0, 300); await settle(page); const b = await far(page); expect(b).toBeGreaterThan(a * 1.1);
  await page.mouse.up(); await settle(page); expect(Math.abs((await far(page)) - b)).toBeLessThan(0.6);
});
test('the pointer aims right after the window changed while the camera was lifted', async ({ page }) => {
  await low(page); await lift(page); await page.setViewportSize({ width: 700, height: 700 }); await settle(page);
  expect(await page.evaluate(() => { const v = window.cozy.view as any; return v.eye.aspect; })).toBeCloseTo(1, 3); await page.keyboard.press('Escape'); await page.mouse.up();
});
// Found in the fiftieth review.
test('undo takes the camera back down as well, and redo up again', async ({ page }) => {
  await low(page); const was = await lift(page); await page.mouse.up(); await settle(page); const up = await eye(page);
  for (let i = 0; i < 2; i++) {
    await page.keyboard.press('Control+z'); await settle(page); close(await eye(page), was);
    await page.keyboard.press('Control+Shift+z'); await settle(page); close(await eye(page), up);
  }
});
