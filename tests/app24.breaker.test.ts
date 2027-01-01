import { describe, expect, it } from 'vitest';
import { addOpening, addWall, emptyDoc, type Doc, type Pt } from '../src/core/doc.ts';
import { dragWall } from '../src/core/move.ts';
import { nearestOnPath } from '../src/core/geom.ts';
import { strokeToPath } from '../src/core/stroke.ts';
import { World } from '../src/core/world.ts';
import type { Opening } from '../src/core/openings.ts';
import { arc, mulberry, overlapArea, type P } from './helpers.ts';

const build = (d: Doc) => { const w = new World(); w.setDoc(d); return w; };
const box = (d: Doc, x0: number, z0: number, x1: number, z1: number) => addWall(d, [[x0, z0], [x1, z0], [x1, z1], [x0, z1]], true);
const draw = (d: Doc, p: P[]) => { const q = strokeToPath(p, d)!; return addWall(d, q.pts, q.closed); };
const shaky = (a: P, b: P, r: () => number): P[] => { const h = r() * 6; return Array.from({ length: 25 }, (_, i): P => [a[0] + ((b[0] - a[0]) * i) / 24 + (i % 24 ? 0.03 * Math.sin(i * 0.4 + h) : 0), a[1] + ((b[1] - a[1]) * i) / 24 + (i % 24 ? 0.03 * Math.cos(i * 0.3 + h) : 0)]); };
/** How far the end of wall `id` nearest to wall `to` is from it. */
const off = (d: Doc, id: number, to: number) => { const o = d.walls.find((w) => w.id === id)!, t = d.walls.find((w) => w.id === to)!; return Math.min(...[0, -1].map((k) => nearestOnPath(t.pts, t.closed, ...(o.pts.at(k) as Pt)).d)); };
const sideAt = (d: Doc, id: number, x: number, z: number) => { const w = d.walls.find((q) => q.id === id)!; return nearestOnPath(w.pts, w.closed, x, z).s; };

describe('whole app, thirtieth review', () => {
  it('a short wall between two houses stretches when one of them moves', () => {
    const bad: string[] = [];
    for (const gap of [0.8, 1.1, 1.2, 1.4, 1.7]) for (let s = 0; s < 30; s++) {
      const r = mulberry(s * 7 + 1), z = -1 + 2 * r(), over = () => (r() - 0.5) * 0.5;
      const homes = box(box(emptyDoc(7), -5, -2, -1, 2), gap - 1, -2, 4, 2);
      const d = s ? draw(homes, shaky([-1 + over(), z], [gap - 1 + over(), z + over()], r)) : addWall(homes, [[-1, 1], [gap - 1, 1]], false);
      if (off(d, 3, 1) > 0.3 || off(d, 3, 2) > 0.3) continue;
      for (const [by, across] of [[0.7, 0], [0.3, 0], [0, 0.5], [-0.3, 0.2]]) {
        const e = dragWall(d, 2, sideAt(d, 2, gap - 1, 0), by, across);
        if (off(e, 3, 1) > off(d, 3, 1) + 0.05 || off(e, 3, 2) > off(d, 3, 2) + 0.05) bad.push(`${gap} ${s} ${by},${across}: ${off(e, 3, 1).toFixed(2)} ${off(e, 3, 2).toFixed(2)}`);
      }
    }
    expect(bad).toEqual([]);
  });
  it('a short cross wall in a house stays on both sides, and keeps its rooms apart', () => {
    const bad: string[] = [];
    for (const wide of [0.9, 1.2, 1.4, 1.6]) for (let s = 0; s < 30; s++) {
      const r = mulberry(s * 11 + 3), over = () => (r() - 0.5) * 0.4, house = box(emptyDoc(7), -4, 0, 4, wide), x = -1 + 2 * r();
      const d = s ? draw(house, shaky([x, over()], [x + over(), wide + over()], r)) : addWall(house, [[0, 0], [0, wide]], false), n = build(d).rooms.list.length;
      if (n !== 2) continue;
      const e = dragWall(d, 1, sideAt(d, 1, 0, wide), 0, 0.7), m = build(e).rooms.list.length;
      if (m !== 2) bad.push(`${wide} ${s}: ${n} -> ${m} rooms`);
    }
    expect(bad).toEqual([]);
  });
  it('so does one between a partition and the outer wall', () => {
    const bad: string[] = [];
    for (const wide of [0.9, 1.2, 1.4, 1.6]) for (let s = 0; s < 30; s++) {
      const r = mulberry(s * 13 + 5), over = () => (r() - 0.5) * 0.4, house = addWall(box(emptyDoc(7), -4, 0, 4, 5), [[-4, wide], [4, wide]], false), x = -1 + 2 * r();
      const d = s ? draw(house, shaky([x, over()], [x + over(), wide + over()], r)) : addWall(house, [[0, 0], [0, wide]], false), n = build(d).rooms.list.length;
      if (n !== 3) continue;
      const e = dragWall(d, 2, 4, 0, 0.7), m = build(e).rooms.list.length;
      if (m !== 3) bad.push(`${wide} ${s}: ${n} -> ${m} rooms`);
    }
    expect(bad).toEqual([]);
  });
  it('a short stub that stands on nothing else still comes along whole', () => {
    const d = addWall(box(emptyDoc(7), 0, -2, 4, 2), [[-1.2, 1], [0, 1]], false);
    expect(dragWall(d, 1, sideAt(d, 1, 0, 0), 0.7, 0).walls[1].pts.map((p) => p[0])).toEqual([-0.5, 0.7]);
  });
  it('no splinter of stone stands in an opening in a tight curve', () => {
    const bad: string[] = [];
    let n = 0;
    for (const r of [1.3, 1.4, 1.5, 1.6, 1.8, 2.2, 2.5, 4]) for (let k = 0; k < 16; k++) for (const kind of ['door', 'window'] as const) {
      const d = addOpening(draw(emptyDoc(7), arc(0, 0, r, k, k + 2 * Math.PI)), 1, k * 0.53, kind), w = build(d), o: Opening | undefined = w.openings()[0];
      if (!o) continue;
      n++;
      // The hole from face to face, 1 mm in from its edges.
      const u = o.width / 2 - 0.001, hole = [[-u, -0.5], [u, -0.5], [u, 0.5], [-u, 0.5]].flatMap(([a, b]) => [o.x + o.tx * a - o.tz * b, o.z + o.tz * a + o.tx * b]);
      for (const s of w.stones()) if (s.y0 < o.y1 - 0.01 && s.y1 > o.y0 + 0.01) { const a = overlapArea(s, { outer: hole, holes: [] } as unknown as typeof s); if (a > 1e-7) bad.push(`${r} ${k} ${kind}: ${(a * 1e4).toFixed(2)} cm2`); }
    }
    expect(n).toBeGreaterThan(150);
    expect(bad).toEqual([]);
  }, 30_000);
});
