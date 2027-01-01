import { expect, test } from '@playwright/test';
import { open } from './app.ts';

// Every button must be on the screen, whole, and not under another one.
for (const [width, height] of [[360, 640], [390, 844], [320, 568], [640, 360], [844, 390]]) {
  test(`all buttons fit on a screen of ${width} by ${height}`, async ({ page }) => {
    await page.setViewportSize({ width, height }); await open(page);
    const boxes = await page.evaluate(() => [...document.querySelectorAll('button')].map((b) => { const r = b.getBoundingClientRect(); return { id: b.id, l: r.left, t: r.top, r: r.right, b: r.bottom }; }));
    await page.screenshot({ path: `test-results/phone-${width}.png` });
    expect(boxes.length).toBeGreaterThan(15);
    for (const a of boxes) {
      expect(a.l, a.id).toBeGreaterThanOrEqual(0); expect(a.t, a.id).toBeGreaterThanOrEqual(0); expect(a.r, a.id).toBeLessThanOrEqual(width); expect(a.b, a.id).toBeLessThanOrEqual(height);
      for (const b of boxes) if (a.id !== b.id) expect(a.r <= b.l + 0.5 || b.r <= a.l + 0.5 || a.b <= b.t + 0.5 || b.b <= a.t + 0.5, `${a.id} over ${b.id}`).toBe(true);
    }
  });
}

for (const [width, height] of [[320, 568], [360, 640], [667, 375]]) {
  test(`no hint hides a button at ${width} by ${height}`, async ({ page }) => {
    await page.setViewportSize({ width, height }); await open(page);
    for (const id of ['build', 'move', 'erase', 'path', 'brick', 'lamp', 'tree', 'bush', 'flowers', 'animal', 'person']) {
      await page.click(`#tool-${id}`);
      const over = await page.evaluate(() => { const h = document.querySelector('#hint')!.getBoundingClientRect(); return [...document.querySelectorAll('button')].filter((b) => { const r = b.getBoundingClientRect(); return r.right > h.left + 1 && r.left < h.right - 1 && r.bottom > h.top + 1 && r.top < h.bottom - 1; }).map((b) => b.id); });
      expect(over, id).toEqual([]);
    }
  });
}

for (const [width, height] of [[740, 360], [667, 375], [640, 360], [568, 320]]) {
  test(`no hint reaches over the edge of a panel at ${width} by ${height}`, async ({ page }) => {
    await page.setViewportSize({ width, height }); await open(page);
    for (const id of ['build', 'move', 'erase', 'path', 'brick', 'lamp', 'tree', 'bush', 'flowers', 'animal', 'person']) {
      await page.click(`#tool-${id}`);
      const over = await page.evaluate(() => { const h = document.querySelector('#hint')!.getBoundingClientRect(); return ['#tools', '#extras', '#actions'].filter((s) => { const r = document.querySelector(s)!.getBoundingClientRect(); return r.right > h.left + 1 && r.left < h.right - 1 && r.bottom > h.top + 1 && r.top < h.bottom - 1; }); });
      expect(over, id).toEqual([]);
    }
    const [a, b] = await page.evaluate(() => ['#extras', '#actions'].map((s) => { const r = document.querySelector(s)!.getBoundingClientRect(); return { r: r.right, b: r.bottom, l: r.left, t: r.top }; }));
    expect(a.t).toBeGreaterThanOrEqual(0); expect(a.b <= b.t || b.b <= a.t || a.r <= b.l).toBe(true);
  });
}

test('on a touch screen the hint says how to turn with fingers', async ({ browser }) => {
  const page = await (await browser.newContext({ hasTouch: true, isMobile: true, viewport: { width: 390, height: 844 } })).newPage(); await open(page);
  await expect(page.locator('#hint')).toContainText('Two fingers turn'); await expect(page.locator('#hint')).not.toContainText('Right-drag');
});
