// Problems found by the separate reviewer in the whole app (eighth review), kept as tests.
import { describe, expect, it } from 'vitest';
import { addWall, emptyDoc, type Doc, type Pt } from '../src/core/doc.ts';
import { inRing } from '../src/core/geom.ts';
import { dragWall } from '../src/core/move.ts';
import { World } from '../src/core/world.ts';
import { TILE_FLOATS, type Roof } from '../src/core/roof.ts';
import { distToWalls, mulberry } from './helpers.ts';

const build = (d: Doc) => { const w = new World(); w.setDoc(d); return w; };
const doc = (...walls: [Pt[], boolean][]) => walls.reduce((d, [p, c]) => addWall(d, p, c), emptyDoc(1));
const box = (x: number, z: number, a: number, b: number, t = 0): Pt[] => ([[0, 0], [a, 0], [a, b], [0, b]] as Pt[]).map(([p, q]) => [x + p * Math.cos(t) - q * Math.sin(t), z + p * Math.sin(t) + q * Math.cos(t)]);
/** Closed-in floor without a roof, by a flood fill from outside (square metres). */
function bare(d: Doc): number {
  const roofs = build(d).roofs(), pts = d.walls.flatMap((w) => w.pts), C = 0.04;
  const x0 = Math.min(...pts.map((p) => p[0])) - 0.6, z0 = Math.min(...pts.map((p) => p[1])) - 0.6;
  const nx = Math.ceil((Math.max(...pts.map((p) => p[0])) + 0.6 - x0) / C), nz = Math.ceil((Math.max(...pts.map((p) => p[1])) + 0.6 - z0) / C);
  const free = new Uint8Array(nx * nz), todo = [0];
  for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) free[i * nz + j] = distToWalls(d, x0 + i * C, z0 + j * C) > 0.262 ? 1 : 0;
  free[0] = 0;
  while (todo.length) {
    const k = todo.pop()!, i = Math.floor(k / nz), j = k % nz;
    for (let u = Math.max(0, i - 1); u <= Math.min(nx - 1, i + 1); u++) for (let v = Math.max(0, j - 1); v <= Math.min(nz - 1, j + 1); v++) if (free[u * nz + v]) { free[u * nz + v] = 0; todo.push(u * nz + v); }
  }
  let n = 0;
  free.forEach((f, k) => { if (f && !roofs.some((r) => inRing(r.outline, x0 + Math.floor(k / nz) * C, z0 + (k % nz) * C))) n++; });
  return n * C * C;
}
/** Seen from above, a roof's slopes and its underside each cover its outline exactly once. Returns the area too much or too little. */
function loose(d: Doc): number {
  let worst = 0;
  for (const r of build(d).roofs()) {
    const { v, i } = r.surface, o = r.outline;
    let sum = 0, own = 0;
    for (let k = 0; k < i.length; k += 3) { const [a, b, c] = [3 * i[k], 3 * i[k + 1], 3 * i[k + 2]]; sum += Math.abs((v[b] - v[a]) * (v[c + 2] - v[a + 2]) - (v[b + 2] - v[a + 2]) * (v[c] - v[a])) / 2; }
    for (let k = 0; k < o.length; k += 2) { const q = (k + 2) % o.length; own += (o[k] * o[q + 1] - o[q] * o[k + 1]) / 2; }
    worst = Math.max(worst, Math.abs(sum - 2 * Math.abs(own)));
  }
  return worst;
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

describe('whole app, eighth review', () => {
  it('a narrow arm of an L-shaped loop is roofed to its end', () => {
    const bad: string[] = [];
    for (const arm of [1.5, 3, 5]) for (const w of [0.56, 0.58, 0.6, 0.62, 0.64, 0.66, 0.7]) for (const o of [0, 0.033, 0.071]) for (const t of [0, 0.4]) {
      const l = ([[0, 0], [3 + arm, 0], [3 + arm, w], [3, w], [3, 3], [0, 3]] as Pt[]).map(([x, z]): Pt => [o + x * Math.cos(t) - z * Math.sin(t), o + x * Math.sin(t) + z * Math.cos(t)]);
      const roofs = build(doc([l, true])).roofs(), e = 3 + arm + 0.2, x = o + e * Math.cos(t) - (w / 2) * Math.sin(t), z = o + e * Math.sin(t) + (w / 2) * Math.cos(t);
      if (!roofs.some((r) => inRing(r.outline, x, z))) bad.push(`arm ${arm} width ${w} at ${o} turned ${t}`);
    }
    expect(bad).toEqual([]);
  });
  it('flags, wedges and slots between walls are roofed', () => {
    expect(bare(doc([[[1.137, 1.424], [7.377, 1.424], [7.348, 2.06], [3.988, 2.06], [3.926, 2.838], [1.166, 2.838]], true]))).toBeLessThan(0.01);
    expect(bare(doc([[[0.2, -4.4], [6.3, -4.4], [6.3, -3.9], [3, -3.9]], true]))).toBeLessThan(0.01);
    expect(bare(doc([[[-0.2, 0.1], [3.7, -0.2], [3.7, 2.8], [-0.2, 3.1]], false], [[[3.2, -1.7], [3.2, 4]], false]))).toBeLessThan(0.01);
  });
  it('no closed-in floor stays bare in random overlapping scenes, also where walls run close together', () => {
    const rnd = mulberry(31), bad: string[] = [];
    for (let k = 0; k < 400; k++) {
      const walls: [Pt[], boolean][] = [];
      for (let i = 0; i < 2 + (k % 4); i++) {
        const t = k % 2 ? 0 : rnd() * 6.283, x = rnd() * 5, z = rnd() * 5, a = 1 + rnd() * 4, b = 0.55 + rnd() * (i % 2 ? 3 : 0.4), q = box(x, z, a, b, t);
        walls.push(i % 3 === 2 ? [[q[0], q[2]], false] : [q, true]);
      }
      const b = bare(doc(...walls));
      if (b > 0.015) bad.push(`${k}: ${b.toFixed(3)}`);
    }
    expect(bad).toEqual([]);
  });
  it('random houses with narrow arms and notches are fully roofed, alone and across each other', () => {
    const rnd = mulberry(12), bad: string[] = [];
    for (let k = 0; k < 300; k++) {
      const walls: [Pt[], boolean][] = [];
      for (let i = 0; i <= k % 3; i++) {
        const t = k % 4 ? rnd() * 6.283 : 0, ox = rnd() * 4, oz = rnd() * 4, a = 3 + rnd() * 4, w = 0.54 + rnd() * 0.16, b = 1 + rnd() * 2, c = 1 + rnd() * 3, sk = (rnd() - 0.5) * 0.1;
        const l: Pt[] = i === 1 ? [[0, 0], [b, 0], [b, c + a], [b - w, c + a + sk], [b - w, c], [0, c]] : [[0, 0], [b + a, 0], [b + a, w + sk], [b, w], [b, w + c], [0, w + c]];
        walls.push([l.map(([x, z]): Pt => [ox + x * Math.cos(t) - z * Math.sin(t), oz + x * Math.sin(t) + z * Math.cos(t)]), true]);
      }
      const d = doc(...walls), b = bare(d), l = loose(d);
      if (b > 0.015 || l > 0.05) bad.push(`${k}: bare ${b.toFixed(3)} loose ${l.toFixed(2)}`);
    }
    expect(bad).toEqual([]);
  });
  it('an open slit between two walls gets no roof', () => {
    for (const w of [0.55, 0.58, 0.62, 0.68]) expect(build(doc([[[0, 0], [6, 0.3]], false], [[[0, w], [6, w + 0.3]], false])).roofs().length).toBe(0);
  });
  it('no loose sheets hang between joined houses', () => {
    for (const s of [
      [[[3, -3], [1, -8], [8, -5]], [[2, -5], [1, -1], [-1, -2]]],
      [[[5.298, 1.031], [7.937, 1.032], [7.937, 6.072], [5.322, 6.097]], [[4.136, 5.652], [7.894, 8.441], [5.747, 11.324], [1.996, 8.534]]],
      [[[5.038, 0.327], [7.906, 0.339], [7.906, 2.739], [5.038, 2.752]], [[1.178, 0.217], [5.583, 4.112], [2.255, 7.826], [-2.103, 3.929]]],
    ] as Pt[][][]) expect(loose(doc(...s.map((p): [Pt[], boolean] => [p, true])))).toBeLessThan(0.05);
    const rnd = mulberry(8), bad: string[] = [];
    for (let k = 0; k < 2500; k++) {
      const a = box(0, 0, 2 + rnd() * 4, 2 + rnd() * 4), b = box(rnd() * 6 - 1, rnd() * 6 - 1, 2 + rnd() * 4, 2 + rnd() * 4, rnd() * 6.283), l = loose(doc([a, true], [b, true]));
      if (l > 0.05) bad.push(`${k}: ${l.toFixed(2)}`);
    }
    expect(bad).toEqual([]);
  });
  it('scenes with narrow arms are the same built step by step or all at once', () => {
    const rnd = mulberry(77), w = new World(), key = (q: World) => [q.roofs().map((r) => [...r.outline].join() + '|' + [...r.tiles].join() + '|' + [...r.surface.v].join()).sort(), q.plants()];
    for (let k = 0; k < 20; k++) {
      let d = emptyDoc(k);
      for (let i = 0; i < 6; i++) {
        const t = rnd() * 6.283, ox = rnd() * 8 - 4, oz = rnd() * 8 - 4, a = 3 + rnd() * 5, n = 0.54 + rnd() * 0.16, c = 1.5 + rnd() * 2;
        const l = ([[0, 0], [c + a, 0], [c + a, n], [c, n], [c, n + c], [0, n + c]] as Pt[]).map(([x, z]): Pt => [ox + x * Math.cos(t) - z * Math.sin(t), oz + x * Math.sin(t) + z * Math.cos(t)]);
        if (i === 3) d = dragWall(d, d.walls[0].id, rnd() * 6, rnd() - 0.5, rnd() - 0.5);
        else if (i === 5) d = { ...d, walls: d.walls.slice(1), openings: [] };
        else d = addWall(d, l, true);
        w.setDoc(d);
        expect(key(w), `${k} ${i}`).toEqual(key(build(d)));
      }
    }
  });
  it('no large part of a joined roof is left without tiles', () => {
    const rnd = mulberry(99), bad: string[] = [], check = (n: string, d: Doc) => { for (const f of build(d).roofs()) { const p = barePatch(f); if (p > 0.6) bad.push(`${n}: ${p.toFixed(2)}`); } };
    // A side a few millimetres long used to stop every tile of a row.
    check('pair', doc([box(0, 0, 3.586, 3.859), true], [[[1.665, 0.633], [3.921, 3.844], [-0.031, 6.62], [-2.287, 3.409]], true]));
    for (let k = 0; k < 800; k++) check(`${k}`, doc([box(0, 0, 2 + rnd() * 5, 2 + rnd() * 4), true], [box(rnd() * 5, rnd() * 4, 2 + rnd() * 4, 2 + rnd() * 4, rnd() * 6.283), true]));
    expect(bad).toEqual([]);
  });
});
