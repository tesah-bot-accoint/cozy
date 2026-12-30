import { expect, it } from 'vitest';
import { addWall, removeWall, type Doc } from '../src/core/doc.ts';
import { strokeToPath } from '../src/core/stroke.ts';
import { World } from '../src/core/world.ts';
import { arc, line, scribble, mulberry, type P } from './helpers.ts';
import { village } from './village.ts';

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
