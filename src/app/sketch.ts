// From where the pointer went on the screen to where the wall goes on the ground.
import type { Doc, Pt } from '../core/doc.ts';
import { pointAt, wallLength } from '../core/openings.ts';

/** One pointer position: on the screen, and the ray from the eye through it. `ahead` is how much of the ray points straight into the screen. */
export interface Sample { sx: number; sy: number; o: readonly [number, number, number]; d: readonly [number, number, number]; ahead: number; land?: Land }
/** The ground drawn on. Without it, the ground is flat. */
export interface Land { at(x: number, z: number): number; meet(o: readonly [number, number, number], d: readonly [number, number, number], y?: number): number | null }

/** Corners are looked for by comparing the ways to and from a spot, this many pixels long. */
const LOOK = 34;
const SHARP = 0.7;

const met = new WeakMap<Sample, Map<number, number | null>>();
/** How far along its ray a sample meets the level y, or null where that is too shallow to tell. */
const reach = (s: Sample, y: number): number | null => {
  if (Math.abs(s.d[1]) <= 0.02) return null;
  let known = met.get(s); if (!known) met.set(s, (known = new Map()));
  let t = known.get(y);
  if (t === undefined) { const q = s.land ? s.land.meet(s.o, s.d, y) : (y - s.o[1]) / s.d[1]; known.set(y, (t = q !== null && q > 0 && q < 400 ? q : null)); }
  return t;
};
const at = (s: Sample, y: number): Pt | null => { const t = reach(s, y); return t === null ? null : [s.o[0] + s.d[0] * t, s.o[2] + s.d[2] * t]; };

const angle = (a: readonly number[], b: readonly number[], c: readonly number[]) => {
  const ux = b[0] - a[0], uy = b[1] - a[1], vx = c[0] - b[0], vy = c[1] - b[1];
  return Math.abs(Math.atan2(ux * vy - uy * vx, ux * vx + uy * vy));
};

/** The first and the last sharp corner of the stroke, if it has any. */
function corners(s: readonly Sample[], way: readonly number[]): [number, number] | null {
  const n = s.length, turn = new Array<number>(n).fill(0);
  for (let i = 0, a = 0, c = 0; i < n; i++) {
    while (way[i] - way[a + 1] >= LOOK) a++;
    while (c < n - 1 && way[c] - way[i] < LOOK) c++;
    if (way[i] - way[a] < LOOK || way[c] - way[i] < LOOK) continue;
    turn[i] = angle([s[a].sx, s[a].sy], [s[i].sx, s[i].sy], [s[c].sx, s[c].sy]);
    // Seen from low down a square corner looks flat. On the ground it is square, but there a shaky hand counts for more too.
    const u = at(s[a], 0), v = at(s[i], 0), w = at(s[c], 0), dx = s[c].sx - s[a].sx, dy = s[c].sy - s[a].sy;
    if (u && v && w && Math.abs(dx * (s[i].sy - s[a].sy) - dy * (s[i].sx - s[a].sx)) > 5 * Math.hypot(dx, dy)) turn[i] = Math.max(turn[i], angle(u, v, w) - 0.3);
  }
  const peak = (i: number) => {
    if (turn[i] < SHARP) return false;
    for (let j = i - 1; j >= 0 && way[i] - way[j] < LOOK; j--) if (turn[j] >= turn[i]) return false;
    for (let j = i + 1; j < n && way[j] - way[i] < LOOK; j++) if (turn[j] > turn[i]) return false;
    return true;
  };
  let first = -1, last = -1;
  for (let i = 0; i < n; i++) if (peak(i)) { if (first < 0) first = i; last = i; }
  return first < 0 ? null : [first, last];
}

/**
 * The path on the ground. A stroke that starts or ends on a wall is held at the height where the
 * pointer touches it (`from` and `to`, 0 for the ground). From there to its first corner it comes down to
 * the ground, and likewise it goes up from the last one: so what is straight on the screen gets a straight wall.
 */
export function trace(s: readonly Sample[], from: number, to: number): Pt[] { return straighten(s, follow(s, from, to)); }

/** Over hills a straight line on the screen is bowed on the ground. A long straight stretch is meant to be straight all the same. */
const LONG = 110, SHAKY = 2.5;
function straighten(s: readonly Sample[], p: Pt[]): Pt[] {
  const n = s.length;
  if (!s[0]?.land || p.length !== n) return p;
  const out = p.slice(), todo: [number, number][] = [[0, n - 1]];
  while (todo.length) {
    const [a, b] = todo.pop()!, dx = s[b].sx - s[a].sx, dy = s[b].sy - s[a].sy, l = Math.hypot(dx, dy);
    if (b - a < 2) continue;
    let far = 0, at = a + 1;
    for (let i = a + 1; i < b; i++) { const u = s[i].sx - s[a].sx, v = s[i].sy - s[a].sy, t = l ? Math.max(0, Math.min(1, (u * dx + v * dy) / (l * l))) : 0, d = Math.hypot(u - t * dx, v - t * dy); if (d > far) { far = d; at = i; } }
    if (far > SHAKY) { todo.push([a, at], [at, b]); continue; }
    if (l < LONG) continue;
    const [ax, az] = p[a], ux = p[b][0] - ax, uz = p[b][1] - az, q = ux * ux + uz * uz || 1;
    for (let i = a + 1; i < b; i++) { const t = Math.max(0, Math.min(1, ((p[i][0] - ax) * ux + (p[i][1] - az) * uz) / q)); out[i] = [ax + ux * t, az + uz * t]; }
  }
  return out;
}
function follow(s: readonly Sample[], from: number, to: number): Pt[] {
  const n = s.length, out: Pt[] = [];
  if (n < 2 || (!from && !to)) { for (const q of s) { const p = at(q, 0); if (p) out.push(p); } return out; }
  const way = [0];
  for (let i = 1; i < n; i++) way.push(way[i - 1] + Math.hypot(s[i].sx - s[i - 1].sx, s[i].sy - s[i - 1].sy));
  const c = corners(s, way), end = c ? c[0] : n - 1, begin = c ? c[1] : 0;
  /** How far along the run from a to b sample i is. What is further away looks smaller, so half way on the screen is not half way on the ground. */
  const share = (i: number, a: number, ya: number, b: number, yb: number) => {
    if (i <= a) return 0;
    if (i >= b) return 1;
    const u = (way[i] - way[a]) / (way[b] - way[a]), ta = reach(s[a], ya), tb = reach(s[b], yb);
    if (ta === null || tb === null) return u;
    const za = ta * s[a].ahead, zb = tb * s[b].ahead;
    return (u * za) / ((1 - u) * zb + u * za);
  };
  for (let i = 0; i < n; i++) {
    const y = from * (1 - share(i, 0, from, end, c ? 0 : to)) + to * share(i, begin, c ? 0 : from, n - 1, to), p = at(s[i], y);
    if (p) out.push(p);
  }
  return out;
}

/** Ends that look this close together are meant to join: an angle at the eye, about 16 pixels in an ordinary window. From low down that can be a metre on the ground. */
const TOGETHER = 0.014;
/** But never further apart than this. */
const FAR = 2.5;

/**
 * Brings the ends of a stroke on open ground to what they seem to touch: the free end of a wall, or the stroke's own beginning.
 * `free` tells which of the two ends are on open ground. The rest of the stroke gives way evenly, so that straight stays straight.
 */
export function join(p: Pt[], s: readonly Sample[], doc: Doc, free: readonly [boolean, boolean]): Pt[] {
  const n = p.length, way = [0];
  for (let i = 1; i < n; i++) way.push(way[i - 1] + Math.hypot(p[i][0] - p[i - 1][0], p[i][1] - p[i - 1][1]));
  const total = way[n - 1];
  if (n < 2 || total < 1) return p;
  /** How far apart this sample and a spot on the ground look. */
  const looks = (q: Sample, [x, z]: Pt) => {
    const u = x - q.o[0], v = (q.land?.at(x, z) ?? 0) - q.o[1], w = z - q.o[2], l = Math.hypot(u, v, w) * Math.hypot(...q.d);
    return Math.acos(Math.min(1, (u * q.d[0] + v * q.d[1] + w * q.d[2]) / l));
  };
  const pull = (end: 0 | 1): Pt | null => {
    if (!free[end]) return null;
    const e = p[end ? n - 1 : 0], q = s[end ? s.length - 1 : 0];
    // Its direction over a good stretch: from low down even a slightly shaky hand swings far on the ground.
    let k = end ? n - 1 : 0, best: Pt | null = null, least = TOGETHER;
    while (Math.abs(way[k] - way[end ? n - 1 : 0]) < Math.min(3, total / 2)) k += end ? -1 : 1;
    const l = Math.hypot(e[0] - p[k][0], e[1] - p[k][1]) || 1, ux = (e[0] - p[k][0]) / l, uz = (e[1] - p[k][1]) / l;
    for (const w of doc.walls) if (!w.closed) for (const to of [w.pts[0], w.pts.at(-1)!]) {
      const dx = to[0] - e[0], dz = to[1] - e[1], d = Math.hypot(dx, dz), a = d < FAR ? looks(q, to) : Infinity;
      if (a >= least) continue;
      // A wall drawn beside another one is no part of it.
      const size = wallLength(w), some = Math.min(3, size / 2), next = pointAt(w, to === w.pts[0] ? some : size - some);
      const beside = Math.abs((to[0] - next[0]) * uz - (to[1] - next[1]) * ux) < 0.4 * Math.hypot(to[0] - next[0], to[1] - next[1]);
      if (beside && Math.abs(dx * ux + dz * uz) < 0.5 * d) continue;
      least = a; best = [dx, dz];
    }
    return best;
  };
  const a = pull(0);
  let b = pull(1);
  // Back where it began?
  if (!a && !b && free[0] && free[1]) {
    const dx = p[0][0] - p[n - 1][0], dz = p[0][1] - p[n - 1][1], d = Math.hypot(dx, dz);
    if (d < FAR && total > 3 * d && total > 4 && looks(s[s.length - 1], p[0]) < TOGETHER) b = [dx, dz];
  }
  if (!a && !b) return p;
  return p.map(([x, z], i) => { const t = way[i] / total; return [x + (a ? a[0] * (1 - t) : 0) + (b ? b[0] * t : 0), z + (a ? a[1] * (1 - t) : 0) + (b ? b[1] * t : 0)]; });
}
