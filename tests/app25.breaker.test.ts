import { describe, expect, it } from 'vitest';
import { addWall, emptyDoc, type Doc, type Pt } from '../src/core/doc.ts';
import { TILE_FLOATS, type Roof } from '../src/core/roof.ts';
import { strokeToPath } from '../src/core/stroke.ts';
import { World } from '../src/core/world.ts';
import { inRing, mulberry, type P } from './helpers.ts';

const roofs = (d: Doc) => { const w = new World(); w.setDoc(d); return w.roofs(); };
const draw = (d: Doc, p: P[]) => { const q = strokeToPath(p, d); return q ? addWall(d, q.pts, q.closed) : d; };
const shaky = (a: P, b: P, r: () => number): P[] => { const h = r() * 6, f = 0.5 + r(), n = 40; return Array.from({ length: n + 1 }, (_, i): P => { const e = 0.06 * Math.sin((Math.PI * i) / n); return [a[0] + ((b[0] - a[0]) * i) / n + e * Math.sin(i * 0.2 * f + h), a[1] + ((b[1] - a[1]) * i) / n + e * Math.cos(i * 0.17 * f + h)]; }); };
/** How many tiles stick up well above the roof itself. */
function proud({ surface: { v, i }, tiles }: Roof): number {
  const tris: number[][] = [];
  for (let k = 0; k < i.length; k += 3) { const t = [0, 1, 2].flatMap((q) => [v[i[k + q] * 3], v[i[k + q] * 3 + 1], v[i[k + q] * 3 + 2]]); tris.push(t); }
  const height = (x: number, z: number) => {
    let best = -Infinity;
    for (const [ax, ay, az, bx, by, bz, cx, cy, cz] of tris) {
      if (x < Math.min(ax, bx, cx) - 1e-6 || x > Math.max(ax, bx, cx) + 1e-6 || z < Math.min(az, bz, cz) - 1e-6 || z > Math.max(az, bz, cz) + 1e-6) continue;
      const d = (bz - cz) * (ax - cx) + (cx - bx) * (az - cz); if (Math.abs(d) < 1e-12) continue;
      const s = ((bz - cz) * (x - cx) + (cx - bx) * (z - cz)) / d, t = ((cz - az) * (x - cx) + (ax - cx) * (z - cz)) / d;
      if (s >= -1e-6 && t >= -1e-6 && s + t <= 1 + 1e-6) best = Math.max(best, s * ay + t * by + (1 - s - t) * cy);
    }
    return best;
  };
  let n = 0;
  for (let k = 0; k < tiles.length; k += TILE_FLOATS) {
    const [x, y, z, ux, uz, vx, vy, vz, w] = tiles.subarray(k, k + TILE_FLOATS);
    // Its four corners and its middle.
    if ([[-0.49, -0.5], [0.49, -0.5], [0.49, 0.5], [-0.49, 0.5], [0, 0]].some(([a, b]) => { const h = height(x + ux * w * a + vx * b, z + uz * w * a + vz * b); return h > -Infinity && y + vy * b - h > 0.15; })) n++;
  }
  return n;
}

/** Largest patch of roof no tile lies over, in square metres. */
function barePatch({ outline, tiles }: Roof): number {
  const C = 0.08, xs = outline.filter((_, i) => i % 2 === 0), zs = outline.filter((_, i) => i % 2), x0 = Math.min(...xs), z0 = Math.min(...zs), nx = Math.ceil((Math.max(...xs) - x0) / C), nz = Math.ceil((Math.max(...zs) - z0) / C);
  const bare = new Uint8Array(nx * nz);
  for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) if (inRing(outline, x0 + (i + 0.5) * C, z0 + (j + 0.5) * C)) bare[i * nz + j] = 1;
  for (let k = 0; k < tiles.length; k += TILE_FLOATS) {
    const [x, , z, ux, uz, vx, , vz, w] = tiles.subarray(k, k + TILE_FLOATS), n = ux * vz - uz * vx, R = Math.hypot(vx, vz) / 2 + w;
    if (Math.abs(n) < 1e-6) continue;
    for (let i = Math.max(0, Math.floor((x - R - x0) / C)); i <= Math.min(nx - 1, (x + R - x0) / C); i++) for (let j = Math.max(0, Math.floor((z - R - z0) / C)); j <= Math.min(nz - 1, (z + R - z0) / C); j++) {
      const X = x0 + (i + 0.5) * C - x, Z = z0 + (j + 0.5) * C - z, s = (X * vz - Z * vx) / n, t = (ux * Z - uz * X) / n;
      if (Math.abs(s) <= w / 2 + 0.02 && Math.abs(t) <= 0.5) bare[i * nz + j] = 0;
    }
  }
  let most = 0;
  for (let k = 0; k < bare.length; k++) if (bare[k]) {
    const todo = [k]; bare[k] = 0; let n = 0;
    while (todo.length) { const q = todo.pop()!; n++; for (const o of [q - nz, q + nz, q % nz ? q - 1 : -1, (q + 1) % nz ? q + 1 : -1]) if (bare[o]) { bare[o] = 0; todo.push(o); } }
    most = Math.max(most, n * C * C);
  }
  return most;
}

const untidy = (d: Doc) => roofs(d).filter((r) => proud(r) > 1 || barePatch(r) > 0.06).length;

describe('whole app, thirty-first review', () => {
  it('a corner that sticks out a little does not crumple the roof', () => {
    const bad: string[] = [];
    for (const out of [0.1, 0.2, 0.3, 0.4, 0.5, 0.6]) for (const wide of [0.4, 0.6, 0.8, 1, 1.4, 2]) {
      const l: Pt[] = [[0, 0], [6, 0], [6, 5 + out], [6 - wide, 5 + out], [6 - wide, 5], [0, 5]], m: Pt[] = [[0, 0], [6, 0], [6, 5], [3 + wide, 5], [3 + wide, 5 + out], [3, 5 + out], [3, 5], [0, 5]];
      for (const [name, q] of [['corner', l], ['side', m]] as const) if (untidy(addWall(emptyDoc(7), q, true))) bad.push(`${name} ${out} x ${wide}`);
    }
    expect(bad).toEqual([]);
  });
  it('houses drawn in four sloppy strokes get a tidy roof', () => {
    const bad: number[] = [];
    let n = 0;
    for (let s = 0; s < 80; s++) {
      const r = mulberry(s * 3 + 1), e = () => (r() - 0.5) * 0.5, past = () => 0.8 * r() - 0.3, K: P[] = [[-3, -2.5], [3, -2.5], [3, 2.5], [-3, 2.5]];
      let d = emptyDoc(7);
      for (let i = 0; i < 4; i++) { const a = K[i], b = K[(i + 1) % 4], ux = Math.sign(b[0] - a[0]), uz = Math.sign(b[1] - a[1]), p = past(), q = past(); d = draw(d, shaky([a[0] - ux * p + uz * e(), a[1] - uz * p + ux * e()], [b[0] + ux * q + uz * e(), b[1] + uz * q + ux * e()], r)); }
      if (!roofs(d).length) continue;
      n++; if (untidy(d)) bad.push(s);
    }
    expect(n).toBeGreaterThan(70);
    expect(bad).toEqual([]);
  });
});
