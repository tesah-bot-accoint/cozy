import { describe, expect, it } from 'vitest';
import { addOpening, addWall, emptyDoc, removeOpening, removeWall, type Doc } from '../src/core/doc.ts';
import { dragWall } from '../src/core/move.ts';
import { strokeToPath } from '../src/core/stroke.ts';
import { World } from '../src/core/world.ts';
import { HALF } from '../src/core/constants.ts';
import type { Plant } from '../src/core/plants.ts';
import { arc, distToWalls, inRing, line, mulberry, poly, scribble, type P } from './helpers.ts';

function docOf(seed: number, ...strokes: P[][]): Doc {
  let d = emptyDoc(seed);
  for (const s of strokes) { const p = strokeToPath(s, d); if (p) d = addWall(d, p.pts, p.closed); }
  return d;
}
const build = (d: Doc) => { const w = new World(); w.setDoc(d); return w; };
const cut = (d: Doc, x: number, z: number, kind: 'door' | 'window') => { const n = build(d).nearestWall(x, z, 1)!, e = addOpening(d, n.wall.id, n.s, kind); expect(e).not.toBe(d); return e; };
const print = (w: World) => w.plants().map((p) => `${p.kind} ${p.x} ${p.y} ${p.z} ${p.r}`).join('\n');
const flat = (p: P[]) => p.flat();
const count = (l: Plant[], k: Plant['kind']) => l.filter((p) => p.kind === k).length;

const square = poly([-4, -3], [3, -3], [3, 3], [-4, 3], [-4, -3]), ell = poly([-6, -5], [6, -5], [6, 0], [0, 0], [0, 5], [-6, 5], [-6, -5]), round = arc(0, 0, 3.5, 0, 2 * Math.PI);

describe('plants', () => {
  it('grass and flowers grow on an empty board, ivy on walls, without being asked', () => {
    const bare = build(emptyDoc(7)).plants(), walled = build(docOf(7, line(-14, 0, 14, 0), line(-14, 9, 14, 9))).plants();
    expect(count(bare, 'grass')).toBeGreaterThan(4000); expect(count(bare, 'flower')).toBeGreaterThan(200); expect(count(bare, 'ivy')).toBe(0);
    expect(count(walled, 'ivy')).toBeGreaterThan(100);
  });
  for (const [name, ring] of [['square', square], ['L-shaped', ell], ['round', round]] as const) it(`none grow inside a ${name} house, some do right outside`, () => {
    for (const seed of [1, 7, 42]) {
      const plants = build(docOf(seed, ring)).plants(), inside = plants.filter((p) => inRing(flat(ring), p.x, p.z));
      expect(inside).toEqual([]);
      expect(plants.filter((p) => p.kind !== 'ivy' && distToWalls(docOf(seed, ring), p.x, p.z) < 0.8).length).toBeGreaterThan(5);
    }
  });
  it('none grow in a house made of several strokes, in one with a dividing wall, or in a tiny shaft', () => {
    const houses: [Doc, P[]][] = [
      [docOf(3, line(-4, -3, 4, -3), line(4, -3, 4, 3), line(4, 3, -4, 3), line(-4, 3, -4, -3)), poly([-4, -3], [4, -3], [4, 3], [-4, 3])],
      [docOf(3, square, line(0, -3, 0, 3)), square],
      [docOf(3, line(-3, 0, 3, 0), line(-3, 0.95, 3, 0.95), line(0, -2, 0, 3), line(0.95, -2, 0.95, 3)), poly([0, 0], [0.95, 0], [0.95, 0.95], [0, 0.95])],
    ];
    for (const [d, ring] of houses) expect(build(d).plants().filter((p) => inRing(flat(ring), p.x, p.z))).toEqual([]);
  });
  it('none grow into a wall, ivy lies flat on one', () => {
    const rnd = mulberry(5), d = docOf(9, ...Array.from({ length: 9 }, () => scribble(rnd, 18, 60)));
    for (const p of build(d).plants()) {
      const e = distToWalls(d, p.x, p.z);
      if (p.kind === 'ivy') { expect(e).toBeGreaterThan(HALF); expect(e).toBeLessThan(HALF + 0.1); expect(p.y).toBeLessThan(2.4); } else if (e < 1) expect(e).toBeGreaterThan(HALF + p.r - 1e-6);
    }
  });
  it('none grow across a door or a window, on either side', () => {
    let hits = 0;
    for (let seed = 1; seed <= 12; seed++) {
      const bare = docOf(seed, line(-9, 0, 9, 0), square.map(([x, z]) => [x, z + 9] as P));
      const d = cut(cut(cut(cut(bare, -3, 0, 'door'), 1, 0, 'window'), 5, 0, 'door'), 0, 12, 'door');
      const across = (list: Plant[], w: World) => list.filter((p) => w.openings().some((o) => {
        const u = Math.abs((p.x - o.x) * o.tx + (p.z - o.z) * o.tz), v = Math.abs((p.z - o.z) * o.tx - (p.x - o.x) * o.tz);
        return p.kind === 'ivy' ? u < o.width / 2 + p.r && v < 0.6 && p.y + p.r > o.y0 && p.y - p.r < o.y1 : o.kind === 'door' && u < o.width / 2 + p.r && v < 1.1;
      }));
      const w = build(d);
      expect(across(w.plants(), w)).toEqual([]);
      hits += across(build(bare).plants(), w).length;
    }
    expect(hits).toBeGreaterThan(50); // they would have grown there otherwise
  });
  it('the same seed gives the same plants, another seed gives others', () => {
    const a = print(build(docOf(5, square))), b = print(build(docOf(5, square))), c = print(build(docOf(6, square)));
    expect(a === b).toBe(true); expect(a === c).toBe(false);
  });
  it('closing and opening a loop clears and regrows the floor', () => {
    const d = docOf(7, square), w = new World();
    w.setDoc(emptyDoc(7)); const wild = print(w);
    w.setDoc(d); expect(w.plants().filter((p) => inRing(flat(square), p.x, p.z))).toEqual([]);
    w.setDoc(removeWall(d, 1)); expect(print(w) === wild).toBe(true);
  });
  it('step by step equals all at once', () => {
    const rnd = mulberry(21), w = new World();
    let d = docOf(4, poly([-14, -12], [14, -12], [14, 12]), line(-6, 0, 6, 0), arc(0, 0, 4, 0, 6.28));
    for (let k = 0; k < 70; k++) {
      const q = d.walls[Math.floor(rnd() * d.walls.length)], r = rnd();
      if (r < 0.25) d = addOpening(d, q.id, rnd() * 10, rnd() < 0.5 ? 'door' : 'window');
      else if (r < 0.35 && d.openings.length) d = removeOpening(d, d.openings[Math.floor(rnd() * d.openings.length)].id);
      else if (r < 0.5 && d.walls.length > 4) d = removeWall(d, q.id);
      else if (r < 0.7) d = dragWall(d, q.id, rnd() * 10, rnd() * 2 - 1, rnd() * 2 - 1);
      else { const p = strokeToPath(k % 9 ? scribble(rnd, 22, 70) : poly([-14, 12], [-14, -12]), d); if (p) d = addWall(d, p.pts, p.closed); }
      w.setDoc(d);
      if (k % 5 === 4) expect(print(w) === print(build(d)), `after step ${k}`).toBe(true);
    }
  });
});
