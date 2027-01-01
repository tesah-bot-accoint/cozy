// Problems found by the separate reviewer in the whole app (seventh review), kept as tests.
import { describe, expect, it } from 'vitest';
import { addWall, emptyDoc, type Doc, type Pt } from '../src/core/doc.ts';
import { inRing } from '../src/core/geom.ts';
import { dragWall } from '../src/core/move.ts';
import { strokeToPath } from '../src/core/stroke.ts';
import { World } from '../src/core/world.ts';
import { arc, distToWalls, line, mulberry, poly, scribble, type P } from './helpers.ts';

const build = (d: Doc) => { const w = new World(); w.setDoc(d); return w; };
const add = (d: Doc, s: P[]) => { const p = strokeToPath(s, d); return p ? addWall(d, p.pts, p.closed) : d; };
const box = (x: number, z: number, a: number, b: number, t = 0): Pt[] => ([[0, 0], [a, 0], [a, b], [0, b]] as Pt[]).map(([p, q]) => [x + p * Math.cos(t) - q * Math.sin(t), z + p * Math.sin(t) + q * Math.cos(t)]);
/** How far any roof reaches past the nearest wall. */
const reach = (d: Doc) => { let m = 0; for (const r of build(d).roofs()) for (let i = 0; i < r.outline.length; i += 2) { const x = r.outline[i], z = r.outline[i + 1]; if (!d.walls.some((w) => w.closed && inRing(w.pts.flat(), x, z))) m = Math.max(m, distToWalls(d, x, z)); } return m; };
/** Ground inside this loop, clear of walls, without a roof (square metres). */
function bare(d: Doc, loop: readonly Pt[]): number {
  const roofs = build(d).roofs(), xs = loop.map((p) => p[0]), zs = loop.map((p) => p[1]), C = 0.05;
  let n = 0;
  for (let x = Math.min(...xs); x < Math.max(...xs); x += C) for (let z = Math.min(...zs); z < Math.max(...zs); z += C)
    if (inRing(loop.flat(), x, z) && distToWalls(d, x, z) > 0.25 && !roofs.some((r) => inRing(r.outline, x, z))) n++;
  return n * C * C;
}

describe('whole app, seventh review', () => {
  it('no roof shoots out past the house where walls meet at a shallow angle', () => {
    const house = addWall(emptyDoc(1), box(0, 0, 8, 6), true);
    for (const [a, b] of [[0.8, 0.4], [0.7, 0.5], [0.9, 0.6], [1, 0.5], [1.2, 0.4], [2, 0.4], [3, 0.2]]) {
      const d = addWall(house, [[a, 0], [b, 6]], false);
      expect(reach(d), `${a} ${b}`).toBeLessThan(1.1); expect(bare(d, box(0, 0, 8, 6)), `${a} ${b}`).toBe(0);
      expect(reach(add(add(emptyDoc(1), poly(...box(0, 0, 8, 6), [0, 0])), line(a, 0, b, 6)))).toBeLessThan(1.1);
    }
    const d = addWall(house, [[1.5, 0], [1.5, 6]], false);
    for (const m of [-0.6, -0.8, -1, -1.2]) expect(reach(dragWall(d, 2, 6, m, 0)), `${m}`).toBeLessThan(1.1);
  });
  it('random overlapping houses, circles, lines and scribbles have no roof spurs and no bare floor', () => {
    const rnd = mulberry(17), bad: string[] = [];
    for (let k = 0; k < 500; k++) {
      const b = box(-4, -3, 8, 6), a = rnd() * 6.283, x = rnd() * 8 - 4, z = rnd() * 6 - 3;
      let d = addWall(emptyDoc(1), b, true);
      const kind = k % 4, c = box(x, z, 2 + rnd() * 5, 2 + rnd() * 5, a);
      d = kind === 0 ? add(d, arc(x, z, 1 + rnd() * 3, 0, 6.283)) : kind === 1 ? addWall(d, c, true) : kind === 2 ? add(d, line(x, z, x + 7 * Math.cos(a), z + 7 * Math.sin(a))) : add(d, scribble(rnd, 5, 30));
      const r = reach(d), h = Math.max(...d.walls.filter((w) => w.closed).map((w) => bare(d, w.pts)), 0);
      if (r > 1.3 || h > 0.05) bad.push(`${k}: reach ${r.toFixed(2)} bare ${h.toFixed(2)}`);
    }
    expect(bad).toEqual([]);
  });
  it('a narrow loop keeps its whole roof when it crosses a house', () => {
    const house = box(0, 0, 5, 4);
    for (const strip of [[[2, 2], [2, 8], [2.6, 8], [2.6, 2]], [[4.421, 3.527], [0.11, 6.06], [-0.245, 5.456], [4.066, 2.923]]] as Pt[][]) expect(bare(addWall(addWall(emptyDoc(1), strip, true), house, true), strip)).toBeLessThan(0.02);
    const rnd = mulberry(6), bad: string[] = [];
    for (let k = 0; k < 150; k++) { const s = box(rnd() * 5, rnd() * 4, 5, 0.65 + (k % 6) * 0.09, rnd() * 6.283), b = bare(addWall(addWall(emptyDoc(1), s, true), house, true), s); if (b > 0.05) bad.push(`${k}: ${b.toFixed(2)}`); }
    expect(bad).toEqual([]);
  });
  it('a tiny square of four separate walls gets a roof too', () => {
    const rnd = mulberry(2), bad: string[] = [];
    for (const s of [0.75, 0.8, 0.9]) for (let k = 0; k < 40; k++) {
      const q = box(rnd() * 20 - 10, rnd() * 20 - 10, s, s, rnd() * 6.283);
      let d = emptyDoc(1);
      for (let i = 0; i < 4; i++) d = addWall(d, [q[i], q[(i + 1) % 4]], false);
      if (bare(d, q) > 0.01) bad.push(`${s} ${k}`);
    }
    expect(bad).toEqual([]);
  });
  it('building step by step equals building all at once, also with tiny and overlapping rooms', () => {
    const rnd = mulberry(23), w = new World(), key = (q: World) => [q.roofs().map((r) => [...r.outline].join() + '|' + [...r.tiles].join()).sort(), q.plants()];
    for (let k = 0; k < 25; k++) {
      let d = emptyDoc(k % 3);
      for (let i = 0; i < 6; i++) {
        const x = rnd() * 8 - 4, z = rnd() * 8 - 4, q = box(x, z, 0.65 + rnd() * (i % 2 ? 5 : 0.6), 0.65 + rnd() * (i % 3 ? 0.6 : 5), rnd() * 6.283);
        if (i === 4) d = dragWall(d, d.walls[0].id, rnd() * 3, rnd() - 0.5, rnd() - 0.5);
        else if (i === 2) for (let e = 0; e < 4; e++) d = addWall(d, [q[e], q[(e + 1) % 4]], false);
        else d = addWall(d, q, true);
        w.setDoc(d);
        expect(key(w), `${k} ${i}`).toEqual(key(build(d)));
      }
    }
  });
});
