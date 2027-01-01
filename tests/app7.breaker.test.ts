// Problems found by the separate reviewer in the whole app (ninth review), kept as tests.
import { describe, expect, it } from 'vitest';
import { addWall, emptyDoc, type Doc, type Pt } from '../src/core/doc.ts';
import { inRing } from '../src/core/geom.ts';
import { TILE_FLOATS, type Roof } from '../src/core/roof.ts';
import { warmUp } from '../src/core/warmup.ts';
import { World } from '../src/core/world.ts';
import { distToWalls, mulberry } from './helpers.ts';
import { village } from './village.ts';

for (const _ of warmUp());
const build = (d: Doc) => { const w = new World(); w.setDoc(d); return w; };
const doc = (...walls: [Pt[], boolean][]) => walls.reduce((d, [p, c]) => addWall(d, p, c), emptyDoc(1));
const box = (x: number, z: number, a: number, b: number, t = 0): Pt[] => ([[0, 0], [a, 0], [a, b], [0, b]] as Pt[]).map(([p, q]) => [x + p * Math.cos(t) - q * Math.sin(t), z + p * Math.sin(t) + q * Math.cos(t)]);
const covered = (w: World, x: number, z: number) => w.roofs().some((r) => inRing(r.outline, x, z));
/** How far roofs reach over open ground: the largest distance from any wall outside of rooms. */
function reach(d: Doc): number {
  const w = build(d); let m = 0;
  for (const r of w.roofs()) for (let i = 0; i < r.outline.length; i += 2) for (let k = 0; k < 4; k++) {
    const o = r.outline, j = (i + 2) % o.length, x = o[i] + ((o[j] - o[i]) * k) / 4, z = o[i + 1] + ((o[j + 1] - o[i + 1]) * k) / 4;
    if (!w.enclosed(x, z)) m = Math.max(m, distToWalls(d, x, z));
  }
  return m;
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


/** A house around a square yard with a gateway this wide between wall middles. */
const court = (g: number, x = 0, z = 0, t = 0): Pt[] => ([[0, 0], [8, 0], [8, 8], [3.5 + g, 8], [3.5 + g, 6], [6, 6], [6, 2], [2, 2], [2, 6], [3.5, 6], [3.5, 8], [0, 8]] as Pt[]).map(([p, q]) => [x + p * Math.cos(t) - q * Math.sin(t), z + p * Math.sin(t) + q * Math.cos(t)]);

describe('whole app, ninth review', () => {
  it('places that look closed but are not do not slow down edits elsewhere', () => {
    const odd: Pt[][] = [[[2.643, 0.502], [1.806, 4.783]], [[0.038, 2.654], [3.743, 4.35]], [[1.002, 4.332], [1.873, 0.631]]], K = 3;
    let d = village(); d = { ...d, walls: d.walls.slice(0, 200 - 3 * K) };
    const plain = d;
    for (let i = 0; i < K; i++) for (const s of odd) d = addWall(d, s.map(([x, z]): Pt => [x - 27 + 11 * i, z + 22]), false);
    expect(d.walls).toHaveLength(200);
    const time = (base: Doc) => { const w = new World(), e = addWall(base, [[33, 0], [33, 2]], false); let best = Infinity; for (let i = 0; i < 12; i++) { w.setDoc(base); const t = performance.now(); w.setDoc(e); best = Math.min(best, performance.now() - t); } return best; };
    const a = time(plain), b = time(d);
    console.log('far wall (ms):', a.toFixed(2), 'with odd places', b.toFixed(2));
    expect(b).toBeLessThan(2 * a + 1);
  });
  it('a yard with an open gateway stays open to the sky, however narrow the gateway', () => {
    for (const g of [0.7, 0.8, 0.85, 0.9, 0.95, 1, 1.1, 1.2, 1.25, 1.5]) for (const t of [0, 0.5]) {
      const d = doc([court(g, 1, 1, t), true]), w = build(d), at = (p: number, q: number): Pt => [1 + p * Math.cos(t) - q * Math.sin(t), 1 + p * Math.sin(t) + q * Math.cos(t)];
      const name = `${g} ${t}`, [mx, mz] = at(4, 4);
      // The yard is either a room with a roof and no plants, or open.
      // (Slits of less than 20 cm count as closed or not depending on the angle; a yard behind one may be open without plants.)
      if (g < 0.72) { if (covered(w, mx, mz)) expect(w.enclosed(mx, mz), name).toBe(true); }
      else expect(covered(w, mx, mz), name).toBe(w.enclosed(mx, mz));
      expect(w.plants().filter((p) => p.kind !== 'ivy' && covered(w, p.x, p.z) && distToWalls(d, p.x, p.z) > 0.9), name).toEqual([]);
      for (const [p, q] of [[1, 1], [7, 1], [1, 7], [7, 7], [1, 4], [2.5, 7]]) { const [x, z] = at(p, q); expect(covered(w, x, z), `${name} house at ${p},${q}`).toBe(true); }
    }
    // Four touching houses around a yard with one gap.
    const d = doc([box(0, 0, 8, 2), true], [box(0, 2, 2, 6), true], [box(6, 2, 2, 6), true], [box(2, 6, 3, 2), true]), w = build(d);
    expect(w.enclosed(4, 4)).toBe(false); expect(covered(w, 4, 4)).toBe(false); expect(covered(w, 1, 1)).toBe(true);
  });
  it('no roof runs out along a wall over open ground', () => {
    const ring = Array.from({ length: 20 }, (_, i): Pt => [2.9 + 3.1 * Math.cos((i * Math.PI) / 10), 6 + 3.1 * Math.sin((i * Math.PI) / 10)]);
    expect(reach(doc([[[1, 5], [6.6, 5], [6.6, 8.4], [1, 8.4]], true], [ring, true], [[[5, 3], [7.7, 1.4]], false]))).toBeLessThan(1.1);
    const rnd = mulberry(41), bad: string[] = [];
    for (let k = 0; k < 700; k++) {
      const x = rnd() * 6, z = rnd() * 6, a = rnd() * 6.283, l = 1 + rnd() * 5, r = 1.5 + rnd() * 2, cx = rnd() * 6, cz = rnd() * 6;
      const m = reach(doc([box(0, 0, 3 + rnd() * 4, 3 + rnd() * 3), true], k % 2 ? [box(cx, cz, 2 + rnd() * 4, 2 + rnd() * 4, rnd() * 6), true] : [Array.from({ length: 20 }, (_, i): Pt => [cx + r * Math.cos((i * Math.PI) / 10), cz + r * Math.sin((i * Math.PI) / 10)]), true], [[[x, z], [x + l * Math.cos(a), z + l * Math.sin(a)]], false]));
      if (m > 1.25) bad.push(`${k}: ${m.toFixed(2)}`);
    }
    expect(bad).toEqual([]);
  });
  it('L- and T-shaped roofs are tiled up to the ridge', () => {
    const rnd = mulberry(52), bad: string[] = [], check = (n: string, l: Pt[]) => { for (const f of build(doc([l, true])).roofs()) { const p = barePatch(f); if (p > 0.25) bad.push(`${n}: ${p.toFixed(2)}`); } };
    check('T', [[0, 0], [6.502, 0], [6.502, 1.454], [2.981, 1.454], [2.981, 3.25], [1.517, 3.25], [1.517, 1.454], [0, 1.454]]);
    check('L', [[0, 0], [9.242, 0], [9.242, 2.454], [4.353, 2.454], [4.353, 6.293], [0, 6.293]]);
    for (let k = 0; k < 500; k++) {
      const a = 4 + rnd() * 6, b = 1.2 + rnd() * 3, c = 1.2 + rnd() * 3, e = 1 + rnd() * 3, o = rnd() * (a - c);
      check(`${k}`, k % 2 ? [[0, 0], [a, 0], [a, b], [c, b], [c, b + e], [0, b + e]] : [[0, 0], [a, 0], [a, b], [o + c, b], [o + c, b + e], [o, b + e], [o, b]]);
    }
    expect(bad).toEqual([]);
  });
  it('yards and odd places are the same built step by step or all at once', () => {
    const rnd = mulberry(64), w = new World(), key = (q: World) => [q.roofs().map((r) => [...r.outline].join() + '|' + [...r.tiles].join() + '|' + [...r.surface.v].join()).sort(), q.plants()];
    for (let k = 0; k < 40; k++) {
      let d = emptyDoc(k);
      for (let i = 0; i < 7; i++) {
        const x = rnd() * 10 - 5, z = rnd() * 10 - 5, a = rnd() * 6.283, l = 3 + rnd() * 4;
        if (i === 0) d = addWall(d, court(0.7 + rnd() * 0.7, -4, -4), true);
        else if (i === 3) d = addWall(d, box(x, z, 1 + rnd() * 3, 1 + rnd() * 3, a), true);
        else if (i === 5) d = { ...d, walls: d.walls.filter((_, j) => j !== 1 + (k % 3)) };
        else d = addWall(d, [[x, z], [x + l * Math.cos(a), z + l * Math.sin(a)]], false);
        w.setDoc(d);
        expect(key(w), `${k} ${i}`).toEqual(key(build(d)));
      }
    }
  });
});
