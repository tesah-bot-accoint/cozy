// Problems found by the separate reviewer in the whole app (fourth review), kept as tests.
import { describe, expect, it } from 'vitest';
import { addOpening, addWall, emptyDoc, type Doc, type Pt } from '../src/core/doc.ts';
import { dragWall } from '../src/core/move.ts';
import { strokeToPath } from '../src/core/stroke.ts';
import { World } from '../src/core/world.ts';
import { arc, averageStoneSize, distToWalls, line, mulberry, overlaps, poly, widestGap, type P } from './helpers.ts';

const add = (d: Doc, s: P[]) => { const p = strokeToPath(s, d); return p ? addWall(d, p.pts, p.closed) : d; };
const docOf = (...s: P[][]) => s.reduce(add, emptyDoc(7));
const build = (d: Doc) => { const w = new World(); w.setDoc(d); return w; };
const rooms = (d: Doc) => build(d).rooms.list.length;
const square = () => docOf(line(-3, -3, 3, -3), line(3, -3, 3, 3), line(3, 3, -3, 3), line(-3, 3, -3, -3));

/** Only the hole itself may be missing, and only from the wall it was cut into. */
function checkWhole(d: Doc, what: string) {
  const w = build(d), stones = w.stones(), holes = w.openings();
  expect(overlaps(stones), what).toEqual([]);
  const g = widestGap(d, stones, 0.03, (x, y, z) => holes.some((o) => y > o.y0 - 0.001 && y < o.y1 + 0.001 && Math.abs((x - o.x) * o.tx + (z - o.z) * o.tz) < o.width / 2 + 0.001
    && distToWalls({ ...d, walls: d.walls.filter((q) => q.id === o.wall) }, x, z) <= 0.2505 && Math.abs((z - o.z) * o.tx - (x - o.x) * o.tz) < o.depth));
  expect(g.gap, `${what}: gap at ${g.at}`).toBeLessThanOrEqual(0.05 * averageStoneSize(stones));
  return holes.length;
}

describe('whole app, fourth review', () => {
  it('closed houses of any slant get a roof', () => {
    const loops: Pt[][] = [[[-3.619, -2.548], [3.556, -3.009], [2.902, 3.171], [-3.765, 2.012]], [[0.689, -1.336], [-2.259, -9.542], [0.896, -10.699], [3.593, -1.893]]];
    const rnd = mulberry(77), j = () => Math.round((rnd() - 0.5) * 2500) / 1000;
    for (let i = 0; i < 1500; i++) loops.push([[-3 + j(), -3 + j()], [3 + j(), -3 + j()], [3 + j(), 3 + j()], [-3 + j(), 3 + j()]]);
    const w = new World(), bad: string[] = [];
    for (const l of loops) { w.setDoc(addWall(emptyDoc(1), l, true)); if (w.roofs().length !== 1) bad.push(JSON.stringify(l)); }
    expect(bad).toEqual([]);
  });
  it('pulling one side of a house never loses the roof', () => {
    const d = square(), rnd = mulberry(5), bad: string[] = [];
    expect(rooms(dragWall(d, 3, 1.51 + 3, -1.26, 1.84))).toBe(1);
    for (let i = 0; i < 400; i++) { const q = [1 + Math.floor(rnd() * 4), rnd() * 6, rnd() * 4 - 2, rnd() * 4 - 2] as const; if (rooms(dragWall(d, ...q)) !== 1) bad.push(q.join()); }
    expect(bad).toEqual([]);
  });
  it('an opening next to a slanting junction leaves the other wall whole', () => {
    let cut = 0;
    for (const deg of [20, 25, 35, 45, 55, 62, 75, 90]) for (const [kind, s] of [['door', 4.1], ['window', 4.2], ['window', 4.4], ['door', 3.8]] as const) {
      const a = (deg * Math.PI) / 180, d = addOpening(docOf(line(-4, 0, 4, 0), line(0, 0, 5 * Math.cos(a), 5 * Math.sin(a))), 1, s, kind);
      cut += checkWhole(d, `${deg} ${kind} ${s}`);
    }
    expect(cut).toBeGreaterThan(20);
    checkWhole(addOpening(docOf(line(-3, -2, 3, -2), line(3, -2, 0, 3), line(0, 3, -3, -2)), 3, 0.34, 'window'), 'triangle');
  });
  it('random houses with openings have no gaps', () => {
    const rnd = mulberry(31);
    for (let k = 0; k < 40; k++) {
      let d = emptyDoc(k);
      for (let i = 0; i < 4; i++) { const x = rnd() * 8 - 4, z = rnd() * 8 - 4, a = rnd() * 6.283, l = 3 + rnd() * 4; d = add(d, rnd() < 0.3 ? arc(x, z, 1.2 + rnd() * 1.5, 0, 6.283) : line(x, z, x + l * Math.cos(a), z + l * Math.sin(a))); }
      for (let i = 0; i < 8; i++) d = addOpening(d, d.walls[Math.floor(rnd() * d.walls.length)].id, rnd() * 7, rnd() < 0.5 ? 'door' : 'window');
      checkWhole(d, `scene ${k}`);
    }
  });
  it('a door near a corner stays when another side is moved a little', () => {
    const open = (d: Doc) => build(d).openings().length, base = square();
    for (const s of [0.4, 1.1, 3, 5.7]) for (const kind of ['door', 'window'] as const) {
      const d = addOpening(base, 1, s, kind);
      expect(open(d)).toBe(1);
      for (const m of [-0.2, -0.4, -0.8, -1.5, 0.7]) { const e = dragWall(d, 2, 3, m, 0); expect(open(e), `${kind} ${s} ${m}`).toBe(1); expect(e.openings[0].id).toBe(d.openings[0].id); }
    }
  });
  it('an annex stays on the house through several moves', () => {
    const d = add(square(), poly([-1.5, 3], [-1.5, 6], [1.5, 6], [1.5, 3]));
    expect(rooms(d)).toBe(2);
    const first = dragWall(d, 5, 3 + 3 + 2.41, -0.4, -0.29), hit = build(first).nearestWall(-3, 0, 0.6)!;
    expect(rooms(first)).toBe(2);
    for (const m of [-0.6, -0.8, -1, -1.5, 1]) expect(rooms(dragWall(first, hit.wall.id, hit.s, 0, m)), `${m}`).toBe(2);
    const rnd = mulberry(3);
    for (let run = 0; run < 40; run++) {
      let e = d; const log: string[] = [];
      for (let k = 0; k < 4; k++) { const q = [1 + Math.floor(rnd() * 5), rnd() * 6, rnd() * 1.2 - 0.6, rnd() * 1.2 - 0.6] as const; e = dragWall(e, ...q); log.push(q.map((v) => v.toFixed(3)).join()); expect(rooms(e), log.join(' | ')).toBe(2); }
    }
  });
  it('a dividing wall that sticks out on both sides keeps dividing when it slides', () => {
    for (const [z, dx, dz] of [[3.7, 1, -1.5], [4, 0.3, 1.8], [3.7, 0, 1], [4, -1, 2.5], [3.7, 0.5, -2.4]]) {
      const d = docOf(poly([-3, -3], [3, -3], [3, 3], [-3, 3], [-3, -3]), line(0, -z, 0, z));
      expect(rooms(d)).toBe(2); expect(rooms(dragWall(d, 2, z, dx, dz)), `${z} ${dx} ${dz}`).toBe(2);
    }
  });
});
