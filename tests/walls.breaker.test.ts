// One test for each problem the separate agent found in the walls.
import { describe, expect, it } from 'vitest';
import { addWall, emptyDoc, type Doc } from '../src/core/doc.ts';
import { strokeToPath } from '../src/core/stroke.ts';
import { World } from '../src/core/world.ts';
import { COURSE_Y } from '../src/core/constants.ts';
import { arc, averageStoneSize, bbox, distStone, distToWalls, line, mulberry, scribble, type P } from './helpers.ts';

function docOf(...strokes: P[][]): Doc {
  let d = emptyDoc(7);
  for (const s of strokes) { const p = strokeToPath(s, d); if (p) d = addWall(d, p.pts, p.closed); }
  return d;
}

/** Widest empty ball, searched where it hurts: around stone corners, at the height of the joints. */
function cornerGap(doc: Doc): number {
  const w = new World(); w.setDoc(doc);
  const stones = w.stones(), items = stones.map((s) => ({ s, b: bbox(s.outer) }));
  const rnd = mulberry(5);
  let worst = 0;
  for (const s of stones) for (let i = 0; i < s.outer.length; i += 2) for (const y0 of [s.y0, s.y1]) {
    if (y0 < 0.05 || y0 > COURSE_Y[6] - 0.05) continue;
    let [x, y, z] = [s.outer[i], y0, s.outer[i + 1]];
    const near = items.filter(({ b }) => x > b.x0 - 0.08 && x < b.x1 + 0.08 && z > b.z0 - 0.08 && z < b.z1 + 0.08).map((q) => q.s).filter((q) => q.y0 < y + 0.06 && q.y1 > y - 0.06);
    const room = (a: number, b: number, c: number) => { let d = 0.1; for (const q of near) { const h = Math.max(0, q.y0 - b, b - q.y1); if (h < d) d = Math.min(d, Math.hypot(distStone(q, a, c), h)); } return d; };
    // Climb towards the emptiest spot nearby.
    for (let k = 0, h = 0.012, m = 0; k < 25; k++) {
      const a = x + (rnd() - 0.5) * 2 * h, b = y + (rnd() - 0.5) * 2 * h, c = z + (rnd() - 0.5) * 2 * h, d = room(a, b, c);
      if (d > m && distToWalls(doc, a, c) < 0.238) { m = d; x = a; y = b; z = c; worst = Math.max(worst, 2 * m); } else h *= 0.9;
    }
  }
  return worst / averageStoneSize(stones);
}

describe('walls: problems found by the breaker', () => {
  it('no gap over 5% even where split stones meet a many-way crossing', () => {
    expect(cornerGap(docOf(...Array.from({ length: 5 }, (_, i) => line(0, 0, 3 * Math.cos(i * 1.2566), 3 * Math.sin(i * 1.2566)))))).toBeLessThanOrEqual(0.05);
    expect(cornerGap(docOf(line(-3, 0, 3, 0), line(0, -3, 0, 3)))).toBeLessThanOrEqual(0.05);
    const rnd = mulberry(77);
    for (let k = 0; k < 2; k++) expect(cornerGap(docOf(...Array.from({ length: 4 }, () => scribble(rnd, 5, 40))))).toBeLessThanOrEqual(0.05);
  });

  it('closing a loop keeps a deliberate tail', () => {
    for (const [tail, c, r] of [[line(0, 3, 0, 4.2), [0, 5.4], 1.2], [line(0, 3, 0, 5), [0, 6.2], 1.2]] as [P[], P, number][]) {
      const stroke = [...tail, ...arc(c[0], c[1], r, -Math.PI / 2, 1.5 * Math.PI)], d = docOf(stroke);
      for (const [x, z] of stroke) expect(distToWalls(d, x, z)).toBeLessThan(0.25);
    }
  });
  it('every closed-ish scribble stays near its path', () => {
    const rnd = mulberry(31);
    let worst = 0;
    for (let k = 0; k < 300; k++) {
      const s = scribble(rnd, 8, 30 + Math.floor(rnd() * 60)), p = strokeToPath(s, emptyDoc(1));
      if (!p) continue;
      const d = addWall(emptyDoc(1), p.pts, p.closed);
      for (const [x, z] of s) worst = Math.max(worst, distToWalls(d, x, z));
    }
    expect(worst).toBeLessThan(0.3);
  });
  it('a wall drawn beside another keeps straight ends', () => {
    const d = docOf(line(-4, 0, 4, 0), line(-3, 0.55, 3, 0.55));
    for (const [x, z] of d.walls[1].pts) { expect(z).toBeCloseTo(0.55, 1); expect(Math.abs(x)).toBeLessThanOrEqual(3.01); }
  });
});
