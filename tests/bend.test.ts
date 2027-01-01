import { describe, expect, it } from 'vitest';
import { bend, CLOSE, strays } from '../src/core/bend.ts';
import { addWall, emptyDoc, type Doc, type Pt } from '../src/core/doc.ts';
import { BOARD, Ground, natural } from '../src/core/ground.ts';
import { spotIn } from '../src/core/land.ts';
import { STRIDE } from '../src/core/stones.ts';
import { World } from '../src/core/world.ts';
import { mulberry } from './helpers.ts';

const box = (x: number, z: number, w: number, d: number): Pt[] => [[x, z], [x + w, z], [x + w, z + d], [x, z + d]];
/** Two houses on a mountainside with a wall between them, on the bank. */
const bank = () => { const place = spotIn('mountains'); let d: Doc = { ...emptyDoc(7), place }; d = addWall(addWall(d, box(-19, -26, 6, 6), true), box(-4, -26, 6, 6), true); d = addWall(d, [[-13, -23], [-4, -23]], false); const w = new World(); w.setDoc(d); const g = new Ground(); g.show(place, w.roofs()); return { w, g }; };
const area = (v: Float32Array, i: ArrayLike<number>) => { let sum = 0; for (let k = 0; k < i.length; k += 3) { const p = (n: number, c: number) => v[i[k + n] * STRIDE + c], e = [0, 1, 2].map((c) => p(1, c) - p(0, c)), f = [0, 1, 2].map((c) => p(2, c) - p(0, c)); sum += Math.hypot(e[1] * f[2] - e[2] * f[1], e[2] * f[0] - e[0] * f[2], e[0] * f[1] - e[1] * f[0]) / 2; } return sum; };

describe('stones on ground that bends', () => {
  it('follow it so closely that joints stay tight, and cover what they covered', () => {
    const { w, g } = bank(), at = (x: number, z: number) => g.at(x, z); let before = 0, after = 0;
    for (const m of w.meshes.values()) {
      const b = bend(m.v, m.i, STRIDE, at) ?? { v: m.v, i: m.i }, far = (v: Float32Array, i: ArrayLike<number>) => { let most = 0; for (let k = 0; k < i.length; k += 3) for (const [p, q] of [[0, 1], [1, 2], [2, 0]]) { const a = i[k + p] * STRIDE, c = i[k + q] * STRIDE; most = Math.max(most, strays(at, v[a], v[a + 2], v[c], v[c + 2])); } return most; };
      before = Math.max(before, far(m.v, m.i)); after = Math.max(after, far(b.v, b.i));
      expect(area(b.v, b.i)).toBeCloseTo(area(m.v, m.i), 2); expect(b.i.length).toBeLessThan(m.i.length * 12);
    }
    expect(before).toBeGreaterThan(0.03); expect(after).toBeLessThanOrEqual(CLOSE + 1e-6);
  });
  // Found in the forty-seventh review: an ordinary wall near a house froze the page.
  it('need little work wherever a wall and a house stand', () => {
    const place = spotIn('mountains'), g = new Ground(), slow: string[] = [], rnd = mulberry(47);
    const scenes: [Pt[], Pt[]][] = [[box(-5.4, 9.1, 6, 5), [[-5.8, 17], [-14.2, 18.2]]], [box(-5, -18.6, 6, 5), [[0.8, -20.9], [9.5, -22.3]]], [box(-5.1, 8.7, 6, 5), [[-6.9, 15.4], [-14, 8.1]]], [box(-5.1, -7.5, 6, 5), [[-0.2, -10.1], [8.3, -11.6]]]];
    for (let i = 0; i < 120; i++) { const x = -20 + rnd() * 35, z = -20 + rnd() * 35, a = rnd() * 6.28, l = 5 + rnd() * 8, cx = x + 3 + 6 * Math.cos(a * 7), cz = z + 3 + 6 * Math.sin(a * 7); scenes.push([box(x, z, 6, 5), [[cx, cz], [cx + l * Math.cos(a), cz + l * Math.sin(a)]]]); }
    for (const [house, wall] of scenes) {
      const w = new World(); w.setDoc(addWall(addWall({ ...emptyDoc(7), place }, house, true), wall, false)); g.show(place, w.roofs());
      for (const [t, m] of w.meshes) { let looks = 0; try { bend(m.v, m.i, STRIDE, (x, z) => { if (++looks > 200_000) throw new Error('enough'); return g.at(x, z); }); } catch { slow.push(`${house[0]} ${wall}: tile ${t}`); } }
    }
    expect(slow).toEqual([]);
  }, 60_000);
  it('are left as they are on level ground', () => { for (const m of bank().w.meshes.values()) expect(bend(m.v, m.i, STRIDE, () => 3)).toBeNull(); });
});
describe('the ground seen from outside', () => {
  it('is not in the way where there is none', () => {
    const p = spotIn('mountains'), g = new Ground(), far = natural(p); g.show(p, []);
    for (let a = 0; a < 6.28; a += 0.3) {
      const c = Math.cos(a), s = Math.sin(a), y = Math.max(far(30 * c, 30 * s), far(38 * c, 38 * s), 0) + 1, o = [45 * c, y + 2, 45 * s] as const, x = 30 * c, z = 30 * s, h = g.at(x, z), l = Math.hypot(x - o[0], h - o[1], z - o[2]);
      const t = g.meet(o, [(x - o[0]) / l, (h - o[1]) / l, (z - o[2]) / l])!; expect(t).toBeGreaterThan(45 - BOARD - 0.1);
    }
  });
  it('a drawing hand keeps the ground it began on', () => {
    const g = new Ground(), p = spotIn('mountains'); g.show(p, []); const still = g.still(), was = still.at(-16, -23);
    const w = new World(); w.setDoc(addWall({ ...emptyDoc(7), place: p }, box(-19, -26, 12, 10), true)); g.show(p, w.roofs());
    expect(still.at(-16, -23)).toBe(was); expect(Math.abs(g.at(-16, -23) - was)).toBeGreaterThan(0.01);
  });
});
