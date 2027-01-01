import { describe, expect, it } from 'vitest';
import { addWall, emptyDoc, type Doc } from '../src/core/doc.ts';
import { WALL_HEIGHT } from '../src/core/constants.ts';
import { dragWall } from '../src/core/move.ts';
import { strokeToPath } from '../src/core/stroke.ts';
import { World } from '../src/core/world.ts';
import { distSeg, mulberry, type P } from './helpers.ts';

/** How far the surface under the tiles rises above a slope that goes up evenly from every side. The tiles lie about 0.1 m above it, so anything more sticks out. */
function above(w: World): number {
  let most = 0;
  for (const { surface: { v, i }, outline: o } of w.roofs()) for (let k = 0; k < i.length; k += 3) {
    const [a, b, c] = [i[k] * 3, i[k + 1] * 3, i[k + 2] * 3];
    if (Math.max(v[a + 1], v[b + 1], v[c + 1]) < WALL_HEIGHT + 0.095) continue;
    if (Math.abs((v[b] - v[a]) * (v[c + 2] - v[a + 2]) - (v[b + 2] - v[a + 2]) * (v[c] - v[a])) < 1e-4) continue;
    for (let p = 0; p <= 6; p++) for (let q = 0; q <= 6 - p; q++) {
      const at = (n: number) => (v[a + n] * (6 - p - q) + v[b + n] * p + v[c + n] * q) / 6, x = at(0), z = at(2);
      let d = Infinity;
      for (let e = 0; e < o.length; e += 2) { const f = (e + 2) % o.length; d = Math.min(d, distSeg(x, z, o[e], o[e + 1], o[f], o[f + 1])); }
      most = Math.max(most, at(1) - (WALL_HEIGHT + 0.09 + 5.2 * (1 - Math.exp((-d * 0.95) / 5.2))));
    }
  }
  return most;
}
const height = (d: Doc) => { const w = new World(); w.setDoc(d); expect(w.roofs().length).toBeGreaterThan(0); return above(w); };
const draw = (d: Doc, s: P[]) => { const p = strokeToPath(s, d); return p ? addWall(d, p.pts, p.closed) : d; };
/** A closed stroke round these corners, drawn by an unsteady hand. */
const shaky = (corners: P[], rnd: () => number, by: number): P[] => {
  const out: P[] = [], f = rnd() * 2 + 0.5, h = rnd() * 6;
  corners.forEach(([x, z], i) => { const [X, Z] = corners[(i + 1) % corners.length], n = Math.ceil(Math.hypot(X - x, Z - z) / 0.12); for (let k = 0; k < n; k++) out.push([x + ((X - x) * k) / n, z + ((Z - z) * k) / n]); });
  out.push(corners[0]);
  return out.map(([x, z], i) => [x + by * Math.sin(i * 0.15 * f + h), z + by * Math.cos(i * 0.13 * f + h)]);
};
const box = (rnd: () => number): P[] => { const w = 3 + rnd() * 5, h = 3 + rnd() * 5; return [[0, 0], [w, 0], [w, h], [0, h]]; };
const ell = (rnd: () => number): P[] => { const a = 2 + rnd() * 3, b = 2 + rnd() * 3; return [[0, 0], [2 * a, 0], [2 * a, b], [a, b], [a, 2 * b], [0, 2 * b]]; };

describe('whole app, twenty-second review', () => {
  it('no blade sticks out of the roof where a wall bends inwards', () => {
    expect(height(addWall(emptyDoc(7), [[0, 0], [5.68, 0], [5.68, 5.19], [5.15, 5.02], [5.12, 4.79], [0.42, 4.87], [0, 5.19]], true))).toBeLessThan(0.1);
  });
  it.each<[string, (rnd: () => number) => Doc]>([
    ['a slightly shaky house', (r) => draw(emptyDoc(7), shaky(box(r), r, 0.1))],
    ['a very shaky house', (r) => draw(emptyDoc(7), shaky(box(r), r, 0.2))],
    ['a shaky L', (r) => draw(emptyDoc(7), shaky(ell(r), r, 0.1))],
    ['a round shape with bays', (r) => { const k = 2 + Math.floor(r() * 3), h = r() * 6, R = 2.5 + r() * 2, e = r() * 0.25; return draw(emptyDoc(7), Array.from({ length: 121 }, (_, i): P => { const a = (i / 120) * 2 * Math.PI, q = R * (1 + e * Math.sin(k * a + h)); return [q * Math.cos(a), q * Math.sin(a)]; })); }],
    ['a shaky house with one side pulled', (r) => { const d = draw(emptyDoc(7), shaky(box(r), r, 0.1)); return dragWall(d, 1, r() * 12, (r() - 0.5) * 3, (r() - 0.5) * 3); }],
  ])('nor from %s', (_, make) => {
    const bad: string[] = [];
    for (let s = 1; s <= 200; s++) { const h = height(make(mulberry(s * 17 + 3))); if (h > 0.1) bad.push(`${s}: ${h.toFixed(2)}`); }
    expect(bad).toEqual([]);
  }, 120_000);
});
