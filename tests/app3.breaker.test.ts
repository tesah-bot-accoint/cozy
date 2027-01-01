// Problems found by the separate reviewer in the whole app (fifth review), kept as tests.
import { describe, expect, it } from 'vitest';
import { addOpening, addWall, emptyDoc, type Doc, type Pt } from '../src/core/doc.ts';
import { dragWall } from '../src/core/move.ts';
import { strokeToPath } from '../src/core/stroke.ts';
import { warmUp } from '../src/core/warmup.ts';
import { World } from '../src/core/world.ts';
import { TILE_FLOATS, type Roof } from '../src/core/roof.ts';
import { arc, line, mulberry, type P } from './helpers.ts';
import { village } from './village.ts';

const add = (d: Doc, s: P[]) => { const p = strokeToPath(s, d); return p ? addWall(d, p.pts, p.closed) : d; };
const docOf = (...s: P[][]) => s.reduce(add, emptyDoc(7));
const build = (d: Doc) => { const w = new World(); w.setDoc(d); return w; };

/** How far the worst tile sticks up above the roof itself. */
function worstTile({ surface: { v, i }, tiles }: Roof): number {
  const tris: number[][] = [];
  for (let k = 0; k < i.length; k += 3) { const t = [0, 1, 2].flatMap((q) => [v[i[k + q] * 3], v[i[k + q] * 3 + 1], v[i[k + q] * 3 + 2]]); tris.push(t); }
  const height = (x: number, z: number) => {
    let best = -Infinity;
    for (const [ax, ay, az, bx, by, bz, cx, cy, cz] of tris) {
      if (x < Math.min(ax, bx, cx) - 1e-6 || x > Math.max(ax, bx, cx) + 1e-6 || z < Math.min(az, bz, cz) - 1e-6 || z > Math.max(az, bz, cz) + 1e-6) continue;
      const d = (bz - cz) * (ax - cx) + (cx - bx) * (az - cz); if (Math.abs(d) < 1e-12) continue;
      const s = ((bz - cz) * (x - cx) + (cx - bx) * (z - cz)) / d, t = ((cz - az) * (x - cx) + (ax - cx) * (z - cz)) / d;
      if (s >= -1e-6 && t >= -1e-6 && s + t <= 1 + 1e-6) best = Math.max(best, s * ay + t * by + (1 - s - t) * cy);
    }
    return best;
  };
  let worst = 0;
  for (let k = 0; k < tiles.length; k += TILE_FLOATS) {
    const [x, y, z, , , vx, vy, vz] = tiles.subarray(k, k + TILE_FLOATS), h = height(x + vx / 2, z + vz / 2);
    if (h > -Infinity) worst = Math.max(worst, y + vy / 2 - h);
  }
  return worst;
}

describe('whole app, fifth review', () => {
  it('a side that stops a little short of a wall still belongs to the house when that wall moves', () => {
    for (const z of [3, 3.05, 3.1, 3.2, 3.3, 3.4, 3.45]) for (const m of [0.3, 1, 2, -0.8]) {
      const d = docOf(line(-3, 3, -3, -3), line(-3, -3, 3, -3), line(3, -3, 3, 3), line(-4, z, 4, z));
      expect(build(d).roofs(), `${z}`).toHaveLength(1);
      expect(build(dragWall(d, 4, 4, 0, m)).roofs(), `${z} moved ${m}`).toHaveLength(1);
    }
  });
  it('houses drawn with an unsteady hand keep their roof, whichever side is pulled', () => {
    const rnd = mulberry(12), e = () => rnd() - 0.5, bad: string[] = [];
    let n = 0;
    for (let k = 0; k < 120; k++) {
      const d = docOf(line(-3.2 + e(), -3 + e(), 3.2 + e(), -3 + e()), line(3 + e(), -3.2 + e(), 3 + e(), 3.2 + e()), line(3.2 + e(), 3 + e(), -3.2 + e(), 3 + e()), line(-3 + e(), 3.2 + e(), -3 + e(), -3.2 + e()));
      const w = build(d);
      if (w.roofs().length !== 1) continue;
      for (const [x, z] of [[0, -1], [1, 0], [0, 1], [-1, 0]]) { const q = w.nearestWall(3 * x, 3 * z, 1.2); if (!q) continue; n++; if (build(dragWall(d, q.wall.id, q.s, x, z)).roofs().length !== 1) bad.push(`${k} ${x},${z}`); }
    }
    expect(n).toBeGreaterThan(250); expect(bad).toEqual([]);
  });
  it('no roof tile sticks up out of the roof', () => {
    const loops: Pt[][] = [[[0, 0], [8.89, 0], [8.89, 3.02], [5.37, 3.02], [5.37, 5.97], [0, 5.97]], [[1, -4], [7, -4], [7, 0], [4, 0], [4, 4], [1, 4]], [[-4.4, -3], [4.4, -3], [4.4, 0], [1, 0], [1, 3], [-4.4, 3]], [[-3, -3], [3, -3], [3, 3], [-3, 3]]];
    const rnd = mulberry(8), r = (a: number, b: number) => Math.round((a + (b - a) * rnd()) * 100) / 100;
    for (let k = 0; k < 40; k++) { const x = r(4, 9), z = r(4, 9), a = r(1.5, x - 1.5), b = r(1.5, z - 1.5); loops.push(k % 2 ? [[0, 0], [x, 0], [x, b], [a, b], [a, z], [0, z]] : [[0, 0], [x + 3, 0], [x + 3, z], [x + 1, z], [x + 1, b], [a, b], [a, z], [0, z]]); }
    for (const l of loops) for (const q of build(addWall(emptyDoc(1), l, true)).roofs()) { expect(q.tiles.length).toBeGreaterThan(300); expect(worstTile(q), JSON.stringify(l)).toBeLessThan(0.1); }
  });
  it('a second door never takes the first one away', () => {
    const loop = addWall(emptyDoc(1), [[-3, -3], [3, -3], [3, 3], [-3, 3]], true), open = addWall(emptyDoc(1), [[-9, 0], [9, 0]], false);
    for (const base of [loop, open]) for (let a = 3; a < 9; a += 0.5) for (let b = a - 1.3; b < a + 1.35; b += 0.05) {
      const d = addOpening(base, 1, a, 'door'), e = addOpening(d, 1, b, 'door');
      if (e !== d) { expect(e.openings, `${a} ${b}`).toHaveLength(2); expect(build(e).openings(), `${a} ${b}`).toHaveLength(2); }
    }
  });
  it('a bricked-up door never comes back at the cost of an open one when a wall moves', () => {
    const rnd = mulberry(15);
    for (let k = 0; k < 150; k++) {
      let d = docOf(line(-4, -3, 4, -3), line(4, -3, 4, 3), line(4, 3, -4, 3), line(-4, 3, -4, -3), line(0, -4, 0, 4));
      for (let i = 0; i < 8; i++) d = addOpening(d, 1 + Math.floor(rnd() * 4), rnd() * 8, rnd() < 0.5 ? 'door' : 'window');
      for (let i = 0; i < 4; i++) {
        const e = dragWall(d, 1 + Math.floor(rnd() * 4), rnd() * 8, rnd() * 2 - 1, rnd() * 2 - 1), was = new Set(build(d).openings().map((o) => o.id)), now = build(e).openings();
        if (now.some((o) => !was.has(o.id))) for (const id of was) expect(now.some((o) => o.id === id) || !now.some((o) => !was.has(o.id) && o.wall === e.openings.find((q) => q.id === id)!.wall), `${k}`).toBe(true);
        d = e;
      }
    }
  });
  it('circles drawn anywhere in a village of 200 walls take under 16 ms', () => {
    for (const _ of warmUp());
    const plain = village();
    let some = plain;
    for (const w of plain.walls) if (w.id % 3 === 0) some = addOpening(some, w.id, 1.5, w.id % 2 ? 'door' : 'window');
    const slow: string[] = [];
    for (const [name, d] of [['plain', plain], ['openings', some]] as const) {
      const w = new World(); w.setDoc(d);
      for (const [x, z, r] of [[5.4, -3, 3], [0.427, -2.958, 2.717], [5.4976, -3.4, 2.5135], [0, 0, 3], [-6, 5, 2.8]]) {
        const e = add(d, arc(x, z, r, 0, 6.283));
        let best = Infinity;
        for (let i = 0; i < 15; i++) { w.setDoc(d); const t = performance.now(); w.setDoc(e); best = Math.min(best, performance.now() - t); }
        slow.push(`${best.toFixed(1)} ${name} ${x},${z}`);
      }
    }
    slow.sort((a, b) => parseFloat(b) - parseFloat(a));
    console.log('circles (ms):', slow.slice(0, 5).join(', '));
    expect(parseFloat(slow[0])).toBeLessThan(16);
  });
});
