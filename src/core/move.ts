// Pulling on a wall: corners stay corners, straight sides slide, curves bend softly.
import { WORLD_RADIUS } from './constants.ts';
import type { Doc, Pt, Wall } from './doc.ts';
import { len, nearestOnPath, pathLength } from './geom.ts';

/** Ends closer than this to another wall count as joined to it. */
const JOINED = 0.06;
const GRAB_CORNER = 0.5;

const round = (v: number) => Math.round(v * 1000) / 1000;
function inside(x: number, z: number): Pt {
  const r = len(x, z), k = r > WORLD_RADIUS ? WORLD_RADIUS / r : 1;
  return [round(x * k), round(z * k)];
}

/** How much each point of the wall follows a pull at arc length s (0 to 1). */
function weights(w: Wall, s: number): number[] {
  const n = w.pts.length, at: number[] = [0];
  for (let i = 1; i < n; i++) at.push(at[i - 1] + len(w.pts[i][0] - w.pts[i - 1][0], w.pts[i][1] - w.pts[i - 1][1]));
  const total = pathLength(w.pts, w.closed);
  const dist = (a: number, b: number) => { const d = Math.abs(a - b); return w.closed ? Math.min(d, total - d) : d; };
  // The grabbed stretch: one corner or end when close to it, otherwise the segment under the pointer.
  let i = 0;
  while (i < n - 1 && at[i + 1] <= s) i++;
  const from = w.closed ? i : Math.min(i, n - 2), j = (from + 1) % n;
  const span = j === 0 ? total - at[from] : at[j] - at[from];
  let held = [from, j];
  if (span > 2 * GRAB_CORNER) {
    if (dist(s, at[from]) < GRAB_CORNER) held = [from]; else if (dist(s, at[j]) < GRAB_CORNER) held = [j];
  }
  const reach = Math.max(1.4, Math.min(5, total * 0.22));
  return at.map((a, k) => {
    if (held.includes(k)) return 1;
    const d = Math.min(...held.map((h) => dist(a, at[h])));
    // Only finely sampled (curved) stretches bend; the far end of a long straight side stays put.
    const prev = at[(k + n - 1) % n], next = at[(k + 1) % n];
    const long = Math.min(dist(a, prev) || Infinity, dist(a, next) || Infinity) > 1;
    if (long || d >= reach) return 0;
    const t = 1 - d / reach;
    return t * t * (3 - 2 * t);
  });
}

function moved(w: Wall, k: number[], dx: number, dz: number): Pt[] {
  return w.pts.map(([x, z], i) => (k[i] ? inside(x + dx * k[i], z + dz * k[i]) : [x, z]));
}

/** Pull wall `id` at arc length s by (dx, dz). Walls joined to it follow. */
export function dragWall(doc: Doc, id: number, s: number, dx: number, dz: number): Doc {
  const w = doc.walls.find((q) => q.id === id);
  if (!w || !Number.isFinite(dx) || !Number.isFinite(dz) || (!dx && !dz)) return doc;
  const k = weights(w, s), pts = moved(w, k, dx, dz), changed = new Map<number, Pt[]>([[id, pts]]);
  const follow = (p: Pt): Pt | null => {
    const q = nearestOnPath(w.pts, w.closed, p[0], p[1]);
    if (q.d > JOINED) return null;
    let i = 0, a = 0;
    const n = w.pts.length;
    for (; i < n; i++) {
      const b = w.pts[(i + 1) % n], l = len(b[0] - w.pts[i][0], b[1] - w.pts[i][1]);
      if (q.s <= a + l + 1e-9 || i === (w.closed ? n - 1 : n - 2)) {
        const t = l ? Math.max(0, Math.min(1, (q.s - a) / l)) : 0, u = pts[i], v = pts[(i + 1) % n];
        return [round(u[0] + (v[0] - u[0]) * t), round(u[1] + (v[1] - u[1]) * t)];
      }
      a += l;
    }
    return null;
  };
  // Other walls whose ends sit on this one come along.
  for (const o of doc.walls) {
    if (o.id === id || o.closed) continue;
    const last = o.pts.length - 1, a = follow(o.pts[0]), b = follow(o.pts[last]);
    if (!a && !b) continue;
    const e = o.pts.map((p) => [p[0], p[1]] as Pt);
    // The rest of a curved neighbour eases towards its moved end.
    const ease = (end: number, to: Pt) => {
      const u = to[0] - o.pts[end][0], v = to[1] - o.pts[end][1];
      if (!u && !v) return;
      const g = weights(o, end ? pathLength(o.pts) : 0);
      for (let i = 0; i <= last; i++) if (g[i]) { const q = inside(e[i][0] + u * g[i], e[i][1] + v * g[i]); e[i] = q; }
      e[end] = to;
    };
    if (a) ease(0, a);
    if (b) ease(last, b);
    if (a) e[0] = a;
    changed.set(o.id, e);
  }
  // Its own ends stay on the walls they lean against.
  if (!w.closed) for (const end of [0, pts.length - 1]) {
    const p = w.pts[end];
    for (const o of doc.walls) {
      if (o.id === id || changed.has(o.id)) continue;
      const q = nearestOnPath(o.pts, o.closed, p[0], p[1]);
      if (q.d > JOINED) continue;
      const t = nearestOnPath(o.pts, o.closed, pts[end][0], pts[end][1]);
      pts[end] = [round(t.x), round(t.z)];
      break;
    }
  }
  let ok = true;
  const walls = doc.walls.map((o) => {
    const p = changed.get(o.id);
    if (!p) return o;
    const tidy: Pt[] = [];
    for (const q of p) { const l = tidy[tidy.length - 1]; if (!l || len(q[0] - l[0], q[1] - l[1]) > 0.04) tidy.push(q); }
    if (tidy.length < (o.closed ? 3 : 2) || pathLength(tidy, o.closed) < 0.4) { ok = false; return o; }
    return { ...o, pts: tidy };
  });
  if (!ok) return doc;
  // Windows and doors keep their place on the side they are in.
  const openings = doc.openings.map((o) => {
    const p = changed.get(o.wall), i = p ? doc.walls.findIndex((q) => q.id === o.wall) : -1;
    if (!p || walls[i] === doc.walls[i]) return o;
    const old = doc.walls[i], n = old.pts.length;
    let k = 0, at = 0, l = 0;
    for (; k < n; k++) {
      const a = old.pts[k], b = old.pts[(k + 1) % n];
      l = len(b[0] - a[0], b[1] - a[1]);
      if (o.s <= at + l || k === (old.closed ? n - 1 : n - 2)) break;
      at += l;
    }
    const t = l ? Math.max(0, Math.min(1, (o.s - at) / l)) : 0, a = p[k], b = p[(k + 1) % n];
    const q = nearestOnPath(walls[i].pts, old.closed, a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t);
    return Math.abs(q.s - o.s) < 5e-4 ? o : { ...o, s: Math.round(q.s * 1000) / 1000 };
  });
  return { ...doc, walls, openings };
}
