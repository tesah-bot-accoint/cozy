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
