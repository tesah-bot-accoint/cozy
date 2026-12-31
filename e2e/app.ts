import type { Page } from '@playwright/test';

export type P = [number, number];
/** Plants appear fully grown unless `growing` is asked for: without a graphics card the animation makes everything slow. */
export async function open(page: Page, query = '', growing = false) {
  await page.emulateMedia({ reducedMotion: growing ? 'no-preference' : 'reduce' });
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  await page.goto('/' + query);
  await page.waitForFunction(() => !!window.cozy);
  return errors;
}
export const toScreen = (page: Page, pts: P[], y = 0) =>
  page.evaluate(([pts, y]) => pts.map(([x, z]) => window.cozy.view.toScreen(x, y, z)), [pts, y] as const);

/** Drag the real mouse along a path on the ground. */
export async function draw(page: Page, pts: P[], y = 0) {
  const s = await toScreen(page, pts, y);
  await page.mouse.move(...s[0]); await page.mouse.down();
  for (const q of s.slice(1)) await page.mouse.move(...q, { steps: 6 });
  await page.mouse.up();
}
export const walls = (page: Page) => page.evaluate(() => window.cozy.editor.doc.walls.length);
export const stones = (page: Page) => page.evaluate(() => { window.cozy.editor.finish(); return window.cozy.editor.world.stones().length; });
/** Let everything settle and be drawn. */
export const settle = (page: Page) => page.evaluate(() => { window.cozy.editor.finish(); window.cozy.view.ripen(); return new Promise<void>((r) => requestAnimationFrame(() => requestAnimationFrame(() => r()))); });
export const circle = (cx: number, cz: number, r: number, n = 24): P[] =>
  Array.from({ length: n + 1 }, (_, i) => [cx + r * Math.cos((i / n) * 2 * Math.PI), cz + r * Math.sin((i / n) * 2 * Math.PI)]);
/** Look at the scene from a given place. */
export const look = (page: Page, from: [number, number, number], at: [number, number, number]) =>
  page.evaluate(([f, a]) => { const v = window.cozy.view; v.camera.position.set(...f); v.controls.target.set(...a); v.controls.update(); }, [from, at] as const);
