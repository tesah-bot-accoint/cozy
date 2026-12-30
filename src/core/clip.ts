import C, { type Path, type Paths } from 'clipper-lib';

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

export function offset(rings: Paths, delta: number, join: number, miter = 4): Paths {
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
