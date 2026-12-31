// Problems found by the separate agent in its fourteenth review.
import { describe, expect, it } from 'vitest';
import { History } from '../src/app/history.ts';
import { pack, unpack } from '../src/app/save.ts';
import { addWall, emptyDoc, type Doc, type Pt } from '../src/core/doc.ts';
import { pathLength } from '../src/core/geom.ts';
import { dragWall } from '../src/core/move.ts';
import { World } from '../src/core/world.ts';
import scenes from './data/gaps2.json' with { type: 'json' };
import { strokeToPath } from '../src/core/stroke.ts';
import { gapShare } from './gaps.ts';
import { mulberry } from './helpers.ts';

/** Would this scene come back after a reload? */
const kept = (d: Doc, e: Doc) => { const h = new History(emptyDoc(1)); h.push(d); h.push(e); const u = unpack(pack(h)); return !!u && JSON.stringify(u.doc) === JSON.stringify(e); };

describe('whole app, fourteenth review', () => {
  it('a corner pulled exactly onto another one can still be saved', () => {
    const loops: Pt[][] = [[[0, 0], [3.96, 0], [2.025, 2.962]], [[0, 0], [4, 0], [4, 3], [0, 3]], [[0, 0], [3, -1], [4, 2], [2, 4], [-1, 2]]];
    for (const p of loops) for (const closed of [true, false]) for (let i = 0; i < p.length; i++) for (let j = 0; j < p.length; j++) for (const off of [0, 0.00005, 0.001, 0.02]) {
      if (i === j) continue;
      const d = addWall(emptyDoc(1), p, closed), e = dragWall(d, 1, pathLength(p.slice(0, i + 1)), p[j][0] - p[i][0] + off, p[j][1] - p[i][1]);
      expect(kept(d, e), `${p.length} ${closed} ${i} onto ${j} + ${off}`).toBe(true);
    }
  });
  it('every loop drawn by hand can be saved', () => {
    const rnd = mulberry(41), bad: number[] = [], start = emptyDoc(1);
    const ring = (x: number, z: number, r: number, a: number, b: number) => Array.from({ length: 61 }, (_, i): Pt => { const t = a + ((b - a) * i) / 60; return [x + r * Math.cos(t), z + r * Math.sin(t)]; });
    // A small ring drawn a little more than once round, and more like it.
    const rings = [ring(-1.1718818347435445, -1.6897372901439667, 0.4204177949926816, 1.5833730795420706, 9.200102781150491)];
    for (let k = 0; k < 20000; k++) { const a = rnd() * 6; rings.push(ring(rnd(), rnd(), 0.4 + rnd() * 0.4, a, a + 6 + rnd() * 3)); }
    rings.forEach((p, k) => { const s = strokeToPath(p, start); if (s && !kept(start, addWall(start, s.pts, s.closed))) bad.push(-1 - k); });
    for (let k = 0; k < 20000; k++) {
      // Wobbly rings that end a little before or after where they began, or go round nearly twice.
      const r = 0.4 + rnd() * 2, a = rnd() * 6, over = 5.6 + rnd() * (k % 2 ? 7 : 1.1), n = 25 + Math.floor(rnd() * 60), m = 2 + Math.floor(rnd() * 3), w = rnd() * 0.3, drift = rnd() * 0.4 - 0.2, p: Pt[] = [];
      for (let i = 0; i <= n; i++) { const t = a + (over * i) / n, q = r * (1 + w * Math.sin(m * t) + (drift * i) / n); p.push([q * Math.cos(t), q * Math.sin(t)]); }
      const s = strokeToPath(p, start);
      if (s && !kept(start, addWall(start, s.pts, s.closed))) bad.push(k);
    }
    expect(bad).toEqual([]);
  });
  it('whatever a pull does to joined walls can be saved', () => {
    const rnd = mulberry(14);
    // Whole numbers, so that points often land on each other.
    const n = () => Math.floor(rnd() * 7) - 3;
    for (let k = 0; k < 3000; k++) {
      let d = emptyDoc(1);
      for (let i = 0; i < 4; i++) {
        const p: Pt[] = [];
        while (p.length < 3) { const q: Pt = [n(), n()]; if (!p.some((o) => o[0] === q[0] && o[1] === q[1])) p.push(q); }
        d = addWall(d, p, rnd() < 0.6);
      }
      const w = d.walls[Math.floor(rnd() * 4)], c = Math.floor(rnd() * 3), e = dragWall(d, w.id, pathLength(w.pts.slice(0, c + 1)), n(), n());
      expect(kept(d, e), `${k}`).toBe(true);
    }
  });
  it('a loop with only a crack of floor left inside has a roof', () => {
    const w = new World();
    w.setDoc(addWall(emptyDoc(1), [[1.597, 3.125], [0.091, 3.721], [-0.906, 3.513], [0.621, 2.947]], true));
    expect(w.roofs().length).toBe(1);
  });
  it('no gap over 5% where walls cross at a shallow angle', () => {
    for (const d of scenes as unknown as Doc[]) expect(gapShare(d), `${d.seed}`).toBeLessThanOrEqual(0.05);
  });
});
