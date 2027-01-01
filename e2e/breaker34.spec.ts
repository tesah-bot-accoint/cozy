import { expect, test } from '@playwright/test';
import { open, toScreen } from './app.ts';

// Problems found in the thirty-fourth review.
test('on a touch screen a swipe or pinch that starts on a button neither leaves the page nor zooms it', async ({ browser }) => {
  const page = await (await browser.newContext({ hasTouch: true, isMobile: true, viewport: { width: 375, height: 667 } })).newPage();
  await open(page, '?seed=3'); await open(page);
  const cdp = await page.context().newCDPSession(page), url = page.url();
  const touch = (type: string, pts: [number, number][]) => cdp.send('Input.dispatchTouchEvent', { type: type as 'touchStart', touchPoints: pts.map(([x, y], id) => ({ x, y, id })) });
  for (const sel of ['#extras', '#tools', '#actions']) {
    const b = (await page.locator(sel).boundingBox())!, x = b.x + b.width / 2, y = b.y + b.height / 2;
    await touch('touchStart', [[x, y]]); for (let i = 1; i <= 12; i++) { await touch('touchMove', [[Math.min(370, x + i * 20), y]]); await page.waitForTimeout(16); } await touch('touchEnd', []);
    await touch('touchStart', [[x, y - 8], [x, y + 8]]); for (let i = 1; i <= 12; i++) { await touch('touchMove', [[x, y - 8 - i * 5], [x, y + 8 + i * 5]]); await page.waitForTimeout(16); } await touch('touchEnd', []);
    await page.waitForTimeout(400);
    expect(page.url(), sel).toBe(url); expect(await page.evaluate(() => visualViewport!.scale), sel).toBe(1);
  }
});

test('Erase takes away someone who walks on while the button is held', async ({ page }) => {
  await open(page, '', true); await page.click('#tool-person');
  const [spot] = await toScreen(page, [[0, 0]]); await page.mouse.click(...spot);
  await page.click('#tool-erase');
  await expect.poll(() => page.evaluate(() => { const q = window.cozy.view.where(window.cozy.editor.doc.things[0]); return Math.hypot(q.x, q.z) > 0.8; }), { timeout: 40000 }).toBe(true);
  const at = await page.evaluate(() => { const q = window.cozy.view.where(window.cozy.editor.doc.things[0]); return window.cozy.view.toScreen(q.x, 0.6, q.z); });
  await page.mouse.move(...at); await page.mouse.down();
  const held = await page.evaluate(() => (window.cozy.editor as any).g?.thing?.id ?? 0); expect(held).toBeGreaterThan(0);
  const from = await page.evaluate(() => { const q = window.cozy.view.where(window.cozy.editor.doc.things[0]); return [q.x, q.z]; });
  await expect.poll(() => page.evaluate(([x, z]) => { const q = window.cozy.view.where(window.cozy.editor.doc.things[0]); return Math.hypot(q.x - x, q.z - z) > 0.7; }, from), { timeout: 40000 }).toBe(true);
  await page.mouse.up();
  expect(await page.evaluate(() => window.cozy.editor.doc.things.length)).toBe(0);
});
