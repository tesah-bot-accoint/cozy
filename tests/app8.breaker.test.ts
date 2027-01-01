// Problems found by the separate reviewer in the whole app (tenth review), kept as tests.
import { describe, expect, it } from 'vitest';
import { addWall, emptyDoc, type Doc, type Pt } from '../src/core/doc.ts';
import { inRing } from '../src/core/geom.ts';
import { warmUp } from '../src/core/warmup.ts';
import { World } from '../src/core/world.ts';
import { distToWalls, mulberry } from './helpers.ts';

for (const _ of warmUp());
const build = (d: Doc) => { const w = new World(); w.setDoc(d); return w; };
const doc = (...walls: [Pt[], boolean][]) => walls.reduce((d, [p, c]) => addWall(d, p, c), emptyDoc(1));
const put = (l: Pt[], x: number, z: number, t: number): Pt[] => l.map(([p, q]) => [x + p * Math.cos(t) - q * Math.sin(t), z + p * Math.sin(t) + q * Math.cos(t)]);
const box = (x: number, z: number, a: number, b: number, t = 0): Pt[] => put([[0, 0], [a, 0], [a, b], [0, b]], x, z, t);
const covered = (w: World, x: number, z: number) => w.roofs().some((r) => inRing(r.outline, x, z));
/** A house of size s with arms this thick around a yard, and a gateway g wide starting at o. */
const court = (s: number, arm: number, g: number, o: number): Pt[] => [[0, 0], [s, 0], [s, s], [o + g, s], [o + g, s - arm], [s - arm, s - arm], [s - arm, arm], [arm, arm], [arm, s - arm], [o, s - arm], [o, s], [0, s]];

describe('whole app, tenth review', () => {
  it('small edits stay fast between many small yards with narrow gateways', () => {
    const rnd = mulberry(3);
    for (const [g, arm, t] of [[0.68, 1, 0.1], [1, 0.7, 0.02], [0.66, 1, -1], [1, 1, 0.1]]) {
      const cells: Pt[] = [];
      for (let x = -30; x <= 24; x += 6) for (let z = -30; z <= 24; z += 6) if (Math.hypot(x + 3, z + 3) < 31) cells.push([x, z]);
      let d = emptyDoc(1);
      for (const [x, z] of cells.slice(0, 50)) d = addWall(d, put(court(4, arm, g, 2), x + 1, z + 1, t < 0 ? rnd() * 0.1 : t), true);
      for (const [x, z] of cells) for (let q = 0; q < 3 && d.walls.length < 200; q++) d = addWall(d, [[x + 0.3, z + 2 * q + 0.3], [x + 0.3, z + 2 * q + 1.5]], false);
      const w = new World();
      for (const s of [[[-18.3, -16], [-18.3, -14.8]], [[33, 0], [33, 1.2]]] as Pt[][]) {
        const e = addWall(d, s, false); let best = Infinity;
        for (let i = 0; i < 8; i++) { w.setDoc(d); const t = performance.now(); w.setDoc(e); best = Math.min(best, performance.now() - t); }
        console.log('yards (ms):', g, arm, t, best.toFixed(1));
        expect(best, `${g} ${arm} ${t}`).toBeLessThan(16);
      }
    }
  });
  it('a narrow arm keeps its roof next to a yard with a slit', () => {
    const yard: Pt[] = [[0, 0], [7.368, 3.115], [4.253, 10.484], [0.731, 8.995], [1.51, 7.153], [3.19, 7.863], [4.748, 4.179], [1.063, 2.621], [-0.494, 6.305], [0.887, 6.889], [0.108, 8.731], [-3.115, 7.368]], house: Pt[] = [[4, 10.2], [10, 10.2], [10, 10.82], [7, 10.82], [7, 13.2], [4, 13.2]];
    expect(covered(build(doc([yard, true], [house, true])), 9.6, 10.51)).toBe(true);
    const rnd = mulberry(5), bad: number[] = [];
    for (let k = 0; k < 300; k++) if (!covered(build(doc([put(court(8, 2, 0.65 + rnd() * 0.05, 3.5), rnd() * 4 - 8, rnd() * 4 - 6, rnd() * 6.283), true], [house, true])), 9.6, 10.51)) bad.push(k);
    expect(bad).toEqual([]);
  });
  it('a yard stays open when another house overlaps beside its gateway', () => {
    const big = (g: number) => court(8, 2, g, 3.5), one = build(doc([big(1.6), true], [[[3, 6.5], [3.401, 7.945], [0.511, 8.748], [0.109, 7.302]], true]));
    expect(one.enclosed(4, 4)).toBe(false); expect(covered(one, 4, 4)).toBe(false); expect(covered(one, 1, 1)).toBe(true);
    const rnd = mulberry(9), bad: string[] = [];
    let open = 0;
    for (let k = 0; k < 600; k++) {
      const b = box(rnd() * 9 - 1, rnd() * 4 + 5, 1 + rnd() * 3, 1 + rnd() * 3, rnd() * 6.283), d = doc([big(0.8 + rnd() * 0.9), true], [b, true]), w = build(d);
      // Only where the middle of the yard really is open ground, clear of the other house and its eaves.
      if (w.enclosed(4, 4) || inRing(b.flat(), 4, 4) || distToWalls(d, 4, 4) < 1.4) continue;
      open++;
      if (covered(w, 4, 4)) bad.push(`${k}`);
    }
    expect(open).toBeGreaterThan(200); expect(bad).toEqual([]);
  });
  it('boards full of yards are the same built step by step, interrupted or all at once', () => {
    const rnd = mulberry(28), w = new World(), key = (q: World) => [q.roofs().map((r) => [...r.outline].join() + '|' + [...r.tiles].join() + '|' + [...r.surface.v].join()).sort(), q.plants()];
    for (let k = 0; k < 25; k++) {
      let d = emptyDoc(k);
      for (let i = 0; i < 14; i++) {
        const x = rnd() * 14 - 8, z = rnd() * 14 - 8, t = rnd() * (k % 2 ? 6.283 : 0.1);
        if (i % 7 < 3) d = addWall(d, put(court(4, 0.6 + rnd() * 0.4, 0.6 + rnd() * 0.5, 2), x, z, t), true);
        else if (i % 7 === 3) d = addWall(d, box(x, z, 0.6 + rnd() * 3, 0.6 + rnd() * 3, t), true);
        else if (i % 7 === 4 && d.walls.length > 2) d = { ...d, walls: d.walls.filter((_, j) => j !== 1) };
        else d = addWall(d, [[x, z], [x + 2 * Math.cos(t), z + 2 * Math.sin(t)]], false);
        w.begin(d);
        // Sometimes the next edit comes before this one is done.
        if (rnd() < 0.4 && i < 13) { for (let n = rnd() * 60; n > 0; n--) if (w.run(0)) break; continue; }
        while (!w.run(4));
        expect(key(w), `${k} ${i}`).toEqual(key(build(d)));
      }
    }
  });
});
