// Problems found by the separate reviewer in the whole app (third review), kept as tests.
import { describe, expect, it } from 'vitest';
import { addOpening, addWall, emptyDoc, removeOpening, removeWall, type Doc } from '../src/core/doc.ts';
import { dragWall } from '../src/core/move.ts';
import { strokeToPath } from '../src/core/stroke.ts';
import { warmUp } from '../src/core/warmup.ts';
import { World } from '../src/core/world.ts';
import { unpack } from '../src/app/save.ts';
import { arc, averageStoneSize, distStone, fingerprint, line, mulberry, overlaps, scribble, widestGap, type P } from './helpers.ts';
import { village } from './village.ts';

const add = (d: Doc, s: P[]) => { const p = strokeToPath(s, d); return p ? addWall(d, p.pts, p.closed) : d; };
const build = (d: Doc) => { const w = new World(); w.setDoc(d); return w; };
const print = (w: World) => fingerprint(w) + JSON.stringify([w.roofs().map((r) => r.outline).sort(), w.openings(), w.plants()]);

describe('whole app, third review', () => {
  it('a wall that goes while the scene is still being built leaves nothing behind', () => {
    const wall = addWall(emptyDoc(1), [[0.5, -3], [-0.5, 2]], false), door = addOpening(wall, 1, 2, 'door'), w = new World();
    w.setDoc(wall); w.begin(door); for (let i = 0; i < 3; i++) w.run(0);
    w.begin(removeWall(door, 1)); w.run();
    expect(w.stones()).toHaveLength(0); expect(w.meshes.size).toBe(0);
  });
  it('edits that interrupt each other at any moment end in the same scene as building at once', () => {
    for (let seed = 1; seed <= 25; seed++) {
      const rnd = mulberry(seed), w = new World();
      let d = add(emptyDoc(seed), arc(0, 0, 3, 0, 6.283));
      for (let k = 0; k < 24; k++) {
        const q = d.walls[Math.floor(rnd() * d.walls.length)], r = rnd();
        if (!q || r < 0.3) d = add(d, scribble(rnd, 10, 50));
        else if (r < 0.5) d = addOpening(d, q.id, rnd() * 8, rnd() < 0.5 ? 'door' : 'window');
        else if (r < 0.75) d = dragWall(d, q.id, rnd() * 8, rnd() * 2 - 1, rnd() * 2 - 1);
        else if (r < 0.9) d = removeWall(d, q.id);
        else if (d.openings.length) d = removeOpening(d, d.openings[0].id);
        w.begin(d);
        for (let n = Math.floor(rnd() * 120); n > 0; n--) if (w.run(0)) break;
      }
      w.run();
      expect(print(w) === print(build(d)), `seed ${seed}`).toBe(true);
    }
  });
  it('an opening leaves the wall next door whole', () => {
    const scenes: [P[][], number, number][] = [
      ...[0.52, 0.56, 0.6, 0.65, 0.69, 0.75].map((g): [P[][], number, number] => [[line(-4, 0, 4, 0), line(-4, g, 4, g)], 0, 0]),
      [[arc(0, 0, 2, 0, 6.283), arc(4.6, 0, 2, 0, 6.283)], 2, 0], [[arc(0, 0, 2, 0, 6.283), line(2.62, -4, 2.62, 4)], 2, 0],
    ];
    let cut = 0;
    for (const [strokes, x, z] of scenes) {
      const plain = strokes.reduce(add, emptyDoc(3)), n = build(plain).nearestWall(x, z, 0.3)!;
      for (const kind of ['door', 'window'] as const) {
        const d = addOpening(plain, n.wall.id, n.s, kind), w = build(d), stones = w.stones(), o = w.openings();
        cut += o.length;
        expect(overlaps(stones)).toEqual([]);
        const mine = d.walls.find((q) => q.id === n.wall.id)!, own = { ...d, walls: [mine] };
        // Only the body of the wall it was cut into may be missing.
        const g = widestGap(d, stones, 0.03, (px, y, pz) => o.some((q) => y > q.y0 - 0.001 && y < q.y1 + 0.001 && Math.abs((px - q.x) * q.tx + (pz - q.z) * q.tz) < q.width / 2 + 0.001 && widestIn(own, px, pz)));
        expect(g.gap, `${JSON.stringify(strokes[1][0])} ${kind} at ${g.at}`).toBeLessThanOrEqual(0.05 * averageStoneSize(stones));
        for (const q of o) for (let b = -0.24; b <= 0.24; b += 0.08) expect(stones.every((s) => s.y1 <= q.y0 + 0.01 || s.y0 >= q.y1 - 0.01 || distStone(s, q.x - q.tz * b, q.z + q.tx * b) > 0)).toBe(true);
      }
    }
    expect(cut).toBeGreaterThan(9);
  });
  it('a save with a wall of no length is refused', () => {
    const save = (pts: number[][], closed: boolean) => JSON.stringify({ app: 'hearthdoodle', version: 1, seed: 7, at: 1, steps: [{ next: 2, add: [{ id: 1, pts, closed }] }] });
    expect(unpack(save([[1, 1], [3, 1]], false))).not.toBeNull();
    for (const bad of [save([[1, 1], [1, 1]], false), save([[1, 1], [1, 1], [1, 1]], true), save([[1, 1], [1 + 1e-9, 1]], false), save([[1, 1], [3, 1], [3, 1]], false)]) expect(unpack(bad)).toBeNull();
  });
  it('with 200 walls and hundreds of openings every ordinary edit takes under 16 ms', () => {
    for (const _ of warmUp());
    let d = village();
    for (const q of d.walls) { d = addOpening(d, q.id, 1.2, 'door'); d = addOpening(d, q.id, 2.8, 'window'); }
    expect(d.openings.length).toBeGreaterThan(250);
    const w = new World(), times: [string, number][] = [];
    const time = (what: string, e: Doc) => { let best = Infinity; for (let i = 0; i < 4; i++) { w.setDoc(d); const t = performance.now(); w.setDoc(e); best = Math.min(best, performance.now() - t); } times.push([what, best]); };
    for (const [x, z] of [[5.6, 1.6], [1, -7], [0, 0], [-8, 4], [10, -3]]) time(`circle ${x},${z}`, add(d, arc(x, z, 2, 0, 6.28)));
    for (const i of [20, 99, 150]) { time(`drag ${i}`, dragWall(d, d.walls[i].id, 1.5, 0.5, 0.5)); time(`remove ${i}`, removeWall(d, d.walls[i].id)); time(`heal ${i}`, removeOpening(d, d.openings[i].id)); }
    times.sort((a, b) => b[1] - a[1]);
    console.log('many openings (ms):', times.slice(0, 5).map(([k, t]) => `${k} ${t.toFixed(1)}`).join(', '));
    expect(times[0][1]).toBeLessThan(16);
  });
  it('a new window stays when a bricked-up door next to it could come back', () => {
    let d = addOpening(add(emptyDoc(1), line(-4, 0, 4, 0)), 1, 4, 'door');
    d = add(d, line(0, 4, 0, -4));
    expect(build(d).openings()).toHaveLength(0);
    d = addOpening(d, 1, 5.1, 'window');
    const [win] = build(d).openings();
    expect(win.kind).toBe('window');
    const after = build(removeWall(d, 3)).openings();
    expect(after.some((o) => o.id === win.id)).toBe(true);
  });
});

function widestIn(d: Doc, x: number, z: number): boolean {
  const { pts, closed } = d.walls[0];
  return pts.some((a, i) => { if (!closed && i === pts.length - 1) return false; const b = pts[(i + 1) % pts.length], dx = b[0] - a[0], dz = b[1] - a[1], l = dx * dx + dz * dz, t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (z - a[1]) * dz) / l)); return Math.hypot(x - a[0] - dx * t, z - a[1] - dz * t) <= 0.2505; });
}
