// The fast way to move the sides of an outline must give what the general library gives.
import C, { type Path } from 'clipper-lib';
import { expect, it } from 'vitest';
import { area, boolean, moveSides, SCALE, toPath } from '../src/core/clip.ts';
import { mulberry } from './helpers.ts';

const { ctUnion, ctIntersection } = C.ClipType;

it('moving sides by hand matches the general library, also when sides run out', () => {
  const rnd = mulberry(5), bad: string[] = [];
  let used = 0, dropped = 0;
  for (let k = 0; k < 40000; k++) {
    // A star-shaped outline, or a union of two rectangles.
    let f: number[] = [];
    if (k % 2) { const n = 3 + Math.floor(rnd() * 12); for (let i = 0; i < n; i++) { const a = ((i + rnd() * 0.8) / n) * 6.283, r = 1 + rnd() * (k % 3 ? 0.5 : 3); f.push(Math.cos(a) * r, Math.sin(a) * r); } }
    else {
      const box = (x: number, z: number, a: number, b: number, t: number) => toPath([[0, 0], [a, 0], [a, b], [0, b]].flatMap(([p, q]) => [x + p * Math.cos(t) - q * Math.sin(t), z + p * Math.sin(t) + q * Math.cos(t)]));
      const u = boolean(ctUnion, [box(0, 0, 1 + rnd() * 4, 1 + rnd() * 4, 0)], [box(rnd() * 3, rnd() * 3, 1 + rnd() * 4, 1 + rnd() * 4, rnd() * 6.283)]).filter((p) => area(p) > 0)[0];
      f = u.flatMap((p) => [p.X / SCALE, p.Y / SCALE]);
    }
    const p = toPath(f), d = (k % 5 ? -1 : 1) * (0.05 + rnd() * 0.9);
    if (area(p) < 0.1) continue;
    f = p.flatMap((q) => [q.X / SCALE, q.Y / SCALE]);
    const g = moveSides(f, d, 3, d < 0);
    if (!g) continue;
    used++; if (g.length < f.length) dropped++;
    const o = new C.ClipperOffset(3, 0.01 * SCALE), want: Path[] = [];
    o.AddPaths([p], C.JoinType.jtMiter, C.EndType.etClosedPolygon); o.Execute(want, d * SCALE);
    const sum = (q: Path[]) => q.reduce((t, r) => t + area(r), 0), both = sum(boolean(ctIntersection, [toPath(g)], want)), off = Math.max(area(toPath(g)), sum(want)) - both;
    if (off > 0.002) bad.push(`${k}: ${off.toFixed(4)} d ${d.toFixed(2)}`);
  }
  expect(used).toBeGreaterThan(10000); expect(dropped).toBeGreaterThan(2000);
  expect(bad).toEqual([]);
});
