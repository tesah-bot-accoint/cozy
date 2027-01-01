import { describe, expect, it } from 'vitest';
import { WALL_THICKNESS } from '../src/core/constants.ts';
import { addWall, emptyDoc, type Doc } from '../src/core/doc.ts';
import { dragWall } from '../src/core/move.ts';
import { strokeToPath } from '../src/core/stroke.ts';
import { World } from '../src/core/world.ts';
import { distSeg, mulberry, type P } from './helpers.ts';

describe('whole app, twenty-third review', () => {
  it('a house with a roof has no slit where the stroke ends', () => {
    const rnd = mulberry(23), bad: string[] = [];
    let roofs = 0, open = 0;
    for (let k = 0; k < 600; k++) {
      // Round a box and almost back: the end misses the start by 0.5 to 0.8 m, in any direction.
      const w = 3 + rnd() * 4, h = 3 + rnd() * 4, a = rnd() * 2 * Math.PI, g = 0.5 + rnd() * 0.3;
      const c: P[] = [[w / 2, 0], [w, 0], [w, h], [0, h], [0, 0], [w / 2 + g * Math.cos(a), g * Math.sin(a)]], s: P[] = [];
      for (let i = 1; i < c.length; i++) for (let n = 0; n <= 30; n++) s.push([c[i - 1][0] + ((c[i][0] - c[i - 1][0]) * n) / 30, c[i - 1][1] + ((c[i][1] - c[i - 1][1]) * n) / 30]);
      const p = strokeToPath(s, emptyDoc(7))!, world = new World(), q = p.pts;
      world.setDoc(addWall(emptyDoc(7), q, p.closed));
      if (!world.roofs().length) { open++; continue; }
      roofs++;
      if (p.closed) continue;
      // Each end must touch the rest of the wall, unless the other one does.
      const reach = (e: P, from: number, to: number) => { let d = Infinity; for (let i = from; i < to; i++) d = Math.min(d, distSeg(e[0], e[1], q[i][0], q[i][1], q[i + 1][0], q[i + 1][1])); return d; };
      const slit = Math.min(reach(q[0] as P, 2, q.length - 1), reach(q[q.length - 1] as P, 0, q.length - 3)) - WALL_THICKNESS;
      if (slit > 0.01) bad.push(`${k}: ${slit.toFixed(3)}`);
    }
    expect(roofs).toBeGreaterThan(100); expect(open).toBeGreaterThan(50);
    expect(bad).toEqual([]);
  }, 60_000);
});
describe('numbers that a save can keep', () => {
  it('no stroke or pull leaves a minus zero behind', () => {
    const minus = (d: Doc) => d.walls.some((w) => w.pts.some((p) => p.some((v) => Object.is(v, -0)))) || d.openings.some((o) => Object.is(o.s, -0));
    let d = emptyDoc(7);
    const p = strokeToPath([[-0.0002, -3], [-0.0002, 3]], d)!;
    d = addWall(d, p.pts, p.closed); expect(minus(d)).toBe(false);
    expect(minus(dragWall(addWall(emptyDoc(7), [[0.5, 1], [4, 1]], false), 1, 0, -0.5002, -1.0002))).toBe(false);
  });
});
