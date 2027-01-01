import { expect, test } from '@playwright/test';
import { draw, look, open, settle, toScreen, type P } from './app.ts';

type Page = import('@playwright/test').Page;
const at = (page: Page, t: number) => page.locator('#time').evaluate((e: HTMLInputElement, v) => { e.value = String(v); e.dispatchEvent(new Event('input', { bubbles: true })); e.dispatchEvent(new Event('change', { bubbles: true })); }, t * 1000);
const time = (page: Page) => page.evaluate(() => window.cozy.view.time);
/** Average colour of a part of the picture, in shares of its width and height. */
const colour = async (page: Page, x: number, y: number, w: number, h: number) => {
  const shot = (await page.screenshot()).toString('base64');
  return page.evaluate(async ([s, x, y, w, h]) => {
    const i = new Image(); i.src = 'data:image/png;base64,' + s; await i.decode();
    const c = document.createElement('canvas'); c.width = c.height = 1; const g = c.getContext('2d')!; g.imageSmoothingQuality = 'high';
    const m = document.createElement('canvas'); m.width = Math.round(i.width * w); m.height = Math.round(i.height * h); m.getContext('2d')!.drawImage(i, -i.width * x, -i.height * y);
    const d = m.getContext('2d')!.getImageData(0, 0, m.width, m.height).data, t = [0, 0, 0]; for (let k = 0; k < d.length; k += 4) for (let j = 0; j < 3; j++) t[j] += d[k + j];
    return t.map((v) => v / (d.length / 4));
  }, [shot, x, y, w, h] as const);
};
const village = async (page: Page) => {
  await look(page, [0, 26, 30], [0, 0, 0]);
  await draw(page, [[-6, -4], [0, -4], [0, 0], [-6, 0], [-6, -4]]);
  for (const [x, y] of [[-3, 0.5], [-4.8, 1.5], [-1.2, 1.5]]) { const [q] = await toScreen(page, [[x, 0.25]], y); await page.mouse.click(...q); }
  await page.click('#tool-lamp'); for (const p of [[-7, 2], [-4, 2.5], [-1, 2], [2, 2.5], [5, 2], [3, -3]] as P[]) { const [q] = await toScreen(page, [p]); await page.mouse.click(...q); }
  await page.click('#tool-tree'); for (const p of [[3.5, 0], [-8.5, -2]] as P[]) { const [q] = await toScreen(page, [p]); await page.mouse.click(...q); }
};

test('the slider brings sunrise, day, sunset and night, and the picture follows', async ({ page }) => {
  const errors = await open(page); await village(page); await look(page, [2, 4.5, 19], [0, 2.6, 0]);
  const sky: Record<string, number[]> = {}, all: Record<string, number[]> = {};
  for (const [name, t] of [['sunrise', 0.09], ['day', 0.4], ['sunset', 0.73], ['dusk', 0.765], ['night', 0.9]] as const) {
    await at(page, t); await settle(page); await page.screenshot({ path: `test-results/time-${name}.png` });
    sky[name] = await colour(page, 0.15, 0.1, 0.5, 0.06); all[name] = await colour(page, 0.15, 0.3, 0.7, 0.5);
  }
  const warm = (c: number[]) => c[0] - c[2], light = (c: number[]) => c[0] + c[1] + c[2];
  expect(warm(sky.sunset)).toBeGreaterThan(warm(sky.day) + 40); expect(warm(sky.sunrise)).toBeGreaterThan(warm(sky.day) + 30);
  expect(light(all.night)).toBeLessThan(light(all.day) * 0.7); expect(light(all.sunset)).toBeGreaterThan(light(all.night) * 1.2);
  await look(page, [3, 14, 22], [-1, 0, 0]);
  for (const [name, t] of [['sunrise', 0.07], ['sunset', 0.735]] as const) { await at(page, t); await settle(page); await page.screenshot({ path: `test-results/time-${name}-above.png` }); }
  for (const [name, t, from, to] of [['west', 0.752, [17, 3.2, 8], [-4, 0.8, 1]], ['east', 0.05, [-16, 3.2, -4], [4, 0.8, 4]], ['moon', 0.9, [14, 2, -12], [0, 7, 0]]] as const) { await look(page, [...from], [...to]); await at(page, t); await settle(page); await page.screenshot({ path: `test-results/time-${name}.png` }); }
  expect(errors).toEqual([]);
});

test('time goes by on its own, and the button holds it', async ({ page }) => {
  await open(page, '', true); await expect(page.locator('#hold')).toHaveAttribute('data-run', 'true');
  const a = await time(page); await expect.poll(() => time(page), { timeout: 20000 }).toBeGreaterThan(a + 0.002);
  await page.click('#hold'); await expect(page.locator('#hold')).toHaveAttribute('data-run', 'false');
  const b = await time(page); await page.waitForTimeout(1500); expect(await time(page)).toBe(b);
  await page.keyboard.press('c'); await expect.poll(() => time(page), { timeout: 20000 }).toBeGreaterThan(b);
});

test('a real drag on the slider sets the time and draws nothing', async ({ page }) => {
  await open(page); const r = (await page.locator('#time').boundingBox())!, y = r.y + r.height / 2, x = (t: number) => r.x + 12 + (r.width - 24) * t;
  await page.mouse.move(x(0.35), y); await page.mouse.down(); await page.mouse.move(x(0.9), y, { steps: 8 }); await page.mouse.up();
  expect(await time(page)).toBeCloseTo(0.9, 1);
  await expect(page.locator('#evening')).toHaveAttribute('aria-pressed', 'true');
  expect(await page.evaluate(() => window.cozy.editor.doc.walls.length)).toBe(0);
  // Shortcuts still work: the slider does not keep the keyboard.
  await page.keyboard.press('3'); await expect(page.locator('#tool-erase')).toHaveAttribute('aria-pressed', 'true');
});

test('Evening hurries through the sunset, and again through the sunrise', async ({ page }) => {
  await open(page, '', true); await page.click('#evening'); await expect(page.locator('#evening')).toHaveAttribute('aria-pressed', 'true');
  const seen: number[] = []; await expect.poll(async () => { const t = await time(page); seen.push(t); return t; }, { timeout: 40000, intervals: [100] }).toBeGreaterThan(0.815);
  expect(seen.some((t) => t > 0.5 && t < 0.8)).toBe(true);
  await page.click('#evening'); await expect.poll(async () => { const t = await time(page); return t > 0.15 && t < 0.3; }, { timeout: 40000 }).toBe(true);
  await expect(page.locator('#evening')).toHaveAttribute('aria-pressed', 'false');
});

test('the time of day is no step to undo and changes nothing in the scene', async ({ page }) => {
  await open(page); await village(page); const scene = () => page.evaluate(() => JSON.stringify([window.cozy.editor.doc, window.cozy.editor.history.steps.length]));
  const was = await scene(); await at(page, 0.74); await page.click('#evening'); await page.keyboard.press('c'); expect(await scene()).toBe(was);
});

// Problems found in the thirty-eighth review.
test('the slider works with the keyboard alone', async ({ page }) => {
  await open(page); await page.locator('#time').focus(); await page.keyboard.press('Home'); expect(await time(page)).toBe(0);
  for (let i = 0; i < 12; i++) await page.keyboard.press('ArrowRight');
  const a = await time(page); expect(a).toBeGreaterThan(0.05); await expect(page.locator('#time')).toBeFocused();
  for (let i = 0; i < 5; i++) await page.keyboard.press('ArrowLeft'); expect(await time(page)).toBeLessThan(a - 0.02);
  await page.keyboard.press('End'); expect(await time(page)).toBeGreaterThan(0.99);
});
test('the slider can rest on every one of its values', async ({ page }) => {
  await open(page);
  const off = await page.locator('#time').evaluate((e: HTMLInputElement) => { const bad: number[] = []; for (let v = 0; v < 1000; v++) { e.value = String(v); e.dispatchEvent(new Event('input', { bubbles: true })); if (+e.value !== v) bad.push(v); } return bad; });
  expect(off).toEqual([]);
});
test('the clock can be held while Evening hurries', async ({ page }) => {
  await open(page, '', true);
  for (const held of [false, true]) {
    await page.evaluate((h) => { const { view, editor } = window.cozy; editor.runClock(!h); view.time = 0.35; }, held);
    await page.evaluate(() => window.cozy.editor.setEvening()); await expect.poll(() => time(page), { timeout: 20000, intervals: [20] }).toBeGreaterThan(0.36);
    await page.evaluate(() => (document.querySelector('#hold') as HTMLButtonElement).click()); const t = await time(page); await page.waitForTimeout(1200);
    expect(await time(page)).toBe(t); expect(t).toBeLessThan(0.819); await expect(page.locator('#hold')).toHaveAttribute('data-run', 'false');
  }
});

// Problems found in the thirty-ninth review.
test('the sun stays under a finger that holds it, and goes on when let go', async ({ page }) => {
  await open(page, '', true);
  for (const hurry of [true, false]) {
    await page.evaluate((h) => { const { view, editor } = window.cozy; view.time = 0.5; editor.runClock(!h); }, hurry);
    const r = (await page.locator('#time').boundingBox())!; await page.mouse.move(r.x + 12 + (r.width - 24) * 0.5, r.y + r.height / 2);
    if (hurry) await page.evaluate(() => window.cozy.editor.setEvening());
    await page.mouse.down(); const t = await time(page); await page.waitForTimeout(2500); expect(await time(page)).toBe(t); expect(t).toBeLessThan(0.7); await page.mouse.up();
  }
  const t = await time(page); await expect.poll(() => time(page), { timeout: 20000 }).toBeGreaterThan(t);
});

// Problems found in the fortieth review.
test('only the press that took hold of the sun holds it', async ({ page }) => {
  await open(page, '', true);
  const fire = (on: string, type: string, o: Record<string, string | number | boolean>) => page.evaluate(([on, type, o]) => document.querySelector(on)!.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, ...o })), [on, type, o] as const);
  const runs = async () => { const t = await time(page); await page.waitForTimeout(1500); return (await time(page)) !== t; };
  // The menu of the right button swallows the release.
  await fire('#time', 'pointerdown', { pointerId: 1, button: 2, buttons: 2, isPrimary: true, pointerType: 'mouse' }); expect(await runs()).toBe(true);
  expect(await page.evaluate(() => document.querySelector('#time')!.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true })))).toBe(false);
  const one = { pointerId: 11, button: 0, buttons: 1, isPrimary: true, pointerType: 'touch' }, two = { ...one, pointerId: 12, isPrimary: false };
  await fire('#time', 'pointerdown', one); expect(await runs()).toBe(false);
  await fire('#hint', 'pointerdown', two); await fire('#hint', 'pointerup', { ...two, buttons: 0 }); expect(await runs()).toBe(false);
  await fire('#time', 'pointerup', { ...one, buttons: 0 }); expect(await runs()).toBe(true);
  // Should a release ever get lost, moving without a button lets go.
  await fire('#time', 'pointerdown', { ...one, pointerId: 1, pointerType: 'mouse' }); await fire('#view', 'pointermove', { pointerId: 1, buttons: 0, isPrimary: true, pointerType: 'mouse' }); expect(await runs()).toBe(true);
});
test('the hold button offers to hold while Evening hurries, also if the clock was held', async ({ page }) => {
  await open(page, '', true); await page.click('#hold'); await page.evaluate(() => window.cozy.editor.setEvening());
  await expect(page.locator('#hold')).toHaveAttribute('data-run', 'true'); await expect(page.locator('#hold')).toHaveAttribute('data-run', 'false', { timeout: 30000 });
  const t = await time(page); await page.waitForTimeout(800); expect(await time(page)).toBe(t); expect(t).toBeCloseTo(0.82, 5);
});

// Problem found in the forty-first review.
test('the left button holds the sun whatever the right one does', async ({ page }) => {
  await open(page, '', true); const r = (await page.locator('#time').boundingBox())!, still = async () => { const t = await time(page); await page.waitForTimeout(1200); return (await time(page)) === t; };
  await page.mouse.move(r.x + 12 + (r.width - 24) * (await time(page)), r.y + r.height / 2);
  await page.mouse.down({ button: 'right' }); await page.mouse.down(); expect(await still()).toBe(true);
  await page.mouse.up({ button: 'right' }); expect(await still()).toBe(true); await page.mouse.up(); expect(await still()).toBe(false); await expect(page.locator('#time')).not.toBeFocused();
  await page.mouse.move(r.x + 12 + (r.width - 24) * (await time(page)), r.y + r.height / 2); await page.mouse.down(); await page.mouse.down({ button: 'right' }); await page.mouse.up(); expect(await still()).toBe(false); await page.mouse.up({ button: 'right' });
});

for (const [width, height] of [[1000, 700], [740, 360], [667, 375], [568, 320], [844, 390], [390, 844], [360, 640], [320, 568], [768, 1024], [1280, 720]]) {
  test(`the clock is clear of everything at ${width} by ${height}`, async ({ page }) => {
    await page.setViewportSize({ width, height }); await open(page); await page.screenshot({ path: `test-results/clock-${width}.png` });
    for (const id of ['build', 'move', 'cat']) {
      await page.click(id === 'cat' ? '#tool-animal' : `#tool-${id}`);
      const over = await page.evaluate(() => { const box = (s: string) => document.querySelector(s)!.getBoundingClientRect(), c = box('#clock'); return [...['#tools', '#extras', '#hint'], ...[...document.querySelectorAll('#actions > button')].map((b) => '#' + b.id)].filter((s) => { const r = box(s); return r.right > c.left + 1 && r.left < c.right - 1 && r.bottom > c.top + 1 && r.top < c.bottom - 1; }); });
      expect(over, id).toEqual([]);
    }
    const c = (await page.locator('#clock').boundingBox())!; expect(c.x).toBeGreaterThanOrEqual(0); expect(c.y).toBeGreaterThanOrEqual(0); expect(c.x + c.width).toBeLessThanOrEqual(width); expect(c.y + c.height).toBeLessThanOrEqual(height);
  });
}
