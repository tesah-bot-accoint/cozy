// Problems found by the separate agent in its sixteenth review.
import { describe, expect, it } from 'vitest';
import { area, boolean, buffer, ctDifference, ctUnion, toPath } from '../src/core/clip.ts';
import { HALF } from '../src/core/constants.ts';
import { addWall, emptyDoc, type Doc, type Pt } from '../src/core/doc.ts';
import { bare, box, build } from './bare.ts';
import { mulberry } from './helpers.ts';

/** Floor that is closed in by walls but has no roof, in square metres: each piece of floor larger than min. */
const bareFloor = (d: Doc, min: number) => {
  const lines = d.walls.map((w) => toPath((w.closed ? [...w.pts, w.pts[0]] : w.pts).flat())), floors = buffer(lines, HALF, 0.005).filter((p) => area(p) < -min).map((p) => p.slice().reverse());
  return floors.length ? boolean(ctDifference, floors, boolean(ctUnion, build(d).roofs().map((r) => toPath(r.outline)), [])).reduce((a, p) => a + area(p), 0) : 0;
};

describe('whole app, sixteenth review', () => {
  it('a house corner cut off by a slanting wall keeps its roof', () => {
    const house = box(0, 0, 5, 4), one = addWall(emptyDoc(7), house, true), bad: string[] = [];
    for (const k of [1, 1.1, 0.9, 0.8, 1.25, 2, 0.5]) for (let c = 0.1; c < 1.6; c += 0.02) {
      const n = bare(addWall(one, [[c + 1, -k], [-1 / k, k * c + 1].map((v, i) => (i ? k * (c + 1 / k) : v)) as Pt], false), house).length;
      if (n) bad.push(`slope ${k} at ${c.toFixed(2)}: ${n}`);
    }
    expect(bad).toEqual([]);
  });
  it('corners cut off anywhere in any house', () => {
    const rnd = mulberry(16), bad: string[] = [];
    for (let i = 0; i < 300; i++) {
      const w = 2.5 + rnd() * 3, h = 2.5 + rnd() * 3, house = box(0, 0, w, h), a = 0.3 + rnd() * 1.6, b = 0.3 + rnd() * 1.6, n = bare(addWall(addWall(emptyDoc(7), house, true), [[a * 1.8, -b * 0.8], [-a * 0.8, b * 1.8]], false), house).length;
      if (n) bad.push(`${i}: ${a.toFixed(3)} ${b.toFixed(3)} ${n}`);
    }
    expect(bad).toEqual([]);
  });
  it('walls that meet in many ways are the same built step by step', () => {
    const rnd = mulberry(62), roofs = (d: Doc, w = build(d)) => JSON.stringify(w.roofs().map((r) => r.key).sort());
    for (let k = 0; k < 120; k++) {
      const w = build(emptyDoc(1));
      let d = emptyDoc(1);
      for (let i = 0; i < 12; i++) {
        const x = (rnd() - 0.5) * 5, z = (rnd() - 0.5) * 5, t = rnd() * 6.283, l = 1 + rnd() * 3, m = 1 + rnd() * 2, at = (u: number, v: number): Pt => [x + u * Math.cos(t) - v * Math.sin(t), z + u * Math.sin(t) + v * Math.cos(t)];
        d = rnd() < 0.5 ? addWall(d, [at(0, 0), at(l, 0), at(l, m), at(0, m)], true) : addWall(d, [at(0, 0), at(l, 0)], false);
        w.setDoc(d);
      }
      expect(roofs(d, w), `${k}`).toBe(roofs(d));
    }
  });
  it('small floors where walls cross have a roof', () => {
    const tri = [[[1.344, 1.494], [-1.608, -1.205]], [[-1.141, -1.685], [1.677, 1.154]], [[0.524, 1.932], [-0.358, -1.97]]] as Pt[][];
    expect(bareFloor(tri.reduce((d, p) => addWall(d, p, false), emptyDoc(1)), 0.004)).toBeLessThan(0.001);
    const pocket = [[[-2.267, -1.828], [-2.975, -1.016], [-3.675, 1.91]], [[-2.361, -0.961], [-2.55, -0.527], [-5.026, 1.197]]] as Pt[][];
    expect(bareFloor(pocket.reduce((d, p) => addWall(d, p, false), emptyDoc(1)), 0.004)).toBeLessThan(0.001);
    const rnd = mulberry(61), bad: string[] = [];
    for (let i = 0; i < 600; i++) {
      let d = emptyDoc(1);
      for (let k = 3 + Math.floor(rnd() * 3); k > 0; k--) { const t = rnd() * 6.283, o = (rnd() - 0.5) * 1.6, c = Math.cos(t), s = Math.sin(t); d = addWall(d, [[-2 * c - o * s, -2 * s + o * c], [2 * c - o * s, 2 * s + o * c]], false); }
      const a = bareFloor(d, 0.004);
      if (a > 0.001) bad.push(`${i}: ${a.toFixed(4)}`);
    }
    expect(bad).toEqual([]);
  });
});
