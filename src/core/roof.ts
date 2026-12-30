// A roof is a stack of ever smaller outlines. Each band between two outlines slopes up a little
// and carries a row of tiles. That works for any shape: hips, valleys and cones appear by themselves.
import earcut from 'earcut';
import type { Path } from 'clipper-lib';
import { area, boolean, ctUnion, fromPath, jtMiter, offset, SCALE, tidy, toPath } from './clip.ts';
import { WALL_HEIGHT } from './constants.ts';
import type { Pt } from './doc.ts';
import { len, rdp } from './geom.ts';
import type { Room } from './rooms.ts';

export interface Roof {
  key: string;
  outline: number[];
  /** Waterproof surface under the tiles: xyz triples and triangles. */
  surface: { v: Float32Array; i: Uint32Array };
  /** Nine numbers per tile: centre xyz, direction along the row xz, vector up the slope xyz, width. */
  tiles: Float32Array;
}
export const TILE_FLOATS = 9;
/** How far the eaves stand out, measured from the room outline (which already lies a little outside the wall). */
const OVERHANG = 0.29;
const ROW = 0.35;
const FASCIA = 0.09;
const PEAK = 5.2;
/** Height above the eaves after going d metres in. Big roofs level off gently. */
const lift = (d: number) => PEAK * (1 - Math.exp((-d * 0.95) / PEAK));

function simplify(p: Path): Path {
  const pts: Pt[] = p.map((q) => [q.X, q.Y]);
  // Start from the leftmost point so the result does not depend on where the ring happened to begin.
  let s = 0;
  for (let i = 1; i < pts.length; i++) if (pts[i][0] < pts[s][0] || (pts[i][0] === pts[s][0] && pts[i][1] < pts[s][1])) s = i;
  const r = [...pts.slice(s), ...pts.slice(0, s), pts[s]];
  let far = 0;
  for (let i = 1, d = 0; i < r.length; i++) { const e = len(r[i][0] - r[0][0], r[i][1] - r[0][1]); if (e > d) { d = e; far = i; } }
  const e = 0.02 * SCALE, a = rdp(r.slice(0, far + 1), e), b = rdp(r.slice(far), e);
  return [...a, ...b.slice(1, -1)].map(([X, Y]) => ({ X, Y }));
}

function* build(key: string, rim: Path): Generator<void, Roof> {
  const v: number[] = [], idx: number[] = [], tiles: number[] = [];
  const ring = (f: number[], y: number) => { const o = v.length / 3; for (let i = 0; i < f.length; i += 2) v.push(f[i], y, f[i + 1]); return o; };
  /** Fill between an outer ring and the rings inside it. */
  const band = (outer: number[], yo: number, inner: number[][], yi: number, up: boolean) => {
    const o = ring(outer, yo), flat = outer.slice(), holes: number[] = [];
    for (const h of inner) { holes.push(flat.length / 2); flat.push(...h); ring(h, yi); }
    const t = earcut(flat, holes.length ? holes : undefined, 2);
    for (let k = 0; k < t.length; k += 3) {
      const [a, b, c] = [t[k], t[k + 1], t[k + 2]];
      const ccw = (flat[2 * b] - flat[2 * a]) * (flat[2 * c + 1] - flat[2 * a + 1]) - (flat[2 * b + 1] - flat[2 * a + 1]) * (flat[2 * c] - flat[2 * a]) > 0;
      if (ccw === up) idx.push(o + a, o + c, o + b); else idx.push(o + a, o + b, o + c);
    }
  };
  const row = (f: number[], y: number, run: number, rise: number, last: boolean) => {
    const n = f.length, dir: number[] = [];
    for (let i = 0; i < n; i += 2) { const x = f[(i + 2) % n] - f[i], z = f[(i + 3) % n] - f[i + 1], l = len(x, z) || 1; dir.push(x / l, z / l, l); }
    // How much a side loses at a corner on its way up the slope: a hip takes some, a valley gives some.
    const lose = (i: number) => {
      const p = ((i + n / 2 - 1) % (n / 2)) * 3, q = i * 3, cross = dir[p] * dir[q + 1] - dir[p + 1] * dir[q], dot = dir[p] * dir[q] + dir[p + 1] * dir[q + 1];
      return run * Math.max(-2, Math.min(3, Math.tan(Math.atan2(cross, dot) / 2)));
    };
    for (let i = 0; i < n / 2; i++) {
      const ux = dir[i * 3], uz = dir[i * 3 + 1], l = dir[i * 3 + 2];
      if (l < 0.05) continue;
      let a = lose(i), b = lose((i + 1) % (n / 2));
      if (a + b > l) { const k = l / (a + b); a *= k; b *= k; }
      const top = l - a - b, k = Math.max(1, Math.round(l / 0.32));
      // Tiles start a little below the row and run up under the next one, unless this is the ridge.
      const lo = -0.12, hi = last ? 1 : 1.3, mid = (lo + hi) / 2, long = hi - lo;
      for (let q = 0; q < k; q++) {
        const t = (q + 0.5) / k, u0 = l * t, du = a + top * t - u0, at = u0 + du * mid;
        tiles.push(
          f[2 * i] + ux * at - uz * run * mid, y + rise * mid, f[2 * i + 1] + uz * at + ux * run * mid, ux, uz,
          (ux * du - uz * run) * long, rise * long, (uz * du + ux * run) * long, (l * (1 - 0.45) + top * 0.45) / k,
        );
      }
    }
  };
  const base = fromPath(rim), y0 = WALL_HEIGHT + FASCIA;
  band(base, WALL_HEIGHT, [], 0, false);
  const lo = ring(base, WALL_HEIGHT), hi = ring(base, y0), m = base.length / 2;
  for (let i = 0; i < m; i++) { const j = (i + 1) % m; idx.push(lo + i, hi + i, hi + j, lo + i, hi + j, lo + j); }

  const todo: { p: Path; d: number; k: number }[] = [{ p: rim, d: 0, k: 0 }];
  while (todo.length) {
    yield;
    const { p, d, k } = todo.pop()!;
    let step = ROW * (k > 12 ? 1.07 ** (k - 12) : 1);
    let inner = offset([p], -step, jtMiter, 3).map((q) => tidy(q, 0.03)).filter((q) => q.length > 2 && area(q) > 0.002);
    const last = !inner.length;
    if (last) {
      // This part ends within the next row: find the ridge.
      let round = 0;
      for (let i = 0; i < p.length; i++) { const q = p[(i + 1) % p.length]; round += len(q.X - p[i].X, q.Y - p[i].Y) / SCALE; }
      // The ridge of any strip lies between area / perimeter and twice that.
      let a = 0, b = Math.min(step, (2.1 * area(p)) / round);
      for (let i = 0; i < 4; i++) { const mid = i ? (a + b) / 2 : b * 0.72, t = offset([p], -mid, jtMiter, 3).filter((q) => area(q) > 1e-5); if (t.length) { a = mid; inner = t; } else b = mid; }
      step = a;
    }
    const f = fromPath(p), y = y0 + lift(d), y1 = y0 + lift(d + step);
    band(f, y, inner.map(fromPath), y1, true);
    if (step > 0.05) row(f, y, step, y1 - y, last);
    for (const q of inner) if (last) band(fromPath(q), y1, [], 0, true); else todo.push({ p: q, d: d + step, k: k + 1 });
  }
  return { key, outline: base, surface: { v: new Float32Array(v), i: new Uint32Array(idx) }, tiles: new Float32Array(tiles) };
}

export class Roofs {
  private rims = new Map<Room, { p: Path; x0: number; x1: number; z0: number; z1: number }>();
  private groups = new Map<string, Roof[]>();

  /** Rooms whose eaves would touch share one roof. */
  *update(rooms: Room[]): Generator<void, readonly Roof[]> {
    const rims = new Map<Room, { p: Path; x0: number; x1: number; z0: number; z1: number }>();
    for (const r of rooms) {
      let e = this.rims.get(r);
      if (!e) {
        const p = offset([toPath(r.outline)], OVERHANG, jtMiter, 2).sort((a, b) => area(b) - area(a))[0];
        e = { p, x0: Infinity, x1: -Infinity, z0: Infinity, z1: -Infinity };
        for (const q of p) { e.x0 = Math.min(e.x0, q.X); e.x1 = Math.max(e.x1, q.X); e.z0 = Math.min(e.z0, q.Y); e.z1 = Math.max(e.z1, q.Y); }
      }
      rims.set(r, e);
    }
    this.rims = rims;
    const list = [...rims], up = list.map((_, i) => i), root = (i: number): number => (up[i] === i ? i : (up[i] = root(up[i])));
    for (let i = 0; i < list.length; i++) for (let j = 0; j < i; j++) {
      const a = list[i][1], b = list[j][1];
      if (a.x0 <= b.x1 && b.x0 <= a.x1 && a.z0 <= b.z1 && b.z0 <= a.z1) up[root(i)] = root(j);
    }
    const sets = new Map<number, number[]>();
    list.forEach((_, i) => { const r = root(i); let s = sets.get(r); if (!s) sets.set(r, (s = [])); s.push(i); });
    const groups = new Map<string, Roof[]>(), out: Roof[] = [];
    for (const s of sets.values()) {
      const key = s.map((i) => list[i][0].id).sort((a, b) => a - b).join('+');
      let roofs = this.groups.get(key);
      if (!roofs) {
        // A stable order, whatever order the rooms were found in.
        const paths = s.map((i) => list[i][1].p).sort((a, b) => a.length - b.length || a[0].X - b[0].X || a[0].Y - b[0].Y);
        const merged = paths.length > 1 ? boolean(ctUnion, paths, []) : paths;
        roofs = [];
        yield;
        for (const p of merged) if (area(p) > 0) roofs.push(yield* build(`${key}#${roofs.length}`, simplify(p)));
        this.groups.set(key, roofs);
      }
      groups.set(key, roofs); out.push(...roofs);
    }
    this.groups = groups;
    return out;
  }
}
