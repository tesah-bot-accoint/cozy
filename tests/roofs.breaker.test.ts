// Problems found by the separate reviewer (second review), kept as tests.
import { describe, expect, it } from 'vitest';
import { addWall, emptyDoc, type Doc } from '../src/core/doc.ts';
import { dragWall } from '../src/core/move.ts';
import { strokeToPath } from '../src/core/stroke.ts';
import { World } from '../src/core/world.ts';
import { WALL_HEIGHT } from '../src/core/constants.ts';
import { warmUp } from '../src/core/warmup.ts';
import type { Roof } from '../src/core/roof.ts';
import { arc, distSeg, inRing, line, mulberry, poly, type P } from './helpers.ts';

const add = (d: Doc, s: P[]) => { const p = strokeToPath(s, d); return p ? addWall(d, p.pts, p.closed) : d; };
const docOf = (...s: P[][]) => s.reduce(add, emptyDoc(7));
const build = (d: Doc) => { const w = new World(); w.setDoc(d); return w; };

/** Is there roof above each of these spots? Returns the bare ones. */
function bare(roofs: readonly Roof[], spots: P[]): P[] {
  const tris: number[][] = [];
  for (const { surface: { v, i } } of roofs) for (let k = 0; k < i.length; k += 3) {
    const [a, b, c] = [i[k] * 3, i[k + 1] * 3, i[k + 2] * 3];
    if (Math.min(v[a + 1], v[b + 1], v[c + 1]) >= WALL_HEIGHT - 1e-6) tris.push([v[a], v[a + 2], v[b], v[b + 2], v[c], v[c + 2]]);
  }
  return spots.filter(([x, z]) => !tris.some(([ax, az, bx, bz, cx, cz]) => {
    if (x < Math.min(ax, bx, cx) - 1e-6 || x > Math.max(ax, bx, cx) + 1e-6 || z < Math.min(az, bz, cz) - 1e-6 || z > Math.max(az, bz, cz) + 1e-6) return false;
    const p = (bx - ax) * (z - az) - (bz - az) * (x - ax), q = (cx - bx) * (z - bz) - (cz - bz) * (x - bx), r = (ax - cx) * (z - cz) - (az - cz) * (x - cx);
    return (p >= -1e-6 && q >= -1e-6 && r >= -1e-6) || (p <= 1e-6 && q <= 1e-6 && r <= 1e-6);
  }));
}
/** Spots on enclosed ground, found by flooding a 6 cm grid from outside. Pockets under 0.3 m2 are left out. */
function enclosed(d: Doc, R = 11, step = 0.06): P[] {
  const n = Math.ceil((2 * R) / step), g = new Uint8Array(n * n), at = (i: number) => -R + (i + 0.5) * step;
  for (const w of d.walls) for (let k = 0; k < (w.closed ? w.pts.length : w.pts.length - 1); k++) {
    const a = w.pts[k], b = w.pts[(k + 1) % w.pts.length], cell = (v: number) => Math.max(0, Math.min(n - 1, Math.floor((v + R) / step)));
    for (let i = cell(Math.min(a[0], b[0]) - 0.35); i <= cell(Math.max(a[0], b[0]) + 0.35); i++) for (let j = cell(Math.min(a[1], b[1]) - 0.35); j <= cell(Math.max(a[1], b[1]) + 0.35); j++)
      if (distSeg(at(i), at(j), a[0], a[1], b[0], b[1]) < 0.33) g[i * n + j] = 1;
  }
  const flood = (s: number) => { const cells: number[] = [], stack = [s]; g[s] = 1; while (stack.length) { const q = stack.pop()!, j = q % n; cells.push(q); for (const o of [q - n, q + n, j ? q - 1 : -1, j < n - 1 ? q + 1 : -1]) if (o >= 0 && o < n * n && !g[o]) { g[o] = 1; stack.push(o); } } return cells; };
  flood(0);
  const out: P[] = [];
  for (let s = 0; s < n * n; s++) if (!g[s]) { const c = flood(s); if (c.length * step * step > 0.3) for (let k = 0; k < c.length; k += 9) out.push([at(Math.floor(c[k] / n)), at(c[k] % n)]); }
  return out;
}
/** Inside of a loop and the top of its own wall. */
function under(loop: P[], step = 0.11): P[] {
  const f = loop.flat(), out: P[] = [], xs = loop.map((p) => p[0]), zs = loop.map((p) => p[1]);
  for (let x = Math.min(...xs) - 0.25; x <= Math.max(...xs) + 0.25; x += step) for (let z = Math.min(...zs) - 0.25; z <= Math.max(...zs) + 0.25; z += step)
    if (inRing(f, x, z) || loop.some((a, i) => { const b = loop[(i + 1) % loop.length]; return distSeg(x, z, a[0], a[1], b[0], b[1]) < 0.24; })) out.push([x, z]);
  return out;
}
const close = (c: P[]) => poly(...c, c[0]);
const turn = (c: P[], a: number) => c.map(([x, z]) => [x * Math.cos(a) - z * Math.sin(a), x * Math.sin(a) + z * Math.cos(a)] as P);
const drag = (d: Doc, x: number, z: number, dx: number, dz: number) => { const n = build(d).nearestWall(x, z, 0.6)!, e = dragWall(d, n.wall.id, n.s, dx, dz); expect(e).not.toBe(d); return e; };
const rect: P[] = [[0, 0], [5, 0], [5, 4], [0, 4]];

describe('roofs, second review', () => {
  it('a loop drawn over another leaves no room bare', () => {
    for (const [x, z, r] of [[1.25, 1.5, 3.5], [4.5, 1.75, 3]]) { const d = docOf(close(rect), arc(x, z, r, 0, 2 * Math.PI)), s = enclosed(d); expect(s.length).toBeGreaterThan(300); expect(bare(build(d).roofs(), s)).toEqual([]); }
  });
  it('random overlapping loops leave no room bare', () => {
    const rnd = mulberry(49);
    for (let k = 0; k < 60; k++) {
      const loop = (): P[] => { const x = rnd() * 6 - 3, z = rnd() * 6 - 3, n = 3 + Math.floor(rnd() * 4), r = 1.5 + rnd() * 3; return k % 2 ? close(Array.from({ length: n }, (_, i) => [x + r * (0.6 + 0.4 * rnd()) * Math.cos((i / n) * 6.283), z + r * Math.sin((i / n) * 6.283)] as P)) : arc(x, z, r, 0, 2 * Math.PI); };
      const d = docOf(loop(), loop(), loop());
      expect(bare(build(d).roofs(), enclosed(d)), `scene ${k}`).toEqual([]);
    }
  });
  it('sharp corners are covered to the tip', () => {
    const wedge = (deg: number, l: number): P[] => [[0, 0], [l * Math.cos((deg * Math.PI) / 360), l * Math.sin((deg * Math.PI) / 360)], [l * Math.cos((deg * Math.PI) / 360), -l * Math.sin((deg * Math.PI) / 360)]];
    const shapes: P[][] = [[[-6, -0.6], [6, 0], [-6, 0.6]], [[-10, -1.5], [10, 0], [-10, 1.5]]];
    for (const deg of [8, 12, 18, 30]) for (let a = 0; a < 5; a++) shapes.push(turn(wedge(deg, deg === 8 ? 9 : 6), a * 0.53));
    for (const s of shapes) expect(bare(build(docOf(close(s))).roofs(), under(s)), JSON.stringify(s)).toEqual([]);
  });
  it('a wall slanting across a house leaves the house covered', () => {
    expect(bare(build(docOf(close(rect), line(-1, 0, 1.75, 5))).roofs(), under(rect))).toEqual([]);
  });
  it('moving a wall that crosses its neighbours keeps the house closed', () => {
    const d = docOf(line(-4, -3, 4, -3), line(-3, -4, -3, 4), line(3, -4, 3, 4), line(4, 3, -4, 3));
    for (const [dx, dz] of [[2, 0], [0, 2], [1.5, 1.5], [-2, 0], [4, 0]]) {
      const e = drag(d, 3, 0, dx, dz), s = enclosed(e);
      expect(build(e).roofs(), `${dx},${dz}`).toHaveLength(1); expect(s.length).toBeGreaterThan(500); expect(bare(build(e).roofs(), s)).toEqual([]);
    }
  });
  it('a loop with a tail stays closed when the side its end rests on moves', () => {
    const d = docOf(poly([-7, -3], [3, -3], [3, 3], [-3, 3], [-3, -2.8]));
    expect(build(d).roofs()).toHaveLength(1);
    for (const dz of [-2, -0.7, 1.2]) expect(build(drag(d, 0, -3, 0, dz)).roofs(), `${dz}`).toHaveLength(1);
  });
  it('rooms leaning on a wall that follows along stay closed', () => {
    const d = docOf(line(-3, -3, 3, -3), line(3, -3, 3, 3), line(3, 3, -3, 3), line(-3, 3, -3, -3), poly([-1.5, 3], [-1.5, 6], [1.5, 6], [1.5, 3]));
    expect(build(d).rooms.list).toHaveLength(2);
    for (const [dx, dz] of [[0, -1], [0, 2], [1, 1], [-1, -1.5]]) expect(build(drag(d, 3, 0, dx, dz)).rooms.list, `${dx},${dz}`).toHaveLength(2);
  });
  it('edits in tightly packed villages of 200 walls take under 16 ms', () => {
    for (const _ of warmUp());
    let dense = emptyDoc(4), terrace = emptyDoc(4);
    for (let i = 0; i < 10; i++) for (let j = 0; j < 5; j++) { const x = -25 + i * 5, z = -11.25 + j * 4.5; for (const s of [line(x, z, x + 4, z), line(x + 4, z, x + 4, z + 3.5), line(x + 4, z + 3.5, x, z + 3.5), line(x, z + 3.5, x, z)]) dense = add(dense, s); }
    for (let i = 0; i <= 10; i++) for (let j = 0; j < 10; j++) for (const s of [line(-15 + i * 3, -15 + j * 3, -15 + i * 3, -12 + j * 3), line(-15 + j * 3, -15 + i * 3, -12 + j * 3, -15 + i * 3)]) if (terrace.walls.length < 200) terrace = add(terrace, s);
    for (const [name, d] of [['dense', dense], ['terrace', terrace]] as const) {
      expect(d.walls).toHaveLength(200);
      const w = new World(), times: [string, number][] = [];
      const time = (what: string, e: Doc) => { let best = Infinity; for (let i = 0; i < 4; i++) { w.setDoc(d); const t = performance.now(); w.setDoc(e); best = Math.min(best, performance.now() - t); } times.push([what, best]); };
      time('circle', add(d, arc(0, 0, 2.5, 0, 6.283))); time('line', add(d, line(-3, -1, 3, 1)));
      for (const i of [50, 99, 150]) { const e = dragWall(d, d.walls[i].id, 1.5, 0.5, 0.5); expect(e).not.toBe(d); time(`drag ${i}`, e); }
      times.sort((a, b) => b[1] - a[1]);
      console.log(name, times.map(([k, t]) => `${k} ${t.toFixed(1)}`).join(', '));
      expect(times[0][1], name).toBeLessThan(16);
    }
  });
});
