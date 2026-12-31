// Problems found by the separate agent in its thirteenth review.
import { describe, expect, it } from 'vitest';
import { addWall, emptyDoc, type Doc, type Pt } from '../src/core/doc.ts';
import { dragWall } from '../src/core/move.ts';
import { World } from '../src/core/world.ts';
import { COURSE_Y } from '../src/core/constants.ts';
import { averageStoneSize, bbox, distStone, distToWalls, mulberry, worstPoke } from './helpers.ts';
import scenes from './data/gaps.json' with { type: 'json' };

const roofs = (w: World) => JSON.stringify(w.roofs().map((r) => r.key).sort());
/** Scenes in which adding the walls one by one gives another roof than all at once. */
const differs = (walls: [Pt[], boolean][]) => {
  const w = new World();
  let d: Doc = emptyDoc(1);
  for (const [p, closed] of walls) { d = addWall(d, p, closed); w.setDoc(d); }
  const f = new World(); f.setDoc(d);
  return roofs(w) !== roofs(f);
};
const RING: Pt[] = [[0.675, 0.062], [-0.681, 0.29], [-0.373, -0.371], [0.509, -0.719]], LINE: Pt[] = [[-3.735, -1.943], [2.138, 3.98]];

describe('whole app, thirteenth review', () => {
  it('a tiny house keeps the same roof after a reload when a wall is drawn past it', () => {
    expect(differs([[RING, true], [LINE, false]])).toBe(false);
    const rnd = mulberry(13), bad: number[] = [];
    for (let i = 0; i < 300; i++) {
      const j = (p: Pt[]): Pt[] => p.map(([x, z]) => [x + (rnd() - 0.5) * 0.04, z + (rnd() - 0.5) * 0.04]);
      if (differs([[j(RING), true], [j(LINE), false]])) bad.push(i);
    }
    expect(bad).toEqual([]);
  });
  it('a small loop with a wall beside it is the same built step by step', () => {
    const rnd = mulberry(29), bad: number[] = [];
    for (let i = 0; i < 3000; i++) {
      const n = 3 + Math.floor(rnd() * 5), r = 0.3 + rnd() * 1.6, a = rnd() * 6, loop: Pt[] = [];
      for (let k = 0; k < n; k++) { const t = a + (k * 6.283) / n, q = r * (0.6 + rnd() * 0.6); loop.push([q * Math.cos(t), q * Math.sin(t)]); }
      const t = rnd() * 6.283, o = (rnd() - 0.5) * 3 * r, l = 1 + rnd() * 4, line: Pt[] = [[-l * Math.cos(t) - o * Math.sin(t), -l * Math.sin(t) + o * Math.cos(t)], [l * Math.cos(t) - o * Math.sin(t), l * Math.sin(t) + o * Math.cos(t)]];
      if (differs([[loop, true], [line, false]])) bad.push(i);
    }
    expect(bad).toEqual([]);
  });
  it('no gap over 5% where several joints meet in one spot', () => {
    for (const scene of scenes as unknown as Doc[]) {
      const d = { ...scene, openings: [] };
      const w = new World(); w.setDoc(d);
      const stones = w.stones();
      let worst = 0;
      for (let c = 0; c < 6; c++) {
        // The emptiest spot low in the course (some stones are split further up), climbing from every stone corner.
        const row = stones.filter((s) => s.y0 < COURSE_Y[c] + 0.04 && s.y1 > COURSE_Y[c] + 0.04).map((s) => ({ s, b: bbox(s.outer) }));
        for (const { s } of row) for (let i = 0; i < s.outer.length; i += 2) {
          let x = s.outer[i], z = s.outer[i + 1], m = 0;
          const near = row.filter(({ b }) => x > b.x0 - 0.08 && x < b.x1 + 0.08 && z > b.z0 - 0.08 && z < b.z1 + 0.08).map((q) => q.s);
          for (let h = 0.01; h > 0.0002;) {
            let better = false;
            for (let k = 0; k < 8; k++) {
              const a = x + h * Math.cos(k * 0.7854), b = z + h * Math.sin(k * 0.7854), r = Math.min(0.1, ...near.map((q) => distStone(q, a, b)));
              if (Math.hypot(a - s.outer[i], b - s.outer[i + 1]) < 0.04 && r > m + 1e-6 && distToWalls(d, a, b) < 0.246) { m = r; x = a; z = b; better = true; break; }
            }
            if (!better) h /= 2;
          }
          worst = Math.max(worst, 2 * m);
        }
      }
      expect(worst / averageStoneSize(stones)).toBeLessThanOrEqual(0.05);
    }
  });
  it('stones stay inside the wall at almost straight bends', () => {
    for (const h of [0.0005, 0.002, 0.005, 0.0088, 0.012, 0.03]) {
      const d = addWall(emptyDoc(1), [[0, 0], [2, 0], [4, h]], false), w = new World(); w.setDoc(d);
      expect(worstPoke(d, w.stones()), `${h}`).toBeLessThan(0.001);
    }
  });
  it('pulling a wall in a grid of streets leaves far away streets alone', () => {
    let g = emptyDoc(3);
    for (let i = 0; i < 14; i++) { const a = (i - 6.5) * 3; for (let k = 0; k < 7; k++) { g = addWall(g, [[-21 + k * 6, a], [-15 + k * 6, a]], false); g = addWall(g, [[a, -21 + k * 6], [a, -15 + k * 6]], false); } }
    const id = 89, w = g.walls.find((q) => q.id === id)!, e = dragWall(g, id, 2.5, 0.5, 0.4);
    let far = 0;
    e.walls.forEach((q, i) => g.walls[i].pts.forEach((p, k) => { if (Math.hypot(q.pts[k][0] - p[0], q.pts[k][1] - p[1]) > 0.1) far = Math.max(far, Math.min(...w.pts.map((c) => Math.hypot(p[0] - c[0], p[1] - c[1])))); }));
    expect(far).toBeLessThan(7);
  });
});
