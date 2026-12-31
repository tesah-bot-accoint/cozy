import C, { type Path, type Paths } from 'clipper-lib';
import { distSeg2, len } from './geom.ts';

/** Clipper works on integers; one unit is 10 micrometres. */
export const SCALE = 1e5;

export const toPath = (f: ArrayLike<number>): Path => {
  const out: Path = [];
  for (let i = 0; i < f.length; i += 2) out.push({ X: Math.round(f[i] * SCALE), Y: Math.round(f[i + 1] * SCALE) });
  return out;
};
export const fromPath = (p: Path): number[] => {
  const out: number[] = [];
  for (const q of p) out.push(q.X / SCALE, q.Y / SCALE);
  return out;
};

export function boolean(op: number, a: Paths, b: Paths): Paths {
  const c = new C.Clipper(), out: Paths = [];
  c.AddPaths(a, C.PolyType.ptSubject, true);
  if (b.length) c.AddPaths(b, C.PolyType.ptClip, true);
  c.Execute(op, out, C.PolyFillType.pftNonZero, C.PolyFillType.pftNonZero);
  return out;
}

export interface Region { outer: Path; holes: Paths }
export function regions(op: number, a: Paths, b: Paths): Region[] {
  const c = new C.Clipper(), tree = new C.PolyTree();
  c.AddPaths(a, C.PolyType.ptSubject, true);
  if (b.length) c.AddPaths(b, C.PolyType.ptClip, true);
  c.Execute(op, tree, C.PolyFillType.pftNonZero, C.PolyFillType.pftNonZero);
  return C.JS.PolyTreeToExPolygons(tree);
}

/** Union of round-ended strips around open lines. */
export function buffer(lines: Paths, radius: number, precision: number): Paths {
  const o = new C.ClipperOffset(2, precision * SCALE), out: Paths = [];
  o.AddPaths(lines, C.JoinType.jtRound, C.EndType.etOpenRound);
  o.Execute(out, radius * SCALE);
  return out;
}

/** Do these two sides cross? */
function crosses(f: number[], a: number, b: number, g: number[], c: number, d: number): boolean {
  const side = (px: number, pz: number, qx: number, qz: number, x: number, z: number) => (qx - px) * (z - pz) - (qz - pz) * (x - px);
  return side(f[a], f[a + 1], f[b], f[b + 1], g[c], g[c + 1]) * side(f[a], f[a + 1], f[b], f[b + 1], g[d], g[d + 1]) < 0
    && side(g[c], g[c + 1], g[d], g[d + 1], f[a], f[a + 1]) * side(g[c], g[c + 1], g[d], g[d + 1], f[b], f[b + 1]) < 0;
}

/**
 * An outline (counterclockwise, flat, in metres) with every side moved out by d, or in if d < 0.
 * Null unless that is as simple as moving every corner: if two parts meet, a corner would stick
 * out too far or a side runs out. With `drop` sides may run out (only when moving in). Many times faster than the general way.
 */
export function moveSides(f: number[], d: number, miter = 4, drop = false): number[] | null {
  const n = f.length, sign = Math.sign(d);
  if (n < 6) return null;
  let g = f, ux: number[] = [], uz: number[] = [], convex = true;
  for (let i = 0; i < n; i += 2) { const x = f[(i + 2) % n] - f[i], z = f[(i + 3) % n] - f[i + 1], l = len(x, z); if (l < 0.005) return null; ux.push(x / l); uz.push(z / l); }
  for (let left = Math.abs(d), first = true; ; first = false) {
    const m = ux.length, vx: number[] = [], vz: number[] = [];
    if (m < 3) return null;
    for (let i = 0; i < m; i++) {
      const h = (i + m - 1) % m, turn = ux[h] * uz[i] - uz[h] * ux[i], k = 1 + ux[h] * ux[i] + uz[h] * uz[i];
      if (first && turn < 0) convex = false;
      // How far the corner moves is sqrt(2 / k) * d.
      if (k * miter * miter < 2 && turn * d > 0 || k < 0.02) return null;
      vx.push(((uz[h] + uz[i]) * sign) / k); vz.push((-(ux[h] + ux[i]) * sign) / k);
    }
    // How far until the first side runs out?
    let go = left;
    for (let i = 0; i < m; i++) {
      const j = (i + 1) % m, l = (g[2 * j] - g[2 * i]) * ux[i] + (g[2 * j + 1] - g[2 * i + 1]) * uz[i], v = (vx[j] - vx[i]) * ux[i] + (vz[j] - vz[i]) * uz[i];
      if (l + v * left < 0.005) { if (!drop) return null; if (l + v * go < 0) go = Math.max(0, -l / v); }
    }
    const t: number[] = [];
    for (let i = 0; i < m; i++) t.push(g[2 * i] + vx[i] * go, g[2 * i + 1] + vz[i] * go);
    left -= go;
    if (left < 1e-9) { g = t; break; }
    // Drop the sides that are used up and go on with the rest.
    const x: number[] = [], z: number[] = [];
    g = [];
    for (let i = 0; i < m; i++) {
      const j = (i + 1) % m;
      if ((t[2 * j] - t[2 * i]) * ux[i] + (t[2 * j + 1] - t[2 * i + 1]) * uz[i] < 1e-7) continue;
      g.push(t[2 * i], t[2 * i + 1]); x.push(ux[i]); z.push(uz[i]);
    }
    if (x.length === m) return null;
    ux = x; uz = z;
  }
  // An outline that bulges everywhere cannot run into itself.
  if (convex) return g;
  // Nothing may come closer than d to any side: then the two outlines cannot touch, nor the new one itself.
  const D = Math.max(0, Math.abs(d) - 1e-6) ** 2, o = g.length;
  for (let i = 0; i < o; i += 2) {
    const h = (i + 2) % o;
    for (let j = 0; j < n; j += 2) {
      const k = (j + 2) % n;
      // A sharp tip can also jump right through a side and end up far beyond it.
      if (crosses(f, j, k, g, i, h) || distSeg2(g[i], g[i + 1], f[j], f[j + 1], f[k], f[k + 1]) < D || distSeg2(f[j], f[j + 1], g[i], g[i + 1], g[h], g[h + 1]) < D) return null;
    }
    for (let j = i + 4; j < o; j += 2) if (crosses(g, j, (j + 2) % o, g, i, h)) return null;
  }
  return g;
}

export function offset(rings: Paths, delta: number, join: number, miter = 4): Paths {
  if (rings.length === 1 && join === C.JoinType.jtMiter && rings[0].length < 60 && area(rings[0]) > 0) {
    const g = moveSides(fromPath(rings[0]), delta, miter, delta < 0);
    if (g) return [toPath(g)];
  }
  const o = new C.ClipperOffset(miter, 0.01 * SCALE), out: Paths = [];
  o.AddPaths(rings, join, C.EndType.etClosedPolygon);
  o.Execute(out, delta * SCALE);
  return out;
}
export const { ctUnion, ctDifference, ctIntersection } = C.ClipType;
export const { jtRound, jtMiter, jtSquare } = C.JoinType;
export const area = (p: Path) => C.Clipper.Area(p) / (SCALE * SCALE);
/** Drop points that hardly matter; d in metres. */
export const tidy = (p: Path, d: number): Path => C.Clipper.CleanPolygon(p, d * SCALE);
/** Is the point (in metres) inside this ring? */
export function inPath(p: Path, x: number, z: number): boolean {
  x *= SCALE; z *= SCALE;
  let c = false;
  for (let i = 0, j = p.length - 1; i < p.length; j = i++) if (p[i].Y > z !== p[j].Y > z && x < ((p[j].X - p[i].X) * (z - p[i].Y)) / (p[j].Y - p[i].Y) + p[i].X) c = !c;
  return c;
}
/** The smallest ring around a point, among those turning the wanted way. */
export function ringAround(rings: Paths, sign: 1 | -1, minArea: number, x: number, z: number): Path | null {
  let best: Path | null = null, size = Infinity;
  for (const p of rings) { const a = area(p) * sign; if (a > minArea && a < size && inPath(p, x, z)) { size = a; best = p; } }
  return best;
}
