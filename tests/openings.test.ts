import { describe, expect, it } from 'vitest';
import { addOpening, addWall, emptyDoc, removeOpening, removeWall, type Doc } from '../src/core/doc.ts';
import { dragWall } from '../src/core/move.ts';
import { strokeToPath } from '../src/core/stroke.ts';
import { World } from '../src/core/world.ts';
import type { Opening } from '../src/core/openings.ts';
import type { Stone } from '../src/core/stones.ts';
import { arc, averageStoneSize, distStone, fingerprint, line, mulberry, overlaps, poly, widestGap, type P } from './helpers.ts';

function docOf(...strokes: P[][]): Doc {
  let d = emptyDoc(7);
  for (const s of strokes) { const p = strokeToPath(s, d); if (p) d = addWall(d, p.pts, p.closed); }
  return d;
}
const build = (d: Doc) => { const w = new World(); w.setDoc(d); return w; };
const place = (d: Doc, x: number, z: number, kind: 'door' | 'window') => { const n = build(d).nearestWall(x, z, 1)!; return addOpening(d, n.wall.id, n.s, kind); };

/** Is a point inside the hole, `m` metres from its edges? */
function inHole(o: Opening, x: number, y: number, z: number, m = 0) {
  const a = (x - o.x) * o.tx + (z - o.z) * o.tz, b = -(x - o.x) * o.tz + (z - o.z) * o.tx;
  return Math.abs(a) < o.width / 2 - m && Math.abs(b) < 0.5 && y > o.y0 + m && y < o.y1 - m;
}
function checkClear(stones: Stone[], o: Opening) {
  for (let a = -o.width / 2 + 0.004; a <= o.width / 2 - 0.003; a += 0.02) for (let b = -0.45; b <= 0.45; b += 0.03) for (const y of [o.y0 + 0.01, (o.y0 + o.y1) / 2, o.y1 - 0.01]) {
    const x = o.x + o.tx * a - o.tz * b, z = o.z + o.tz * a + o.tx * b;
    for (const s of stones) if (y > s.y0 && y < s.y1 && Math.abs(s.outer[0] - x) < 2.5 && Math.abs(s.outer[1] - z) < 2.5) expect(distStone(s, x, z), `${s.key} in ${o.kind} at ${x},${y},${z}`).toBeGreaterThan(0);
  }
}
function checkSound(d: Doc, count: number) {
  const w = build(d), stones = w.stones(), holes = w.openings();
  expect(holes).toHaveLength(count);
  for (const o of holes) checkClear(stones, o);
  expect(overlaps(stones)).toEqual([]);
  const g = widestGap(d, stones, 0.03, (x, y, z) => holes.some((o) => inHole(o, x, y, z, -0.001)));
  expect(g.gap, `gap at ${g.at}`).toBeLessThanOrEqual(0.05 * averageStoneSize(stones));
  return w;
}

const cases: [string, P[][], [number, number, 'door' | 'window'][]][] = [
  ['door in a straight wall', [line(-4, 0, 4, 0)], [[0, 0, 'door']]],
  ['window in a slanted wall', [line(-4, -1, 4, 2)], [[1, 0.9, 'window']]],
  ['door and windows in one wall', [line(-5, 0, 5, 0)], [[0, 0, 'door'], [-2.5, 0, 'window'], [2.2, 0, 'window']]],
  ['openings in a round tower', [arc(0, 0, 2.2, 0, 2 * Math.PI)], [[2.2, 0, 'door'], [-2.2, 0, 'window'], [0, 2.2, 'window']]],
  ['every side of a square house', [poly([-3, -3], [3, -3], [3, 3], [-3, 3], [-3, -3])], [[0, 3, 'door'], [3, 0, 'window'], [-3, 1, 'window'], [0, -3, 'window']]],
  ['beside a crossing wall', [line(-4, 0, 4, 0), line(0, -3, 0, 3)], [[1.2, 0, 'door'], [0, 1.6, 'window']]],
];

describe('windows and doors', () => {
  for (const [name, strokes, holes] of cases) it(`${name}: no stone crosses it, no gaps around it`, () => {
    let d = docOf(...strokes);
    for (const [x, z, k] of holes) d = place(d, x, z, k);
    checkSound(d, holes.length);
  });
  it('round towers of any size: openings are clear and leave no gaps', () => {
    let cut = 0;
    for (let k = 0; k < 24; k++) {
      let d = docOf(arc(0, 0, 1.5 + k * 0.09, k, k + 2 * Math.PI));
      for (let a = 0; a < 4; a++) d = addOpening(d, 1, a * (1.9 + k * 0.05) + k * 0.13, a % 2 ? 'window' : 'door');
      const n = build(d).openings().length;
      cut += n; checkSound(d, n);
    }
    expect(cut).toBeGreaterThan(40);
  });
  it('a door reaches the ground, a window does not, both leave stones above', () => {
    const w = build(place(place(docOf(line(-5, 0, 5, 0)), -2, 0, 'door'), 2, 0, 'window')), [door, win] = [...w.openings()].sort((a, b) => a.x - b.x);
    expect(door.y0).toBe(0); expect(door.y1).toBeGreaterThan(1.8); expect(door.y1).toBeLessThan(2.2);
    expect(win.y0).toBeGreaterThan(0.6); expect(win.y1).toBeLessThan(2.2);
  });
  it('removing it heals the wall exactly', () => {
    for (const [, strokes, holes] of cases) {
      const plain = docOf(...strokes), w = build(plain), want = fingerprint(w);
      let d = plain;
      for (const [x, z, k] of holes) { d = place(d, x, z, k); w.setDoc(d); }
      expect(fingerprint(w) === want).toBe(false);
      for (const o of d.openings) { d = removeOpening(d, o.id); w.setDoc(d); }
      expect(w.openings()).toHaveLength(0);
      expect(fingerprint(w) === want).toBe(true);
    }
  });
  it('a click near an end, a corner, a crossing or another opening finds room nearby or does nothing', () => {
    for (const [d, x, z] of [[docOf(line(-4, 0, 4, 0)), 3.9, 0], [docOf(poly([-3, -3], [3, -3], [3, 3])), 3, -3], [docOf(line(-4, 0, 4, 0), line(0, -3, 0, 3)), 0, 0]] as [Doc, number, number][]) checkSound(place(d, x, z, 'door'), 1);
    const short = docOf(line(0, 0, 1, 0));
    expect(place(short, 0.5, 0, 'door')).toBe(short);
    let d = docOf(line(-3, 0, 3, 0));
    for (let i = 0; i < 9; i++) d = place(d, 0, 0, i % 2 ? 'door' : 'window');
    checkSound(d, d.openings.length);
    expect(d.openings.length).toBeGreaterThan(1);
  });
  it('a wall built across an opening bricks it up, taking that wall away brings it back', () => {
    const d = place(docOf(line(-4, 0, 4, 0)), 0, 0, 'door'), p = strokeToPath(line(0, -3, 0, 3), d)!, across = addWall(d, p.pts, p.closed);
    checkSound(across, 0);
    expect(fingerprint(build(removeWall(across, 3))) === fingerprint(build(d))).toBe(true);
  });
  it('openings move with their wall and go when it goes', () => {
    const d = place(docOf(poly([-3, -3], [3, -3], [3, 3], [-3, 3], [-3, -3])), 3, 0.5, 'door'), n = build(d).nearestWall(3, -1, 1)!;
    const [o] = checkSound(dragWall(d, n.wall.id, n.s, 1.5, 0), 1).openings();
    expect(o.x).toBeCloseTo(4.5, 1); expect(o.z).toBeCloseTo(0.5, 1);
    expect(removeWall(d, 1).openings).toHaveLength(0);
  });
  it('the roof stays when a door is cut', () => {
    expect(build(place(docOf(arc(0, 0, 3, 0, 6.28)), 3, 0, 'door')).roofs()).toHaveLength(1);
  });
  it('step by step equals all at once', () => {
    const rnd = mulberry(8), w = new World();
    let d = docOf(line(-6, 0, 6, 0), line(0, -5, 0, 5), arc(0, 0, 4, 0, 6.28), poly([-5, -5], [5, -5], [5, 5]));
    for (let k = 0; k < 60; k++) {
      const q = d.walls[Math.floor(rnd() * d.walls.length)], r = rnd();
      if (r < 0.5) d = addOpening(d, q.id, rnd() * 10, rnd() < 0.5 ? 'door' : 'window');
      else if (r < 0.7 && d.openings.length) d = removeOpening(d, d.openings[Math.floor(rnd() * d.openings.length)].id);
      else d = dragWall(d, q.id, rnd() * 10, rnd() - 0.5, rnd() - 0.5);
      w.setDoc(d);
      if (k % 6 === 5) { const b = build(d); expect(fingerprint(w) === fingerprint(b)).toBe(true); expect(w.openings()).toEqual(b.openings()); }
    }
    expect(w.openings().length).toBeGreaterThan(2);
  });
});
