import { describe, expect, it } from 'vitest';
import { addWall, emptyDoc, removeWall, type Doc } from '../src/core/doc.ts';
import { dragWall } from '../src/core/move.ts';
import { strokeToPath } from '../src/core/stroke.ts';
import { World } from '../src/core/world.ts';
import { WALL_HEIGHT } from '../src/core/constants.ts';
import type { Roof } from '../src/core/roof.ts';
import { arc, distToWalls, inRing, line, mulberry, poly, scribble, type P } from './helpers.ts';

function docOf(...strokes: P[][]): Doc {
  let d = emptyDoc(7);
  for (const s of strokes) { const p = strokeToPath(s, d); if (p) d = addWall(d, p.pts, p.closed); }
  return d;
}
const build = (d: Doc) => { const w = new World(); w.setDoc(d); return w; };

/** Height of the roof's own triangles above a point, or -1 where the sky shows. */
export function roofAbove(roofs: readonly Roof[], x: number, z: number): number {
  let best = -1;
  for (const { surface: { v, i } } of roofs) for (let k = 0; k < i.length; k += 3) {
    const [a, b, c] = [i[k] * 3, i[k + 1] * 3, i[k + 2] * 3];
    const d = (v[b + 2] - v[c + 2]) * (v[a] - v[c]) + (v[c] - v[b]) * (v[a + 2] - v[c + 2]);
    if (Math.abs(d) < 1e-12) continue;
    const s = ((v[b + 2] - v[c + 2]) * (x - v[c]) + (v[c] - v[b]) * (z - v[c + 2])) / d;
    const t = ((v[c + 2] - v[a + 2]) * (x - v[c]) + (v[a] - v[c]) * (z - v[c + 2])) / d;
    if (s >= -1e-6 && t >= -1e-6 && s + t <= 1 + 1e-6) best = Math.max(best, s * v[a + 1] + t * v[b + 1] + (1 - s - t) * v[c + 1]);
  }
  return best;
}

/** Everything inside the loop, and the loop's own wall, lies under the roof. */
function checkCover(doc: Doc, loop: P[], step = 0.23) {
  const roofs = build(doc).roofs();
  expect(roofs.length).toBeGreaterThan(0);
  const f = loop.flat(), xs = loop.map((p) => p[0]), zs = loop.map((p) => p[1]);
  let n = 0;
  for (let x = Math.min(...xs) - 0.3; x <= Math.max(...xs) + 0.3; x += step) for (let z = Math.min(...zs) - 0.3; z <= Math.max(...zs) + 0.3; z += step) {
    if (!inRing(f, x, z) && distToWalls(doc, x, z) > 0.245) continue;
    n++;
    expect(roofAbove(roofs, x, z), `roof above ${x.toFixed(2)},${z.toFixed(2)}`).toBeGreaterThanOrEqual(WALL_HEIGHT);
  }
  expect(n).toBeGreaterThan(20);
  return roofs;
}

const square: P[] = [[-3, -3], [3, -3], [3, 3], [-3, 3]];
const ell: P[] = [[-4, -4], [4, -4], [4, 0], [0, 0], [0, 4], [-4, 4]];
const close = (c: P[]) => poly(...c, c[0]);

describe('roofs', () => {
  it('cover a square loop', () => { expect(checkCover(docOf(close(square)), square)).toHaveLength(1); });
  it('cover an L-shaped loop', () => { expect(checkCover(docOf(close(ell)), ell)).toHaveLength(1); });
  it('cover a round loop', () => { const c = arc(1, 1, 3, 0, 2 * Math.PI); expect(checkCover(docOf(c), c)).toHaveLength(1); });
  it('cover other shapes: narrow, triangle, sharp point, tiny, U, cross', () => {
    const shapes: P[][] = [
      [[-5, -0.6], [5, -0.6], [5, 0.6], [-5, 0.6]], [[-3, 2], [3, 2], [0, -3]], [[-5, -0.9], [5, 0], [-5, 0.9]], [[0, 0], [1.2, 0], [1.2, 1.2], [0, 1.2]],
      [[-4, -3], [4, -3], [4, 3], [2, 3], [2, -1], [-2, -1], [-2, 3], [-4, 3]],
      [[-1, -4], [1, -4], [1, -1], [4, -1], [4, 1], [1, 1], [1, 4], [-1, 4], [-1, 1], [-4, 1], [-4, -1], [-1, -1]],
    ];
    for (const s of shapes) checkCover(docOf(close(s)), s);
  });
  it('cover loops made of several strokes, in any order, with sloppy ends', () => {
    checkCover(docOf(line(-3, -3, 3, -3), line(3.2, -3.1, 3, 3), line(2.8, 3.2, -3, 3), line(-3, 2.7, -3.1, -2.8)), square);
    checkCover(docOf(line(-4, -3, 4, -3), line(-3, -4, -3, 4), line(3, 4, 3, -4), line(4, 3, -4, 3)), square); // noughts-and-crosses style overshoot
  });
  it('rooms sharing a wall get one roof without a gap', () => {
    const d = docOf(close(square), line(0, -3, 0, 3));
    expect(checkCover(d, square)).toHaveLength(1);
  });
  it('covers two far apart houses with two roofs', () => {
    expect(build(docOf(close(square), arc(12, 0, 2, 0, 2 * Math.PI))).roofs()).toHaveLength(2);
  });
  it('an open wall has no roof, and a garden wall outside the house stays open to the sky', () => {
    expect(build(docOf(line(-3, 0, 3, 0))).roofs()).toHaveLength(0);
    expect(build(docOf(poly([-3, 3], [-3, -3], [3, -3], [3, 3]))).roofs()).toHaveLength(0);
    const roofs = build(docOf(close(square), line(3, 0, 9, 0))).roofs();
    expect(roofAbove(roofs, 6, 0)).toBe(-1);
  });
  it('opening the loop takes the roof away', () => {
    const d = docOf(line(-3, -3, 3, -3), line(3, -3, 3, 3), line(3, 3, -3, 3), line(-3, 3, -3, -3));
    const w = build(d);
    expect(w.roofs()).toHaveLength(1);
    w.setDoc(removeWall(d, d.walls[1].id));
    expect(w.roofs()).toHaveLength(0);
  });
  it('rises to a peak and has roof tiles', () => {
    const [r] = build(docOf(close(square))).roofs();
    expect(roofAbove([r], 0, 0)).toBeGreaterThan(WALL_HEIGHT + 1);
    expect(r.tiles.length).toBeGreaterThan(100);
  });
  it('moving a wall reshapes the roof', () => {
    for (const d of [docOf(close(square)), docOf(line(-3, -3, 3, -3), line(3, -3, 3, 3), line(3, 3, -3, 3), line(-3, 3, -3, -3))]) {
      const w = build(d), n = w.nearestWall(3, 0, 1)!;
      expect(roofAbove(w.roofs(), 5, 0)).toBe(-1);
      const moved = dragWall(d, n.wall.id, n.s, 2.5, 0);
      w.setDoc(moved);
      const bigger: P[] = [[-3, -3], [5.5, -3], [5.5, 3], [-3, 3]];
      checkCover(moved, bigger);
      expect(roofAbove(w.roofs(), 5, 0)).toBeGreaterThan(WALL_HEIGHT);
      w.setDoc(d);
      expect(roofAbove(w.roofs(), 5, 0)).toBe(-1);
    }
  });
  it('dragging a round wall bends it and the roof follows', () => {
    const d = docOf(arc(0, 0, 3, 0, 2 * Math.PI)), w = build(d), n = w.nearestWall(3, 0, 1)!;
    const moved = dragWall(d, n.wall.id, n.s, 1.5, 0);
    expect(distToWalls(moved, 4.5, 0)).toBeLessThan(0.1);
    expect(distToWalls(moved, -3, 0)).toBeLessThan(0.1);
    checkCover(moved, moved.walls[0].pts.map((p) => [...p] as P));
  });
  it('step by step gives exactly the same roofs as all at once', () => {
    const rnd = mulberry(21), w = new World();
    let d = emptyDoc(3), seen = 0;
    const print = (q: World) => JSON.stringify(q.roofs().map((r) => [r.outline, [...r.surface.v], r.tiles]).sort());
    for (let k = 0; k < 45; k++) {
      if (k % 5 === 4) d = removeWall(d, d.walls[Math.floor(rnd() * d.walls.length)].id);
      else if (k % 5 === 3) { const q = d.walls[Math.floor(rnd() * d.walls.length)]; d = dragWall(d, q.id, rnd() * 3, rnd() * 2 - 1, rnd() * 2 - 1); }
      else { const p = strokeToPath(scribble(rnd, 14, 60), d); if (p) d = addWall(d, p.pts, p.closed); }
      w.setDoc(d); seen += w.roofs().length;
      if (k % 3 === 2) expect(print(w) === print(build(d))).toBe(true);
    }
    expect(seen).toBeGreaterThan(20);
  });
});
