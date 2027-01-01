// Pulling on a wall: corners stay corners, straight sides slide, curves bend softly.
import { HALF, WORLD_RADIUS } from './constants.ts';
import type { Doc, Pt, Wall } from './doc.ts';
import { len, nearestOnPath, pathLength } from './geom.ts';
import { findRoom, openOpenings } from './openings.ts';

/** Ends closer than this to another wall count as joined to it. */
const JOINED = 0.06;
/** An end that points at another wall and stops this close to its middle touches it with its body, which closes a room. */
const LEAN = 2 * HALF + 0.14;
const GRAB_CORNER = 0.5;

/** To the millimetre. The + 0 turns minus zero, which a save cannot keep, into zero. */
const round = (v: number) => Math.round(v * 1000) / 1000 + 0;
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

/** A wall that crosses another and ends within this distance of it counts as joined to it. */
const TAIL = 1.5;
/** Further along, such crossings give way a little, so that a pull fades out instead of running through a whole town. */
const GIVE = 0.3;

function close(a: Wall, b: Wall): boolean {
  const box = (w: Wall) => { let q = boxes.get(w); if (!q) { const x = w.pts.map((p) => p[0]), z = w.pts.map((p) => p[1]); boxes.set(w, (q = [Math.min(...x), Math.max(...x), Math.min(...z), Math.max(...z)])); } return q; };
  const p = box(a), q = box(b);
  return p[0] <= q[1] + LEAN && q[0] <= p[1] + LEAN && p[2] <= q[3] + LEAN && q[2] <= p[3] + LEAN;
}
const boxes = new WeakMap<Wall, number[]>();

/** Where segments ab and cd cross, as a fraction of each, or null. */
function meet(a: Pt, b: Pt, c: Pt, d: Pt): [number, number] | null {
  const rx = b[0] - a[0], rz = b[1] - a[1], sx = d[0] - c[0], sz = d[1] - c[1], k = rx * sz - rz * sx;
  if (Math.abs(k) < 1e-9) return null;
  const t = ((c[0] - a[0]) * sz - (c[1] - a[1]) * sx) / k, u = ((c[0] - a[0]) * rz - (c[1] - a[1]) * rx) / k;
  return t >= 0 && t <= 1 && u >= 0 && u <= 1 ? [t, u] : null;
}

interface Touch { /** Where on the other wall. */ s: number; x: number; z: number; /** How much wall is left after it, and which way that points. */ tail: number; ux: number; uz: number }
/** Where the end of an open wall leans on another wall, or crosses it closest to that end. */
function touch(o: Wall, end: number, by: Wall): Touch | null {
  const p = o.pts[end], q = nearestOnPath(by.pts, by.closed, p[0], p[1]);
  if (q.d <= JOINED) return { s: q.s, x: q.x, z: q.z, tail: 0, ux: 0, uz: 0 };
  const step = end ? -1 : 1, n = by.pts.length;
  const lean = (): Touch | null => {
    if (q.d > LEAN) return null;
    // An end inside the other wall, or on its face, stands against it however flat the angle.
    if (q.d <= HALF + 0.06) return { s: q.s, x: q.x, z: q.z, tail: 0, ux: 0, uz: 0 };
    // Two walls side by side also come this close, but do not point at each other.
    const b = o.pts[end + step], l = len(p[0] - b[0], p[1] - b[1]), tip = !by.closed && (q.s < 1e-6 || q.s > pathLength(by.pts) - 1e-6);
    let at = ((q.x - p[0]) * (p[0] - b[0]) + (q.z - p[1]) * (p[1] - b[1])) / (l * q.d);
    // Where two ends meet, either may point at the other.
    if (tip) { const first = q.s < 1e-6, e = by.pts[first ? 0 : by.pts.length - 1], f = by.pts[first ? 1 : by.pts.length - 2]; at = Math.max(at, ((p[0] - e[0]) * (e[0] - f[0]) + (p[1] - e[1]) * (e[1] - f[1])) / (len(e[0] - f[0], e[1] - f[1]) * q.d)); }
    if (at < 0.4) return null;
    return { s: q.s, x: q.x, z: q.z, tail: 0, ux: 0, uz: 0 };
  };
  let past = 0;
  for (let i = end; i + step >= 0 && i + step < o.pts.length; i += step) {
    const a = o.pts[i], b = o.pts[i + step], l = len(b[0] - a[0], b[1] - a[1]);
    let best: Touch | null = null, at = 0;
    for (let j = 0; j < (by.closed ? n : n - 1); j++) {
      const c = by.pts[j], d = by.pts[(j + 1) % n], k = len(d[0] - c[0], d[1] - c[1]);
      let m = meet(a, b, c, d);
      // If the other wall only just reaches this one, it is the one that leans, not this.
      if (m && !by.closed && ((j === 0 && m[1] * k < JOINED) || (j === n - 2 && (1 - m[1]) * k < JOINED))) m = null;
      if (m && (!best || past + m[0] * l < best.tail)) best = { s: at + m[1] * k, x: a[0] + (b[0] - a[0]) * m[0], z: a[1] + (b[1] - a[1]) * m[0], tail: past + m[0] * l, ux: (a[0] - b[0]) / l, uz: (a[1] - b[1]) / l };
      at += k;
    }
    // Past a bend only short tails count: a longer arm cannot simply be pushed.
    if (best) return i === end || best.tail <= TAIL ? best : lean();
    past += l;
    if (past > TAIL) break;
  }
  return lean();
}

/** Is this spot on the wall well away from its free ends? */
const midway = (w: Wall, s: number) => w.closed || Math.min(s, pathLength(w.pts) - s) > 0.3;
/**
 * Does this end, which touches the wall `by`, really stand against a third wall? So it is where a garden wall
 * starts opposite a partition: moving the one is no reason to pull the other off the house. Or a short wall links two
 * others: what sticks out past the one is not a stub then, as its end stands on the other. If that third wall moves, it takes the end along itself.
 */
function restsElsewhere(doc: Doc, o: Wall, end: number, by: Wall, t: Touch): boolean {
  const p = o.pts[end], firm = t.tail > JOINED || len(t.x - p[0], t.z - p[1]) <= JOINED;
  const most = firm && midway(by, t.s) ? t.tail - 0.25 : TAIL;
  if (most < 0) return false;
  return doc.walls.some((q) => { if (q === o || q === by || !close(o, q)) return false; const r = touch(o, end, q); return !!r && r.tail <= most && midway(q, r.s); });
}

/** How far the spot at arc length s has moved, given the wall's new points. */
function shift(w: Wall, to: Pt[], s: number): Pt {
  const n = w.pts.length;
  for (let i = 0, a = 0; ; i++) {
    const p = w.pts[i], q = w.pts[(i + 1) % n], l = len(q[0] - p[0], q[1] - p[1]);
    if (s <= a + l + 1e-9 || i === (w.closed ? n - 1 : n - 2)) {
      const t = l ? Math.max(0, Math.min(1, (s - a) / l)) : 0, u = to[i], v = to[(i + 1) % n];
      return [(u[0] - p[0]) * (1 - t) + (v[0] - q[0]) * t, (u[1] - p[1]) * (1 - t) + (v[1] - q[1]) * t];
    }
    a += l;
  }
}

/** Where an open wall crosses itself closest to one of its ends: the corner before that (seen from the end), the stretch it crosses, and how much wall sticks out beyond. */
function ownCrossing(w: Wall, end: number): { inner: number; on: number; t: number; tail: number } | null {
  const n = w.pts.length, step = end ? -1 : 1;
  let past = 0;
  for (let i = end; i + step >= 0 && i + step < n; i += step) {
    const a = w.pts[i], b = w.pts[i + step], l = len(b[0] - a[0], b[1] - a[1]);
    let best: { inner: number; on: number; t: number; tail: number } | null = null;
    for (let j = i + 2 * step, between = 0; j + step >= 0 && j + step < n; j += step) {
      const c = w.pts[j], d = w.pts[j + step], m = meet(a, b, c, d);
      between += len(c[0] - w.pts[j - step][0], c[1] - w.pts[j - step][1]);
      if (m && between > 0.6 && (!best || past + m[0] * l < best.tail)) best = { inner: i + step, on: Math.min(j, j + step), t: end ? 1 - m[1] : m[1], tail: past + m[0] * l };
    }
    if (best) return i === end || best.tail <= TAIL ? best : null;
    past += l;
    if (past > TAIL) break;
  }
  return null;
}
/** Keep an end that crosses the wall's own body across it, with as much sticking out as before. */
function holdCrossing(w: Wall, pts: Pt[], end: number, { inner, on, t, tail }: { inner: number; on: number; t: number; tail: number }) {
  const n = pts.length, step = end ? -1 : 1, near = inner - step, a = w.pts[on], b = w.pts[on + 1];
  const x = a[0] + (b[0] - a[0]) * t, z = a[1] + (b[1] - a[1]) * t, u = pts[on][0] + (pts[on + 1][0] - pts[on][0]) * t, v = pts[on][1] + (pts[on + 1][1] - pts[on][1]) * t;
  // Straight on from the corner before it, if that still leads across the stretch.
  if (near === end) {
    const c = pts[inner], dx = pts[end][0] - c[0], dz = pts[end][1] - c[1], l = len(dx, dz) || 1, far: Pt = [c[0] + (dx / l) * 200, c[1] + (dz / l) * 200];
    let best = Infinity, at = 0;
    for (let j = 0; j < n - 1; j++) {
      if (Math.abs(j - Math.min(end, inner)) < 2) continue;
      // The stretch with the other end may have to grow as well, to meet this one: its turn comes.
      let p = pts[j], q = pts[j + 1];
      if (!end && j === n - 2 && j === on) q = [q[0] + (q[0] - p[0]) * 9, q[1] + (q[1] - p[1]) * 9];
      if (end && !j && !on) p = [p[0] + (p[0] - q[0]) * 9, p[1] + (p[1] - q[1]) * 9];
      const m = meet(c, far, p, q);
      if (!m) continue;
      const d = m[0] * 200, off = len(c[0] + (dx / l) * d - u, c[1] + (dz / l) * d - v);
      if (off < best) { best = off; at = d; }
    }
    if (best < Infinity) {
      // A long arm stays where it is as long as it reaches.
      const to = tail > TAIL ? Math.max(l, at + 0.5) : at + tail;
      if (Math.abs(to - l) > 5e-4) pts[end] = inside(c[0] + (dx / l) * to, c[1] + (dz / l) * to);
      return;
    }
  }
  if (tail > TAIL) return;
  // The stretch no longer lies ahead: the whole tail moves over to the nearest place on it.
  const e = near === end ? pts[end] : w.pts[end], q = nearestOnPath([pts[on], pts[on + 1]], false, near === end ? e[0] - w.pts[end][0] + x : u, near === end ? e[1] - w.pts[end][1] + z : v);
  if (len(q.x - x, q.z - z) < 5e-4 && pts[end][0] === w.pts[end][0] && pts[end][1] === w.pts[end][1]) return;
  for (let i = end; i !== inner; i += step) pts[i] = inside(w.pts[i][0] + q.x - x, w.pts[i][1] + q.z - z);
}

/** A loop with a tail: an end that leans on an earlier stretch of the same wall stays on it. */
function holdOwnEnds(w: Wall, pts: Pt[]) {
  if (w.closed) return;
  const n = w.pts.length;
  for (const end of [0, n - 1]) {
    const over = ownCrossing(w, end);
    if (over && over.tail > JOINED) { holdCrossing(w, pts, end, over); continue; }
    let past = 0, best = LEAN, on = -1, t = 0;
    for (let i = end ? n - 2 : 0; i >= 0 && i < n - 1; i += end ? -1 : 1) {
      const a = w.pts[i], b = w.pts[i + 1], [x, z] = w.pts[end], dx = b[0] - a[0], dz = b[1] - a[1], l = dx * dx + dz * dz;
      if (past > 0.6 && l) {
        const f = Math.max(0, Math.min(1, ((x - a[0]) * dx + (z - a[1]) * dz) / l)), d = len(x - a[0] - dx * f, z - a[1] - dz * f);
        const c = w.pts[end ? n - 2 : 1], ux = x - c[0], uz = z - c[1], gx = a[0] + dx * f - x, gz = a[1] + dz * f - z;
        if (d < best && (d <= JOINED || (ux * gx + uz * gz) / (len(ux, uz) * d) >= 0.4)) { best = d; on = i; t = f; }
      }
      past += Math.sqrt(l);
    }
    if (on < 0) continue;
    const a = pts[on], b = pts[on + 1], p = w.pts[on], r = w.pts[on + 1];
    const [ox, oz] = best > JOINED ? [w.pts[end][0] - p[0] - (r[0] - p[0]) * t, w.pts[end][1] - p[1] - (r[1] - p[1]) * t] : [0, 0];
    if (pts[end][0] !== w.pts[end][0] || pts[end][1] !== w.pts[end][1]) {
      const q = nearestOnPath([a, b], false, pts[end][0] - ox, pts[end][1] - oz);
      pts[end] = inside(q.x + ox, q.z + oz);
    } else {
      const x = a[0] + (b[0] - a[0]) * t, z = a[1] + (b[1] - a[1]) * t;
      pts[end] = inside(x + ox, z + oz);
    }
  }
}

/** Pull wall `id` at arc length s by (dx, dz). Walls joined to it follow. */
export function dragWall(doc: Doc, id: number, s: number, dx: number, dz: number): Doc {
  const w = doc.walls.find((q) => q.id === id);
  if (!w || !Number.isFinite(dx) || !Number.isFinite(dz) || (!dx && !dz)) return doc;
  const k = weights(w, s), pts = moved(w, k, dx, dz), changed = new Map<number, Pt[]>([[id, pts]]);
  holdOwnEnds(w, pts);

  // Walls whose ends lean on a moved one, or cross it and stop soon after, come along. Those can
  // carry others in turn.
  const done = new Set<string>(), queue: Wall[] = [w];
  for (let turn = 0; queue.length && turn < 400; turn++) {
    const by = queue.shift()!, to = changed.get(by.id)!;
    for (const o of doc.walls) {
      if (o.id === id || o.id === by.id || o.closed || !close(o, by)) continue;
      const last = o.pts.length - 1;
      let e = changed.get(o.id) ?? null, hit = false;
      for (const end of [0, last]) {
        if (done.has(`${o.id}:${end}`)) continue;
        const t = touch(o, end, by);
        if (!t) continue;
        let [u, v] = shift(by, to, t.s);
        if (t.tail > TAIL) {
          // A long arm stays where it is, but is pushed out rather than let go.
          const out = Math.max(0, u * t.ux + v * t.uz - (t.tail - 0.5));
          u = t.ux * out; v = t.uz * out;
        }
        else if (t.tail > JOINED && by !== w) {
          // Less than the tail that is left, so the two still cross.
          const l = len(u, v), k = l ? Math.max(0, 1 - Math.min(GIVE, t.tail / 2) / l) : 0;
          u *= k; v *= k;
        }
        if (len(u, v) < 5e-4 || restsElsewhere(doc, o, end, by, t)) continue;
        done.add(`${o.id}:${end}`); hit = true;
        e ??= o.pts.map((p) => [p[0], p[1]] as Pt);
        // The rest of a curved neighbour eases towards its moved end.
        const g = weights(o, end ? pathLength(o.pts) : 0);
        for (let i = 0; i <= last; i++) if (g[i] && i !== last - end) e[i] = inside(e[i][0] + u * g[i], e[i][1] + v * g[i]);
      }
      if (hit) { changed.set(o.id, e!); queue.push(o); }
    }
  }

  // Its own ends stay on the walls they lean against.
  if (!w.closed) for (const end of [0, pts.length - 1]) for (const o of doc.walls) {
    if (o.id === id || !close(o, w)) continue;
    const t = touch(w, end, o), at = changed.get(o.id) ?? o.pts;
    if (!t || t.tail > TAIL) continue;
    if (t.tail > JOINED) {
      const n = touch({ ...w, pts }, end, { ...o, pts: at });
      const [u, v] = shift(w, pts, end ? pathLength(w.pts) - t.tail : t.tail), q = nearestOnPath(at, o.closed, t.x + u, t.z + v);
      // Still crossing it at this end? (The other end may cross the same wall.)
      if (n && len(n.x - q.x, n.z - q.z) < 1) continue;
      pts[end] = inside(q.x + t.ux * t.tail, q.z + t.uz * t.tail);
    } else {
      // Keep the little distance there was, if it only leaned.
      const [ox, oz] = len(w.pts[end][0] - t.x, w.pts[end][1] - t.z) > JOINED ? [w.pts[end][0] - t.x, w.pts[end][1] - t.z] : [0, 0];
      const q = nearestOnPath(at, o.closed, pts[end][0] - ox, pts[end][1] - oz);
      pts[end] = inside(q.x + ox, q.z + oz);
    }
    break;
  }
  let ok = true;
  const walls = doc.walls.map((o) => {
    const p = changed.get(o.id);
    if (!p) return o;
    const tidy: Pt[] = [];
    for (const q of p) { const l = tidy[tidy.length - 1]; if (!l || len(q[0] - l[0], q[1] - l[1]) > 0.04) tidy.push(q); }
    if (o.closed) while (tidy.length > 3 && len(tidy[0][0] - tidy[tidy.length - 1][0], tidy[0][1] - tidy[tidy.length - 1][1]) <= 0.04) tidy.pop();
    // A triangle with one corner on another is no loop any more.
    if (o.closed && len(tidy[0][0] - tidy[tidy.length - 1][0], tidy[0][1] - tidy[tidy.length - 1][1]) <= 0.04) { ok = false; return o; }
    if (tidy.length < (o.closed ? 3 : 2) || pathLength(tidy, o.closed) < 0.4) { ok = false; return o; }
    return tidy.length === o.pts.length && tidy.every((q, i) => q[0] === o.pts[i][0] && q[1] === o.pts[i][1]) ? o : { ...o, pts: tidy };
  });
  if (!ok || walls.every((q, i) => q === doc.walls[i])) return doc;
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
    return Math.abs(q.s - o.s) < 5e-4 ? o : { ...o, s: round(q.s) };
  });
  let next: Doc = { ...doc, walls, openings };
  // One that no longer fits where it was moves over to the nearest place that does.
  if (openings.length) {
    const was = openOpenings(doc), first = new Set(was.map((o) => o.id));
    // The bricked-up ones queue behind those that are open, so they cannot push one out.
    if (next.openings.some((o, i) => i && first.has(o.id) && !first.has(next.openings[i - 1].id))) next = { ...next, openings: [...next.openings.filter((o) => first.has(o.id)), ...next.openings.filter((o) => !first.has(o.id))] };
    let now = new Set(openOpenings(next).map((o) => o.id));
    for (const { id: it } of was) {
      if (now.has(it)) continue;
      const ref = next.openings.find((o) => o.id === it)!, there = findRoom({ ...next, openings: next.openings.filter((o) => first.has(o.id)) }, ref.wall, ref.s, ref.kind, it);
      if (!there) continue;
      const moved = { ...next, openings: next.openings.map((o) => (o === ref ? there : o)) }, open = new Set(openOpenings(moved).map((o) => o.id));
      // Never at the cost of another one that was open.
      if ([...now].every((o) => open.has(o) || !first.has(o))) { next = moved; now = open; }
    }
  }
  return next;
}
