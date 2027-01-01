import { describe, expect, it } from 'vitest';
import { DAY_SECONDS, dark, glow, GROUPS, lightAt, PARTS, START, type Light } from '../src/core/daytime.ts';

const at = (part: keyof typeof PARTS, u: number) => PARTS[part][0] + (PARTS[part][1] - PARTS[part][0]) * u;
const height = (l: Light) => (Math.asin(l.from[1]) * 180) / Math.PI;
const flat = (l: Light) => [...l.haze, ...l.top, ...l.sky, l.skylight / 2, ...l.sun.map((c) => (c * l.sunlight) / 3)];

describe('day and night', () => {
  it('a day takes ten minutes: sunrise 1.5, day 5, sunset 1.5, night 2, one after the other', () => {
    expect(DAY_SECONDS).toBe(600);
    const len = (k: keyof typeof PARTS) => (PARTS[k][1] - PARTS[k][0]) * DAY_SECONDS;
    expect([len('sunrise'), len('day'), len('sunset'), len('night')].map(Math.round)).toEqual([90, 300, 90, 120]);
    expect([PARTS.sunrise[0], PARTS.night[1]]).toEqual([0, 1]); expect(PARTS.sunrise[1]).toBe(PARTS.day[0]); expect(PARTS.day[1]).toBe(PARTS.sunset[0]); expect(PARTS.sunset[1]).toBe(PARTS.night[0]);
  });
  it('opens by day, and the first sunset comes within four minutes', () => {
    expect(START).toBeGreaterThan(PARTS.day[0]); expect((PARTS.sunset[0] - START) * DAY_SECONDS).toBeGreaterThan(60); expect((PARTS.sunset[0] - START) * DAY_SECONDS).toBeLessThan(240);
  });
  it('the light holds still all day and all night', () => {
    for (const k of ['day', 'night'] as const) for (let u = 0; u <= 1; u += 0.05) expect(lightAt(at(k, u) % 1)).toEqual(lightAt(at(k, 0.5)));
  });
  it('nothing in the light ever jumps, also where one day ends and the next begins', () => {
    const n = 6000; let last = flat(lightAt(1 - 1 / n)), worst = 0;
    for (let i = 0; i < n; i++) { const now = flat(lightAt(i / n)); now.forEach((v, k) => { worst = Math.max(worst, Math.abs(v - last[k])); }); last = now; }
    expect(worst).toBeLessThan(0.02);
  });
  it('shadows only turn slowly, unless there is no sun or moon to cast any', () => {
    const n = 6000; let last = lightAt(1 - 1 / n);
    for (let i = 0; i < n; i++) {
      const now = lightAt(i / n), cos = now.from[0] * last.from[0] + now.from[1] * last.from[1] + now.from[2] * last.from[2];
      expect(Math.hypot(...now.from)).toBeCloseTo(1, 6);
      if (Math.min(now.sunlight, last.sunlight) > 0.05) expect(Math.acos(Math.min(1, cos)) * 57.3).toBeLessThan(0.6);
      last = now;
    }
  });
  it('the sun goes down at sunset and comes up on the other side', () => {
    let low = 90; for (let u = 0; u < 0.7; u += 0.02) { const h = height(lightAt(at('sunset', u))); expect(h).toBeLessThanOrEqual(low + 1e-9); low = h; }
    expect(low).toBeLessThan(15);
    const up = lightAt(at('sunrise', 0.35)), down = lightAt(at('sunset', 0.65));
    expect(height(up)).toBeLessThan(20); expect(up.from[0]).toBeGreaterThan(0.5); expect(down.from[0]).toBeLessThan(-0.5);
  });
  it('sunset is orange and sunrise is pink and gold: warmer than day, and bright enough to build', () => {
    const warm = (l: Light) => l.haze[0] - l.haze[2], day = lightAt(at('day', 0.5));
    for (const l of [lightAt(at('sunset', 0.5)), lightAt(at('sunrise', 0.6))]) { expect(warm(l)).toBeGreaterThan(warm(day) + 0.15); expect(l.skylight + l.sunlight).toBeGreaterThan(2); }
    for (let t = 0; t < 1; t += 0.005) expect(lightAt(t).skylight).toBeGreaterThan(0.85);
  });
  it('lamps come on one group after the other at sunset, and go out at sunrise', () => {
    expect(GROUPS).toBeGreaterThan(3);
    for (let g = 0; g < GROUPS; g++) {
      for (let u = 0; u <= 1; u += 0.1) { expect(glow(g, at('day', u))).toBe(0); expect(glow(g, at('night', u) % 1)).toBe(1); }
      for (const [part, way] of [['sunset', 1], ['sunrise', -1]] as const) for (let u = 0, last = glow(g, at(part, 0)); u <= 1; u += 0.01) { const now = glow(g, at(part, u)); expect((now - last) * way).toBeGreaterThanOrEqual(0); last = now; }
    }
    const on = Array.from({ length: GROUPS }, (_, g) => { let u = 0; while (glow(g, at('sunset', u)) < 0.5) u += 0.001; return u; }).sort();
    for (let g = 1; g < GROUPS; g++) expect((on[g] - on[g - 1]) * 90).toBeGreaterThan(2);
  });
  it('it is dark while most lamps are lit', () => {
    expect(dark(at('day', 0.5))).toBe(false); expect(dark(at('sunset', 0.1))).toBe(false); expect(dark(at('sunset', 0.95))).toBe(true); expect(dark(at('night', 0.5))).toBe(true); expect(dark(at('sunrise', 0.95))).toBe(false);
  });
});
