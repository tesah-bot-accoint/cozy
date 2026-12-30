import { describe, expect, it } from 'vitest';
import { addWall, emptyDoc, removeWall, type Doc } from '../src/core/doc.ts';
import { strokeToPath } from '../src/core/stroke.ts';
import { World } from '../src/core/world.ts';
import { WALL_HEIGHT, WALL_THICKNESS } from '../src/core/constants.ts';
import { arc, averageStoneSize, distToWalls, fingerprint, line, mulberry, overlaps, poly, scribble, widestGap, worstPoke, type P } from './helpers.ts';

export function docOf(...strokes: P[][]): Doc {
  let d = emptyDoc(7);
  for (const s of strokes) {
    const p = strokeToPath(s, d);
    if (p) d = addWall(d, p.pts, p.closed);
  }
  return d;
}
function build(doc: Doc) { const w = new World(); w.setDoc(doc); return w; }

function checkSound(doc: Doc, step = 0.03) {
  const stones = build(doc).stones();
  expect(stones.length).toBeGreaterThan(0);
  expect(overlaps(stones)).toEqual([]);
  const g = widestGap(doc, stones, step);
  expect(g.gap, `gap at ${g.at}`).toBeLessThanOrEqual(0.05 * averageStoneSize(stones));
  expect(worstPoke(doc, stones)).toBeLessThan(0.003);
  return stones;
}

const PI = Math.PI;
const cases: Record<string, P[][]> = {
  'straight wall': [line(-4, 0, 4, 1)],
  'short wall': [line(0, 0, 0.7, 0)],
  'gentle curve': [arc(0, 0, 6, 0, 2)],
  'tight curve': [arc(0, 0, 0.6, 0, 4)],
  'S curve': [[...arc(-2, 0, 2, PI, 2 * PI), ...arc(2, 0, 2, PI, 0)]],
  'closed circle': [arc(0, 0, 3, 0, 2 * PI)],
  'square loop': [poly([-3, -3], [3, -3], [3, 3], [-3, 3], [-3, -3])],
  'zigzag': [poly([-4, 0], [-2, 2], [0, 0], [2, 2], [4, 0])],
  'hairpin': [poly([-3, 0], [3, 0.1], [-3, 0.5])],
  'right-angle cross': [line(-3, 0, 3, 0), line(0, -3, 0, 3)],
  'shallow cross': [line(-5, -0.6, 5, 0.6), line(-5, 0.6, 5, -0.6)],
  'T join': [line(-3, 0, 3, 0), line(0, 0.1, 0, 3)],
  'corner from two strokes': [line(-3, 0, 0, 0), line(0.1, 0.1, 0, 3)],
  'five-way star': Array.from({ length: 5 }, (_, i) => line(0, 0, 3 * Math.cos(i * 1.2566), 3 * Math.sin(i * 1.2566))),
  'curve over straight': [line(-4, 0, 4, 0), arc(0, 0, 2, 0, 2 * PI)],
  'figure eight': [Array.from({ length: 120 }, (_, i) => { const t = (i / 119) * 2 * PI; return [4 * Math.sin(t), 2.5 * Math.sin(2 * t)] as P; })],
  'same wall drawn twice': [line(-3, 0, 3, 0), line(-3, 0, 3, 0)],
  'side by side, touching': [line(-3, 0, 3, 0), line(-3, 0.3, 3, 0.35)],
  'side by side, almost touching': [line(-3, 0, 3, 0), line(-3, 0.52, 3, 0.55)],
};

describe('walls', () => {
  for (const [name, strokes] of Object.entries(cases)) it(`${name}: no overlap, no wide gap, nothing pokes out`, () => { checkSound(docOf(...strokes)); });

  it('survives random scribbles crossing each other', () => {
    const rnd = mulberry(11);
    for (let k = 0; k < 12; k++) checkSound(docOf(...Array.from({ length: 6 }, () => scribble(rnd, 6, 50))), 0.05);
  });

  it('the wall follows the drawn path', () => {
    for (const stroke of [line(-5, 2, 5, -1), arc(0, 0, 4, 0.3, 4), poly([-3, -3], [3, -3], [3, 3])]) {
      const doc = docOf(stroke);
      for (const [x, z] of stroke) expect(distToWalls(doc, x, z)).toBeLessThan(WALL_THICKNESS / 2);
    }
  });

  it('is full height and made of many differently shaped stones', () => {
    const stones = build(docOf(line(-4, 0, 4, 0))).stones();
    expect(Math.max(...stones.map((s) => s.y1))).toBeGreaterThan(WALL_HEIGHT - 0.02);
    expect(stones.length).toBeGreaterThan(40);
    expect(new Set(stones.map((s) => (s.y1 - s.y0).toFixed(3))).size).toBeGreaterThan(4);
  });

  it('ignores strokes too small to be a wall and survives bad input', () => {
    const d = emptyDoc(1);
    expect(strokeToPath([], d)).toBeNull();
    expect(strokeToPath([[0, 0]], d)).toBeNull();
    expect(strokeToPath(line(0, 0, 0.05, 0), d)).toBeNull();
    expect(strokeToPath([[0, 0], [NaN, 1], [Infinity, 2]], d)).toBeNull();
    const far = strokeToPath(line(0, 0, 5000, 0), d)!;
    for (const [x, z] of far.pts) expect(Math.hypot(x, z)).toBeLessThan(50);
  });

  it('building step by step gives exactly the same stones as building at once', () => {
    const rnd = mulberry(5);
    const w = new World();
    let d = emptyDoc(3);
    for (let k = 0; k < 40; k++) {
      if (k % 4 === 3 && d.walls.length) d = removeWall(d, d.walls[Math.floor(rnd() * d.walls.length)].id);
      else { const p = strokeToPath(scribble(rnd, 10, 40), d); if (p) d = addWall(d, p.pts, p.closed); }
      w.setDoc(d);
      if (k % 5 === 4) expect(fingerprint(w) === fingerprint(build(d))).toBe(true);
    }
  });

  it('growing a stroke live ends in the same stones as adding it finished', () => {
    const stroke = scribble(mulberry(9), 6, 120);
    const base = docOf(line(-5, 0, 5, 0), line(0, -5, 0, 5));
    const w = build(base);
    let d = base;
    for (let n = 5; n <= stroke.length; n += 5) {
      const p = strokeToPath(stroke.slice(0, n), base);
      if (p) { d = addWall(base, p.pts, p.closed); w.setDoc(d); }
    }
    expect(fingerprint(w) === fingerprint(build(d))).toBe(true);
  });
});
