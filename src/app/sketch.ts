// From where the pointer went on the screen to where the wall goes on the ground.
import type { Pt } from '../core/doc.ts';

/** One pointer position: on the screen, and the ray from the eye through it. `ahead` is how much of the ray points straight into the screen. */
export interface Sample { sx: number; sy: number; o: readonly [number, number, number]; d: readonly [number, number, number]; ahead: number }

/** Corners are looked for by comparing the ways to and from a spot, this many pixels long. */
const LOOK = 34;
const SHARP = 0.7;

/** How far along its ray a sample meets the level y, or null where that is too shallow to tell. */
const reach = (s: Sample, y: number): number | null => {
  const t = (y - s.o[1]) / s.d[1];
  return Math.abs(s.d[1]) > 0.02 && t > 0 && t < 400 ? t : null;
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
export function trace(s: readonly Sample[], from: number, to: number): Pt[] {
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
