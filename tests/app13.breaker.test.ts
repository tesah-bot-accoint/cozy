// Problems found by the separate agent in its fifteenth review.
import { describe, expect, it } from 'vitest';
import { area, boolean, ctUnion, toPath } from '../src/core/clip.ts';
import { HALF } from '../src/core/constants.ts';
import { addWall, emptyDoc, type Doc, type Pt } from '../src/core/doc.ts';
import { inRing } from '../src/core/geom.ts';
import { dragWall } from '../src/core/move.ts';
import { World } from '../src/core/world.ts';
import { distToWalls, mulberry } from './helpers.ts';

const build = (d: Doc) => { const w = new World(); w.setDoc(d); return w; };
const box = (x0: number, z0: number, x1: number, z1: number): Pt[] => [[x0, z0], [x1, z0], [x1, z1], [x0, z1]];
/** Spots of this ground, or of the walls around it, without a roof. The loop is given by its centre line. */
function bare(d: Doc, loop: Pt[], step = 0.08): string[] {
  const roofs = build(d).roofs().map((r) => r.outline), flat = loop.flat(), out: string[] = [], xs = loop.map((p) => p[0]), zs = loop.map((p) => p[1]);
  const only: Doc = { ...emptyDoc(1), walls: [{ id: 1, pts: loop, closed: true }] };
  for (let x = Math.min(...xs) - HALF; x <= Math.max(...xs) + HALF; x += step) for (let z = Math.min(...zs) - HALF; z <= Math.max(...zs) + HALF; z += step) {
    if (!inRing(flat, x, z) && distToWalls(only, x, z) > HALF - 0.01) continue;
    if (!roofs.some((r) => inRing(r, x, z))) out.push(`${x.toFixed(2)},${z.toFixed(2)}`);
  }
  return out;
}

describe('whole app, fifteenth review', () => {
  it('a wall close beside an outer wall does not leave that one bare', () => {
    const house = box(0, 0, 5, 4), one = addWall(emptyDoc(7), house, true);
    for (let x = 0.3; x < 0.8; x += 0.02) expect(bare(addWall(one, [[x, 0], [x, 4]], false), house).length, `inner wall at ${x.toFixed(2)}`).toBe(0);
    expect(bare(addWall(addWall(one, [[0.5, 0], [0.5, 4]], false), [[1, 0], [1, 4]], false), house)).toEqual([]);
    expect(bare(addWall(one, [[0.5, -1.5], [0.5, 5.5]], false), house)).toEqual([]);
    expect(bare(addWall(one, box(-0.5, 1, 0.5, 2.5), true), house)).toEqual([]);
    expect(bare(dragWall(addWall(one, [[2, 0], [2, 4]], false), 2, 2, -1.5, 0), house)).toEqual([]);
    let strokes = emptyDoc(7);
    for (let i = 0; i < 4; i++) strokes = addWall(strokes, [house[i], house[(i + 1) % 4]], false);
    expect(bare(addWall(strokes, [[0.5, 0], [0.5, 4]], false), house)).toEqual([]);
  });
  it('the narrow arm of an L is covered however narrow it is', () => {
    for (let a = 0.3; a < 0.8; a += 0.05) {
      const l: Pt[] = [[0, 0], [5, 0], [5, a], [3, a], [3, 3], [0, 3]];
      expect(bare(addWall(emptyDoc(7), l, true), l).length, `arm ${a.toFixed(2)}`).toBe(0);
    }
  });
  it('a loop with a hair of floor inside has a roof', () => {
    for (const a of [0.505, 0.51, 0.52, 0.525, 0.55]) expect(bare(addWall(emptyDoc(7), box(0, 0, 4, a), true), box(0, 0, 4, a)).length, `${a}`).toBe(0);
  });
  it('no pinholes where the parts of a big roof meet', () => {
    for (let s = 2.9; s < 3.6; s += 0.05) for (const seed of [0, 1, 2]) {
      const rnd = mulberry(seed);
      let d = emptyDoc(1);
      for (let i = 0; i < 16; i++) {
        const x = ((i % 4) - 1.5) * s + (seed ? (rnd() - 0.5) * 0.3 : 0), z = ((i >> 2) - 1.5) * s + (seed ? (rnd() - 0.5) * 0.3 : 0);
        d = addWall(d, Array.from({ length: 24 }, (_, k): Pt => [x + 1.5 * Math.cos(k * 0.2618), z + 1.5 * Math.sin(k * 0.2618)]), true);
      }
      const all = boolean(ctUnion, build(d).roofs().map((r) => toPath(r.outline)), []);
      expect(all.map((p) => -area(p)).filter((a) => a > 0.00001 && a < 0.01), `${s.toFixed(2)} ${seed}`).toEqual([]);
    }
  });
  it('walls side by side in the open stay without a roof', () => {
    let d = addWall(addWall(emptyDoc(7), [[0, 0], [0, 4]], false), [[0.5, 0], [0.5, 4]], false);
    expect(build(d).roofs().length).toBe(0);
    // Not even if they cross into a small triangle without any floor.
    d = addWall(addWall(addWall(emptyDoc(7), [[-3, 0], [3, 0]], false), [[-3, -0.6], [3, 0.6]], false), [[1, -2], [1, 2]], false);
    expect(build(d).roofs().length).toBe(0);
    // A garden wall beside a house is not part of it.
    const house = addWall(emptyDoc(7), box(0, 0, 5, 4), true);
    expect(Math.min(...build(addWall(house, [[-0.5, 0], [-0.5, 4]], false)).roofs().flatMap((r) => r.outline.filter((_, i) => i % 2 === 0)))).toBeGreaterThan(-0.7);
  });
  it('houses with doubled walls are the same built step by step', () => {
    const rnd = mulberry(15), roofs = (w: World) => JSON.stringify(w.roofs().map((r) => r.key).sort());
    for (let k = 0; k < 150; k++) {
      const w = new World();
      let d = addWall(emptyDoc(1), box(0, 0, 3 + rnd() * 3, 3 + rnd() * 2), true);
      w.setDoc(d);
      for (let i = 0; i < 4; i++) {
        const x = rnd() * 4, z = rnd() * 0.8 - 0.1;
        d = rnd() < 0.5 ? addWall(d, [[z, 0], [z + rnd() * 0.2, 3]], false) : rnd() < 0.5 ? addWall(d, [[x, 0.55], [x + 1.5, 0.4 + rnd() * 0.3]], false) : dragWall(d, d.walls[Math.floor(rnd() * d.walls.length)].id, rnd() * 4, rnd() - 0.5, rnd() - 0.5);
        w.setDoc(d);
        expect(roofs(w), `${k}.${i}`).toBe(roofs(build(d)));
      }
    }
  });
});
