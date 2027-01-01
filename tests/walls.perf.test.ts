import { expect, it } from 'vitest';
import { addOpening, addWall, removeOpening, removeWall, type Doc } from '../src/core/doc.ts';
import { strokeToPath } from '../src/core/stroke.ts';
import { World } from '../src/core/world.ts';
import { WorldPool } from '../src/core/pool.ts';
import { warmUp } from '../src/core/warmup.ts';
import { arc, line, scribble, mulberry, type P } from './helpers.ts';
import { village } from './village.ts';

// The app does the same rehearsal while it loads.
for (const _ of warmUp());

/** Each edit is timed 3 times (undone in between); the best run counts, so only our code is judged, not the machine's hiccups. */
export function timeEdit(world: World, before: Doc, after: Doc): number {
  let best = Infinity;
  for (let i = 0; i < 3; i++) {
    world.setDoc(before);
    const t = performance.now(); world.setDoc(after); best = Math.min(best, performance.now() - t);
  }
  return best;
}

it('with 200 wall sections every edit takes under 16 ms', () => {
  const base = village();
  expect(base.walls.length).toBe(200);
  const world = new World();
  world.setDoc(base);
  const rnd = mulberry(3);
  const strokes: P[][] = [line(-20, 0, -12, 5), arc(0, 0, 3, 0, 6.28), line(-3, -12, 4, 10), ...Array.from({ length: 12 }, () => scribble(rnd, 40, 60))];
  const times: Record<string, number> = {};
  strokes.forEach((s, i) => {
    const p = strokeToPath(s, base)!;
    const d = addWall(base, p.pts, p.closed);
    times[`add ${i}`] = timeEdit(world, base, d);
    times[`undo ${i}`] = timeEdit(world, d, base);
  });
  for (const i of [0, 50, 99, 150, 199]) times[`remove ${i}`] = timeEdit(world, base, removeWall(base, base.walls[i].id));
  const slow = Object.entries(times).sort((a, b) => b[1] - a[1]);
  console.log('slowest edits (ms):', slow.slice(0, 4).map(([k, t]) => `${k} ${t.toFixed(1)}`).join(', '));
  expect(slow[0][1]).toBeLessThan(16);
});

it('clear, undo, and very long walls never hold the page for 16 ms', () => {
  const base = village(), pool = new WorldPool(), T = 5;
  /** Run an edit the way the app does: in slices. Returns [longest slice, total]. */
  const edit = (d: Doc): [number, number] => {
    let longest = 0, total = 0;
    for (let first = true, done = false; !done; first = false) {
      const t = performance.now();
      if (first) pool.show(d);
      done = pool.world.run(T);
      const e = performance.now() - t; longest = Math.max(longest, e); total += e;
    }
    return [longest, total];
  };
  edit(base); edit(removeWall(base, 5)); edit(base);
  const print = (w: World) => w.stones().length + '/' + w.roofs().length;
  const want = print(pool.world), empty: Doc = { ...base, walls: [] };
  const [, clear] = edit(empty); expect(pool.world.stones()).toHaveLength(0);
  const [, undo] = edit(base); expect(print(pool.world)).toBe(want);
  console.log('clear, undo total (ms):', clear.toFixed(1), undo.toFixed(1));
  expect(Math.max(clear, undo)).toBeLessThan(16);
  for (const s of [line(-26, -15, 26, 16), arc(0, 0, 10, 0, 6.28, 200), arc(0, -1, 14, 0, 6.28, 200), scribble(mulberry(4), 10, 600)]) {
    const p = strokeToPath(s, base)!, d = addWall(base, p.pts, p.closed);
    const runs = Array.from({ length: 3 }, () => { const r = edit(d), w = new World(); w.setDoc(d); expect(print(pool.world)).toBe(print(w)); edit(base); return r; });
    const slice = Math.min(...runs.map((r) => r[0])), total = Math.min(...runs.map((r) => r[1]));
    console.log('long wall: slice', slice.toFixed(1), 'total', total.toFixed(1));
    expect(slice).toBeLessThan(16);
  }
});

it('with 200 wall sections, cutting and healing windows and doors takes under 16 ms', () => {
  let base = village();
  for (const w of base.walls) if (w.id % 3 === 0) base = addOpening(base, w.id, 1.5, w.id % 2 ? 'door' : 'window');
  expect(base.openings.length).toBeGreaterThan(20);
  const world = new World(), times: number[] = [];
  world.setDoc(base);
  for (const w of base.walls.filter((w) => w.id % 11 === 1)) for (const kind of ['door', 'window'] as const) {
    const d = addOpening(base, w.id, 1.5, kind);
    if (d === base) continue;
    times.push(timeEdit(world, base, d), timeEdit(world, d, base));
  }
  for (const o of base.openings.slice(0, 8)) times.push(timeEdit(world, base, removeOpening(base, o.id)));
  for (const w of base.walls.slice(0, 8)) times.push(timeEdit(world, base, removeWall(base, w.id)));
  const p = strokeToPath(line(-20, 0, -12, 5), base)!;
  times.push(timeEdit(world, base, addWall(base, p.pts, p.closed)));
  console.log('slowest with openings (ms):', times.sort((a, b) => b - a).slice(0, 4).map((t) => t.toFixed(1)).join(', '));
  expect(times[0]).toBeLessThan(16);
});
