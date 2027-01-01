// Problems found in the thirty-second review.
import { describe, expect, it } from 'vitest';
import { WORLD_RADIUS } from '../src/core/constants.ts';
import { addWall, emptyDoc } from '../src/core/doc.ts';
import { strokeToLane } from '../src/core/lanes.ts';
import { TILE_FLOATS } from '../src/core/roof.ts';
import { strokeToPath } from '../src/core/stroke.ts';
import { addRow, THINGS } from '../src/core/things.ts';
import { World } from '../src/core/world.ts';
import { line, mulberry, type P } from './helpers.ts';

const SHAPES: P[][] = [[[-3.5, -2.5], [3.5, -2.5], [3.5, 2.5], [-3.5, 2.5]], [[-4, -3], [4, -3], [4, 1], [0, 1], [0, 4], [-4, 4]]];
/** A house with walls that wander off the line by this much. */
function crooked(seed: number, off: number, steps: boolean): P[] {
  const r = mulberry(seed * 31 + 5), K = SHAPES[seed % 2], out: P[] = [];
  K.forEach((a, k) => {
    const b = K[(k + 1) % K.length], l = Math.hypot(b[0] - a[0], b[1] - a[1]), ux = (b[0] - a[0]) / l, uz = (b[1] - a[1]) / l;
    let e = 0;
    for (let j = 0; j < 8; j++) { if (!steps || r() < 0.3) e = (r() - 0.5) * 2 * off; out.push([a[0] + (ux * l * j) / 8 - uz * e, a[1] + (uz * l * j) / 8 + ux * e]); }
  });
  return [...out, out[0]];
}
/** How far the upper corners of tiles stand above the roof under them. */
function corners(d: ReturnType<typeof emptyDoc>): number[] {
  const w = new World(), out: number[] = []; w.setDoc(d);
  for (const { surface: { v, i }, tiles } of w.roofs()) for (let k = 0; k < tiles.length; k += TILE_FLOATS) {
    const [x, y, z, ux, uz, vx, vy, vz, wide] = tiles.subarray(k, k + TILE_FLOATS);
    for (const e of [-0.45, 0.45]) {
      const X = x + ux * wide * e + vx * 0.47, Z = z + uz * wide * e + vz * 0.47;
      let top = -Infinity;
      for (let t = 0; t < i.length; t += 3) {
        const [a, b, c] = [i[t] * 3, i[t + 1] * 3, i[t + 2] * 3], n = (v[b] - v[a]) * (v[c + 2] - v[a + 2]) - (v[c] - v[a]) * (v[b + 2] - v[a + 2]);
        if (Math.abs(n) < 1e-9) continue;
        const p = ((X - v[a]) * (v[c + 2] - v[a + 2]) - (v[c] - v[a]) * (Z - v[a + 2])) / n, q = ((v[b] - v[a]) * (Z - v[a + 2]) - (X - v[a]) * (v[b + 2] - v[a + 2])) / n;
        if (p >= -1e-6 && q >= -1e-6 && p + q <= 1 + 1e-6) top = Math.max(top, v[a + 1] + p * (v[b + 1] - v[a + 1]) + q * (v[c + 1] - v[a + 1]));
      }
      if (top > -Infinity) out.push(y + vy * 0.47 - top);
    }
  }
  return out;
}

describe('whole app, thirty-second review', () => {
  it('on crooked houses no roof tile stands on end beside a ridge', () => {
    const bad: string[] = [];
    for (const [off, steps] of [[0.2, true], [0.35, true], [0.15, false], [0.3, false]] as const) for (let s = 0; s < 40; s++) {
      const q = strokeToPath(crooked(s, off, steps), emptyDoc(7));
      if (!q) continue;
      const most = Math.max(0, ...corners(addWall(emptyDoc(7), q.pts, q.closed)));
      if (most > 0.145) bad.push(`${off} ${steps} ${s}: ${most.toFixed(2)}`);
    }
    expect(bad).toEqual([]);
  });
  it('a row dragged far over the edge of the board stops there', () => {
    const d = addRow(emptyDoc(7), 'lamp', [[0, 10], [0, 0], [3, -60], [80, -200], [-150, -220]]);
    for (const a of d.things) for (const b of d.things) if (a !== b) expect(Math.hypot(a.x - b.x, a.z - b.z)).toBeGreaterThan(0.9 * THINGS.lamp.gap);
    expect(d.things.length).toBeGreaterThan(5);
  });
  it('the same row drawn twice is still one row', () => {
    const once = addRow(emptyDoc(7), 'lamp', line(-8, 0, 8, 1)), twice = addRow(once, 'lamp', line(-8.2, 0.1, 8, 1.2));
    expect(twice.things.length).toBe(once.things.length);
  });
  it('a road drawn over the edge has no hook along it', () => {
    const q = strokeToLane([...line(0, 10, 0, -WORLD_RADIUS - 2), ...line(0, -WORLD_RADIUS - 2, 60, -WORLD_RADIUS - 90)])!;
    for (const [x] of q.pts) expect(Math.abs(x)).toBeLessThan(0.3);
  });
});
