// Windows and doors. The doc only stores where on a wall they sit; everything else follows from that.
import { COURSE_Y, HALF } from './constants.ts';
import type { Doc, OpeningKind, OpeningRef, Wall } from './doc.ts';
import { len } from './geom.ts';

/** Width, and the courses it takes out (c1 is the first one above it). Whole courses, so no stone needs a level cut. */
export const SHAPES: Record<OpeningKind, { width: number; c0: number; c1: number }> = {
  door: { width: 1.1, c0: 0, c1: 5 },
  window: { width: 0.95, c0: 2, c1: 4 },
};
/** Stone left standing between an opening and the next thing. */
const PIER = 0.3;

export interface Opening {
  id: number; kind: OpeningKind; wall: number; s: number;
  /** Centre in plan and direction along the wall. */
  x: number; z: number; tx: number; tz: number;
  width: number; y0: number; y1: number; c0: number; c1: number;
  /** How far the wall's faces lie from the centre here. Nothing beyond that is cut. */
  depth: number;
}

interface Track { at: number[]; total: number; x0: number; x1: number; z0: number; z1: number }
const tracks = new WeakMap<Wall, Track>();
function track(w: Wall): Track {
  let t = tracks.get(w);
  if (t) return t;
  t = { at: [0], total: 0, x0: Infinity, x1: -Infinity, z0: Infinity, z1: -Infinity };
  const n = w.pts.length;
  for (let i = 0; i < n; i++) {
    const [x, z] = w.pts[i], [a, b] = w.pts[(i + 1) % n];
    t.x0 = Math.min(t.x0, x); t.x1 = Math.max(t.x1, x); t.z0 = Math.min(t.z0, z); t.z1 = Math.max(t.z1, z);
    if (i < n - 1 || w.closed) t.at.push(t.at[i] + len(a - x, b - z));
  }
  t.total = t.at[t.at.length - 1];
  tracks.set(w, t);
  return t;
}
export const wallLength = (w: Wall) => track(w).total;

/** The point at arc length s. */
export function pointAt(w: Wall, s: number): [number, number] {
  const { at, total } = track(w), n = w.pts.length;
  s = w.closed ? ((s % total) + total) % total : Math.max(0, Math.min(total, s));
  let lo = 0, hi = at.length - 1;
  while (hi - lo > 1) { const m = (lo + hi) >> 1; if (at[m] <= s) lo = m; else hi = m; }
  const [ax, az] = w.pts[lo], [bx, bz] = w.pts[(lo + 1) % n], t = (s - at[lo]) / (at[lo + 1] - at[lo] || 1);
  return [ax + (bx - ax) * t, az + (bz - az) * t];
}

/** Walks along a wall: position and direction near the last place asked for, without searching again. */
export class Cursor {
  x = 0; z = 0; tx = 0; tz = 0;
  private i = 0;
  private t: Track;
  private w: Wall;
  constructor(w: Wall) { this.w = w; this.t = track(w); }
  set(s: number): boolean {
    const { at, total } = this.t, { pts, closed } = this.w, last = at.length - 2;
    s = closed ? ((s % total) + total) % total : Math.max(0, Math.min(total, s));
    let i = this.i;
    while (i < last && at[i + 1] <= s) i++;
    while (i > 0 && at[i] > s) i--;
    this.i = i;
    const a = pts[i], b = pts[(i + 1) % pts.length], l = at[i + 1] - at[i];
    if (!l) return false;
    this.tx = (b[0] - a[0]) / l; this.tz = (b[1] - a[1]) / l;
    this.x = a[0] + this.tx * (s - at[i]); this.z = a[1] + this.tz * (s - at[i]);
    return true;
  }
}

/** Distance between two segments (they are never long and parallel by accident here, so ends and crossings suffice). */
function gap(ax: number, az: number, bx: number, bz: number, cx: number, cz: number, dx: number, dz: number): number {
  const side = (px: number, pz: number, qx: number, qz: number, x: number, z: number) => (qx - px) * (z - pz) - (qz - pz) * (x - px);
  if (side(ax, az, bx, bz, cx, cz) * side(ax, az, bx, bz, dx, dz) < 0 && side(cx, cz, dx, dz, ax, az) * side(cx, cz, dx, dz, bx, bz) < 0) return 0;
  const to = (x: number, z: number, px: number, pz: number, qx: number, qz: number) => {
    const ux = qx - px, uz = qz - pz, l = ux * ux + uz * uz, t = l ? Math.max(0, Math.min(1, ((x - px) * ux + (z - pz) * uz) / l)) : 0;
    return len(x - px - ux * t, z - pz - uz * t);
  };
  return Math.min(to(cx, cz, ax, az, bx, bz), to(dx, dz, ax, az, bx, bz), to(ax, az, cx, cz, dx, dz), to(bx, bz, cx, cz, dx, dz));
}

/** The opening at this place, or null if it would hit a corner, an end, or another wall. */
function fit(doc: Doc, w: Wall, s: number, kind: OpeningKind, id: number): Opening | null {
  const { width, c0, c1 } = SHAPES[kind], half = width / 2, { total } = track(w);
  if (w.closed ? total < width + 2 * PIER + 1 : s < half + PIER || s > total - half - PIER) return null;
  if (w.closed) s = ((s % total) + total) % total;
  const a = pointAt(w, s - half), b = pointAt(w, s + half), l = len(b[0] - a[0], b[1] - a[1]);
  if (l < width * 0.9) return null;
  const tx = (b[0] - a[0]) / l, tz = (b[1] - a[1]) / l, m = pointAt(w, s);
  const cx = (a[0] + b[0]) / 2, cz = (a[1] + b[1]) / 2, bulge = -(m[0] - cx) * tz + (m[1] - cz) * tx;
  const x = cx - (tz * bulge) / 2, z = cz + (tx * bulge) / 2;
  const place = (at: number): [number, number] => { const [px, pz] = pointAt(w, at); return [(px - x) * tx + (pz - z) * tz, -(px - x) * tz + (pz - z) * tx]; };
  let bend = 0;
  for (let k = -5; k <= 5; k++) bend = Math.max(bend, Math.abs(place(s + (k * half) / 5)[1]));
  // Corners between those samples count too.
  const { at } = track(w);
  for (let k = 0; k < at.length; k++) { const e = apart(w, at[k], s); if (e < half) bend = Math.max(bend, Math.abs(place(at[k])[1])); }
  for (const e of [-half, half]) if (w.closed || (s + e >= 0 && s + e <= total)) bend = Math.max(bend, Math.abs(place(s + e)[1]));
  if (bend > 0.13) return null;
  // Where the wall turns, its face lies a little further out than half its thickness.
  let depth = HALF * 1.03 + bend + 0.008;
  // In a tight curve the wall stands askew at the edges of the hole, and its inner face lies further back there.
  for (let k = 0; k < at.length - 1; k++) for (const shift of w.closed ? [-total, 0, total] : [0]) {
    const from = Math.max(at[k] + shift, s - half - 0.3), to = Math.min(at[k + 1] + shift, s + half + 0.3);
    if (to - from < 1e-6) continue;
    const [u0, v0] = place(from + 1e-7), [u1, v1] = place(to - 1e-7), e = len(u1 - u0, v1 - v0);
    for (const side of [HALF, -HALF]) {
      const du = (-(v1 - v0) / e) * side, dv = ((u1 - u0) / e) * side, a = u0 + du, b = u1 + du;
      if (Math.max(a, b) < -half || Math.min(a, b) > half) continue;
      for (const q of [a, b]) { const c = Math.max(-half, Math.min(half, q)); depth = Math.max(depth, Math.abs(v0 + dv + (Math.abs(b - a) > 1e-9 ? ((c - a) / (b - a)) * (v1 - v0) : 0)) + 0.003); }
    }
  }
  // Just beyond the edges the wall may bend away, but not back in front of the hole.
  const near = half + 0.7;
  for (let d = half; d < near; d += 0.1) for (const e of [d, -d]) {
    if (!w.closed && (s + e < 0 || s + e > total)) continue;
    const [u, v] = place(s + e);
    if (u * Math.sign(e) < half - 0.03 || (Math.abs(v) > 0.2 && u * Math.sign(e) < half + HALF + 0.03)) return null;
  }
  const ax = x - tx * half, az = z - tz * half, bx = x + tx * half, bz = z + tz * half, R = depth + HALF + 0.005;
  for (const o of doc.walls) {
    const t = track(o);
    if (t.x0 > x + half + R || t.x1 < x - half - R || t.z0 > z + half + R || t.z1 < z - half - R) continue;
    const n = o.pts.length;
    for (let i = 0; i < t.at.length - 1; i++) {
      let [px, pz] = o.pts[i], [qx, qz] = o.pts[(i + 1) % n];
      if (o === w) {
        // Leave out the stretch around the opening itself.
        const from = t.at[i], to = t.at[i + 1];
        for (const shift of w.closed ? [-total, 0, total] : [0]) {
          const lo = s - near + shift, hi = s + near + shift;
          if (to <= lo || from >= hi) continue;
          const bits: [number, number][] = [];
          if (from < lo) bits.push([from, lo]);
          if (to > hi) bits.push([hi, to]);
          for (const [f, g] of bits) { const u = pointAt(w, f + 1e-7), v = pointAt(w, g - 1e-7); if (gap(ax, az, bx, bz, u[0], u[1], v[0], v[1]) < R) return null; }
          px = NaN;
          break;
        }
        if (Number.isNaN(px)) continue;
      }
      if (gap(ax, az, bx, bz, px, pz, qx, qz) < R) return null;
    }
  }
  return { id, kind, wall: w.id, s, x, z, tx, tz, width, y0: COURSE_Y[c0], y1: COURSE_Y[c1], c0, c1, depth };
}

const apart = (w: Wall, a: number, b: number) => { const d = Math.abs(a - b), t = track(w).total; return w.closed ? Math.min(d, t - d) : d; };

/** All openings that have room right now. Others stay in the doc, bricked up, until there is room again. */
export function openOpenings(doc: Doc): Opening[] {
  if (!doc.openings.length) return [];
  // Only openings near a wall that came or went since last time are fitted again.
  const now = new Set(doc.walls), changed: Track[] = [], fits = new Map<OpeningRef, Fit>();
  for (const w of doc.walls) if (!memo.walls.has(w)) changed.push(track(w));
  for (const w of memo.walls) if (!now.has(w)) changed.push(track(w));
  const fitted = (r: OpeningRef, w: Wall): Opening | null => {
    let f = memo.fits.get(r);
    if (!f || f.wall !== w || changed.some((t) => t.x0 < f!.x + 1.3 && t.x1 > f!.x - 1.3 && t.z0 < f!.z + 1.3 && t.z1 > f!.z - 1.3)) {
      const [x, z] = pointAt(w, r.s);
      f = { wall: w, x, z, open: fit(doc, w, r.s, r.kind, r.id) };
    }
    fits.set(r, f);
    return f.open;
  };
  const walls = new Map(doc.walls.map((w) => [w.id, w])), out: Opening[] = [], on = new Map<number, Opening[]>();
  for (const r of doc.openings) {
    const w = walls.get(r.wall), mates = on.get(r.wall) ?? [];
    const o = w && fitted(r, w);
    if (!o || mates.some((q) => tooClose(w, q, r))) continue;
    out.push(o); mates.push(o); on.set(r.wall, mates);
  }
  memo.walls = now; memo.fits = fits;
  return out;
}
interface Fit { wall: Wall; x: number; z: number; open: Opening | null }
const memo = { walls: new Set<Wall>(), fits: new Map<OpeningRef, Fit>() };
/** Do two openings in this wall leave too little stone between them? */
export const tooClose = (w: Wall, a: OpeningRef | Opening, b: OpeningRef | Opening) => apart(w, a.s, b.s) < (SHAPES[a.kind].width + SHAPES[b.kind].width) / 2 + PIER - 1e-6;

/** The closest place to s on this wall where an opening fits, or null. */
export function findRoom(doc: Doc, wall: number, s: number, kind: OpeningKind, id = doc.nextId): OpeningRef | null {
  const w = doc.walls.find((q) => q.id === wall);
  if (!w || !Number.isFinite(s)) return null;
  const mates = openOpenings(doc).filter((o) => o.wall === wall), { width } = SHAPES[kind];
  for (let d = 0; d <= 1.6; d += 0.05) for (const at of d ? [s + d, s - d] : [s]) {
    // Round first: what is checked must be exactly what is stored.
    const total = track(w).total, e = Math.round((w.closed ? ((at % total) + total) % total : at) * 1000) / 1000 + 0;
    if (mates.some((o) => apart(w, o.s, e) < (o.width + width) / 2 + PIER - 1e-6)) continue;
    const o = fit(doc, w, e, kind, id);
    if (o) return { id, wall, s: e, kind };
  }
  return null;
}
