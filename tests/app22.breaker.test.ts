import { describe, expect, it } from 'vitest';
import { HALF } from '../src/core/constants.ts';
import { addWall, emptyDoc, type Doc, type Pt } from '../src/core/doc.ts';
import { strokeToPath } from '../src/core/stroke.ts';
import { World } from '../src/core/world.ts';
import { distToWalls, inRing, mulberry, type P } from './helpers.ts';

/** How much of the top of the walls no roof covers, in square metres, or -1 without any roof. */
function bare(d: Doc): number {
  const w = new World(), step = 0.04;
  w.setDoc(d);
  const roofs = w.roofs(), x = d.walls.flatMap((q) => q.pts.map((p) => p[0])), z = d.walls.flatMap((q) => q.pts.map((p) => p[1]));
  if (!roofs.length) return -1;
  let n = 0;
  for (let a = Math.min(...x) - 0.3; a < Math.max(...x) + 0.3; a += step) for (let b = Math.min(...z) - 0.3; b < Math.max(...z) + 0.3; b += step) if (distToWalls(d, a, b) < HALF - 0.01 && !roofs.some((r) => inRing(r.outline, a, b))) n++;
  return n * step * step;
}
const loop = (pts: Pt[]) => addWall(emptyDoc(7), pts, true);

describe('whole app, twenty-eighth review', () => {
  it('a roof reaches into a very sharp corner whose sides bend a little', () => {
    for (const pts of [
      [[1.6, -5.744], [1.461, -5.288], [1.321, -4.586], [0.899, -2.99], [0.761, -2.166], [0.678, -1.819], [0.482, -1.257], [0.184, -0.612], [-0.001, -0.052], [2.923, -5.156]],
      [[4.905, -4.802], [0.807, 1.97], [1.315, 1.921], [1.477, 1.86], [1.576, 1.774], [1.974, 0.918], [2.185, 0.374], [2.718, -0.631], [3.111, -1.594], [3.532, -2.404], [3.762, -2.798], [4.041, -3.433], [4.277, -3.846]],
      [[-4.75, -0.531], [-4.617, -0.421], [-4.528, -0.383], [-4.314, -0.34], [-1.819, -0.238], [-1.23, -0.177], [-0.408, -0.051], [-0.051, -0.026], [-4.624, -1.164], [-4.642, -0.943]],
    ] as Pt[][]) expect(bare(loop(pts))).toBeLessThan(0.005);
  });
  it('so do the roofs of thin triangles drawn by a shaky hand', () => {
    const bad: string[] = [];
    let roofs = 0;
    for (let s = 0; s < 400; s++) {
      const r = mulberry(s + 600), a = ((9 + 21 * r()) * Math.PI) / 180, L = 4 + 3 * r(), t = r() * 6.28, f = 0.5 + r() * 2, h = r() * 6, c: P[] = [[0, 0], [L, 0], [L * Math.cos(a), L * Math.sin(a)], [0, 0]], p: P[] = [];
      for (let i = 1; i < 4; i++) for (let k = 0; k <= 40; k++) { const x = c[i - 1][0] + ((c[i][0] - c[i - 1][0]) * k) / 40, z = c[i - 1][1] + ((c[i][1] - c[i - 1][1]) * k) / 40, u = p.length; p.push([x * Math.cos(t) - z * Math.sin(t) + 0.07 * Math.sin(u * 0.11 * f + h), x * Math.sin(t) + z * Math.cos(t) + 0.07 * Math.cos(u * 0.13 * f + h)]); }
      const q = strokeToPath(p, emptyDoc(7));
      if (!q?.closed) continue;
      const b = bare(addWall(emptyDoc(7), q.pts, true));
      if (b >= 0) roofs++;
      if (b > 0.005) bad.push(`${s}: ${b.toFixed(2)}`);
    }
    expect(roofs).toBeGreaterThan(200); expect(bad).toEqual([]);
  }, 120_000);
  it('a V closed off by a house is covered to its tip', () => {
    const bad: string[] = [];
    for (let s = 0; s < 120; s++) {
      const r = mulberry(s + 90), a = 0.18 + 0.3 * r(), L = 3 + 2 * r(), b = 0.1 * (r() - 0.5), v: Pt[] = [[-1, -L * Math.sin(a / 2) * 1.2], [-L / 2, -L * Math.sin(a / 2) * 0.55 + b], [-L, 0], [-L / 2, L * Math.sin(a / 2) * 0.55 + b], [-1, L * Math.sin(a / 2) * 1.2]];
      const d = addWall(addWall(emptyDoc(7), [[-1, -3], [3, -3], [3, 3], [-1, 3]], true), v, false), e = bare(d);
      if (e > 0.005) bad.push(`${s}: ${e.toFixed(2)}`);
    }
    expect(bad).toEqual([]);
  }, 120_000);
});
