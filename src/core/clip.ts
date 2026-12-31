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

/**
 * An outline (counterclockwise, flat, in metres) with every side moved out by d, or in if d < 0.
 * Null unless that is as simple as moving every corner: if a side runs out, two parts meet or a
 * corner would stick out too far. Many times faster than the general way.
 */
export function moveSides(f: number[], d: number, miter = 4): number[] | null {
  const n = f.length, m = n / 2, g: number[] = [], ux: number[] = [], uz: number[] = [];
  let convex = true;
  if (n < 6) return null;
  for (let i = 0; i < n; i += 2) { const x = f[(i + 2) % n] - f[i], z = f[(i + 3) % n] - f[i + 1], l = len(x, z); if (l < 0.005) return null; ux.push(x / l); uz.push(z / l); }
  for (let i = 0; i < m; i++) {
    const h = (i + m - 1) % m;
    if (ux[h] * uz[i] - uz[h] * ux[i] < 0) convex = false;
    const k = 1 + ux[h] * ux[i] + uz[h] * uz[i];
    // How far the corner moves is sqrt(2 / k) * d.
    if (k * miter * miter < 2 && (ux[h] * uz[i] - uz[h] * ux[i]) * d > 0 || k < 0.02) return null;
    g.push(f[2 * i] + ((uz[h] + uz[i]) * d) / k, f[2 * i + 1] - ((ux[h] + ux[i]) * d) / k);
  }
  for (let i = 0; i < n; i += 2) if ((g[(i + 2) % n] - g[i]) * ux[i / 2] + (g[(i + 3) % n] - g[i + 1]) * uz[i / 2] < 0.005) return null;
  // An outline that bulges everywhere cannot run into itself.
  if (convex) return g;
  // Nothing may come closer than d to any side: then the two outlines cannot touch, nor the new one itself.
  const D = Math.max(0, Math.abs(d) - 1e-6) ** 2;
  for (let i = 0; i < n; i += 2) for (let j = 0; j < n; j += 2) {
    const k = (j + 2) % n;
    if (distSeg2(g[i], g[i + 1], f[j], f[j + 1], f[k], f[k + 1]) < D || distSeg2(f[i], f[i + 1], g[j], g[j + 1], g[k], g[k + 1]) < D) return null;
  }
  return g;
}

export function offset(rings: Paths, delta: number, join: number, miter = 4): Paths {
  if (rings.length === 1 && join === C.JoinType.jtMiter && rings[0].length < 60 && area(rings[0]) > 0) {
    const g = moveSides(fromPath(rings[0]), delta, miter);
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
