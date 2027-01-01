// Problems found by the separate reviewer in the whole app (sixth review), kept as tests.
import { describe, expect, it } from 'vitest';
import { jtMiter, offset, toPath, inPath } from '../src/core/clip.ts';
import { addWall, emptyDoc, type Doc, type Pt } from '../src/core/doc.ts';
import { inRing } from '../src/core/geom.ts';
import { strokeToPath } from '../src/core/stroke.ts';
import { World } from '../src/core/world.ts';
import { TILE_FLOATS, type Roof } from '../src/core/roof.ts';
import { distToWalls, mulberry, poly, type P } from './helpers.ts';

const build = (d: Doc) => { const w = new World(); w.setDoc(d); return w; };
const roofsOf = (l: Pt[]) => build(addWall(emptyDoc(1), l, true)).roofs();
const star = (n: number, r0: number, r1: number, off = 0, wob = () => 0): Pt[] => Array.from({ length: n * 2 }, (_, i) => { const a = off + (i * Math.PI) / n, r = (i % 2 ? r1 : r0) + wob(); return [r * Math.cos(a), r * Math.sin(a)]; });
const DARTS: Pt[][] = [[[7, 1], [12, 2.5], [10, 7], [8.5, 4], [6, 6]], [[0, 0], [2, 0], [4, 4], [6, 0], [8, 0], [4, 7]], [[0, 0], [6, 3], [0, 6], [2, 3]]];
const rnd = mulberry(21), w = () => rnd() * 0.8 - 0.4;
const SHAPES: Pt[][] = [star(5, 3.4, 1.9), star(4, 4, 2), ...DARTS, ...Array.from({ length: 12 }, () => star(5, 3.6, 2, rnd() * 6, w)),
  // Arrows with an inner corner of 45 to 90 degrees.
  ...Array.from({ length: 12 }, (_, k): Pt[] => { const t = ((45 + k * 4) * Math.PI) / 360, h = 3 / Math.tan(t); return [[0, 0], [3, h], [1, h + 3], [-1.4, h + 2.5], [-3, h]]; }),
  [[0, 0], [7, 0.5], [6.5, 3.5], [3.5, 3], [3, 7], [-0.5, 6.5]], [[0, 0], [6, 0], [6, 3], [3, 3], [3, 6], [0, 6]]];

/** Largest difference in height between a roof and the ideal one, which rises evenly from every side. */
function shapeError({ outline, surface: { v, i } }: Roof): string {
  const levels: { d: number; p: ReturnType<typeof offset> }[] = [];
  for (let d = 0; ; d += 0.05) { const p = d ? offset([toPath(outline)], -d, jtMiter, 3) : [toPath(outline)]; if (!p.length) break; levels.push({ d, p }); }
  let worst = 0, at = '';
  for (let k = 0; k < i.length; k += 3) {
    const [a, b, c] = [i[k] * 3, i[k + 1] * 3, i[k + 2] * 3], len = Math.max(Math.hypot(v[a] - v[b], v[a + 2] - v[b + 2]), Math.hypot(v[c] - v[b], v[c + 2] - v[b + 2]), Math.hypot(v[a] - v[c], v[a + 2] - v[c + 2])), n = Math.ceil(len / 0.2);
    if (v[a + 1] < 2.45 || v[b + 1] < 2.45 || v[c + 1] < 2.45) continue;
    for (let s = 0; s <= n; s++) for (let t = 0; s + t <= n; t++) {
      const f = [s / n, t / n, 1 - (s + t) / n], [x, y, z] = [0, 1, 2].map((q) => v[a + q] * f[0] + v[b + q] * f[1] + v[c + q] * f[2]);
      let d = 0;
      for (const l of levels) { if (l.p.filter((p) => inPath(p, x, z)).length % 2) d = l.d; else break; }
      const e = Math.abs(y - (2.49 + 5.2 * (1 - Math.exp((-(d + 0.025) * 0.95) / 5.2))));
      if (e > worst) { worst = e; at = `${x.toFixed(2)},${z.toFixed(2)}`; }
    }
  }
  return worst > 0.25 ? `${worst.toFixed(2)} off at ${at}` : '';
}
/** Largest patch of roof no tile lies over, in square metres. */
function barePatch({ outline, tiles }: Roof): number {
  const C = 0.08, xs = outline.filter((_, i) => i % 2 === 0), zs = outline.filter((_, i) => i % 2), x0 = Math.min(...xs), z0 = Math.min(...zs), nx = Math.ceil((Math.max(...xs) - x0) / C), nz = Math.ceil((Math.max(...zs) - z0) / C);
  const bare = new Uint8Array(nx * nz);
  for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) if (inRing(outline, x0 + (i + 0.5) * C, z0 + (j + 0.5) * C)) bare[i * nz + j] = 1;
  for (let k = 0; k < tiles.length; k += TILE_FLOATS) {
    const [x, , z, ux, uz, vx, , vz, w] = tiles.subarray(k, k + TILE_FLOATS), n = ux * vz - uz * vx, R = Math.hypot(vx, vz) / 2 + w;
    if (Math.abs(n) < 1e-6) continue;
    for (let i = Math.max(0, Math.floor((x - R - x0) / C)); i <= Math.min(nx - 1, (x + R - x0) / C); i++) for (let j = Math.max(0, Math.floor((z - R - z0) / C)); j <= Math.min(nz - 1, (z + R - z0) / C); j++) {
      const X = x0 + (i + 0.5) * C - x, Z = z0 + (j + 0.5) * C - z, s = (X * vz - Z * vx) / n, t = (ux * Z - uz * X) / n;
      if (Math.abs(s) <= w / 2 + 0.02 && Math.abs(t) <= 0.5) bare[i * nz + j] = 0;
    }
  }
  let most = 0;
  for (let k = 0; k < bare.length; k++) if (bare[k]) {
    const todo = [k]; bare[k] = 0; let n = 0;
    while (todo.length) { const q = todo.pop()!; n++; for (const o of [q - nz, q + nz, q % nz ? q - 1 : -1, (q + 1) % nz ? q + 1 : -1]) if (bare[o]) { bare[o] = 0; todo.push(o); } }
    most = Math.max(most, n * C * C);
  }
  return most;
}

describe('whole app, sixth review', () => {
  it('even the smallest loops get a roof, wherever they are', () => {
    const r = mulberry(4), bad: string[] = [], ring = (n: number, d: number): Pt[] => Array.from({ length: n }, (_, i) => [(d / 2) * Math.cos((i * 2 * Math.PI) / n), (d / 2) * Math.sin((i * 2 * Math.PI) / n)]);
    const sq = (s: number): Pt[] => [[0, 0], [s, 0], [s, s], [0, s]], tri = (s: number): Pt[] => [[0, 0], [s, 0], [s / 2, s * 0.866]], wedge = (l: number, h: number): Pt[] => [[0, 0], [l, 0], [l, h]];
    for (const [name, l] of [['square 0.7', sq(0.7)], ['square 0.8', sq(0.8)], ['square 0.9', sq(0.9)], ['circle 0.9', ring(16, 0.9)], ['circle 1.0', ring(16, 1)], ['triangle 1.3', tri(1.3)], ['triangle 1.4', tri(1.4)], ['triangle 1.5', tri(1.5)], ['wedge 5', wedge(5, 0.9)], ['wedge 10', wedge(10, 0.8)]] as const)
      for (let k = 0; k < 40; k++) {
        const a = r() * 6.283, x = r() * 20 - 10, z = r() * 20 - 10, m = l.map(([p, q]): Pt => [x + p * Math.cos(a) - q * Math.sin(a), z + p * Math.sin(a) + q * Math.cos(a)]);
        const d = addWall(emptyDoc(1), m, true), roofs = build(d).roofs();
        let open = 0;
        for (let i = 0; i < 400; i++) { const px = Math.min(...m.map((q) => q[0])) + r() * 11, pz = Math.min(...m.map((q) => q[1])) + r() * 11; if (inRing(m.flat(), px, pz) && distToWalls(d, px, pz) > 0.25 && !roofs.some((f) => inRing(f.outline, px, pz))) open++; }
        if (roofs.length !== 1 || open) bad.push(`${name} at ${x.toFixed(2)},${z.toFixed(2)}`);
      }
    expect(bad).toEqual([]);
  });
  it('a tiny loop drawn by hand gets a roof, and loses it when it is opened again', () => {
    const s: P[] = poly([0, 0], [1.4, 0], [0.7, 1.21], [0, 0]), p = strokeToPath(s, emptyDoc(1))!, w = new World(), d = addWall(emptyDoc(1), p.pts, p.closed);
    expect(p.closed).toBe(true); w.setDoc(d); expect(w.roofs()).toHaveLength(1);
    w.setDoc(emptyDoc(1)); expect(w.roofs()).toHaveLength(0);
  });
  it('roofs rise evenly from every side, without shelves', () => {
    const bad: string[] = [];
    SHAPES.forEach((l, k) => { for (const f of roofsOf(l)) { const e = shapeError(f); if (e) bad.push(`${k}: ${e}`); } });
    expect(bad).toEqual([]);
  });
  it('no part of a roof is left without tiles', () => {
    const bad: string[] = [];
    SHAPES.forEach((l, k) => { for (const f of roofsOf(l)) { const b = barePatch(f); if (b > 0.25) bad.push(`${k}: ${b.toFixed(2)}`); } });
    expect(bad).toEqual([]);
  });
});
