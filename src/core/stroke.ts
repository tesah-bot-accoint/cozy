// Turns a raw mouse stroke into a tidy wall path: straight bits become straight,
// curves become smooth, corners stay sharp, ends snap to nearby walls.
import type { Doc, Pt } from './doc.ts';
import { distSeg2, nearestOnPath, pathLength, rdp } from './geom.ts';
import { WORLD_RADIUS } from './constants.ts';

/** Two ends this close join. More than what the search for rooms takes for shut (0.64), so no roof stands on a wall with a slit. */
export const SNAP = 0.66;
const STEP = 0.12;
const MIN_LENGTH = 0.4;
/** Curves may be this far off: too little to see, and fewer points make every edit faster. */
const FINE = 0.015;

function resample(p: Pt[], step: number): Pt[] {
  const out: Pt[] = [p[0]];
  let left = step;
  for (let i = 1; i < p.length; i++) {
    const [ax, az] = p[i - 1], [bx, bz] = p[i];
    const l = Math.hypot(bx - ax, bz - az);
    let s = left;
    for (; s <= l; s += step) out.push([ax + ((bx - ax) * s) / l, az + ((bz - az) * s) / l]);
    left = s - l;
  }
  const e = p[p.length - 1], q = out[out.length - 1];
  if (Math.hypot(e[0] - q[0], e[1] - q[1]) < step * 0.5 && out.length > 1) out[out.length - 1] = e; else out.push(e);
  return out;
}

function smooth(p: Pt[], cyclic: boolean): Pt[] {
  const n = p.length;
  for (let k = 0; k < 8; k++) {
    p = p.map((q, i) => {
      if (!cyclic && (i === 0 || i === n - 1)) return q;
      const a = p[(i + n - 1) % n], b = p[(i + 1) % n];
      return [(a[0] + 2 * q[0] + b[0]) / 4, (a[1] + 2 * q[1] + b[1]) / 4];
    });
  }
  return p;
}

function corners(p: Pt[], cyclic: boolean): number[] {
  const n = p.length, K = 3;
  const turn = (i: number) => {
    const a = cyclic ? p[(i - K + n) % n] : p[Math.max(0, i - K)], q = p[i], b = cyclic ? p[(i + K) % n] : p[Math.min(n - 1, i + K)];
    const ux = q[0] - a[0], uz = q[1] - a[1], vx = b[0] - q[0], vz = b[1] - q[1];
    return Math.abs(Math.atan2(ux * vz - uz * vx, ux * vx + uz * vz));
  };
  const t = p.map((_, i) => (!cyclic && (i < 2 || i > n - 3) ? 0 : turn(i)));
  const out: number[] = [];
  for (let i = 0; i < n; i++) {
    if (t[i] < 0.96) continue;
    let top = true;
    for (let d = 1; d <= K && top; d++) {
      const l = cyclic ? t[(i - d + n) % n] : t[i - d] ?? 0, r = cyclic ? t[(i + d) % n] : t[i + d] ?? 0;
      if (l >= t[i] || r > t[i]) top = false;
    }
    if (top) out.push(i);
  }
  return out;
}

function tidyRun(run: Pt[]): Pt[] {
  const a = run[0], b = run[run.length - 1];
  const tol = 0.1 + 0.012 * Math.min(10, pathLength(run));
  if (run.every((q) => distSeg2(q[0], q[1], a[0], a[1], b[0], b[1]) < tol * tol)) return [a, b];
  return rdp(smooth(run, false), FINE);
}

/**
 * Where the end p of a stroke, travelling in direction (ux, uz), wants to join another wall.
 * Only walls that lie ahead (or that were just crossed) count, not ones it runs beside.
 */
function snapPoint(doc: Doc, p: Pt, ux: number, uz: number): Pt | null {
  let best: Pt | null = null, d = SNAP;
  const heading = (q: Pt, l: number) => l < 0.08 || Math.abs((q[0] - p[0]) * ux + (q[1] - p[1]) * uz) > 0.5 * l;
  for (const w of doc.walls) {
    if (w.closed) continue;
    const n = w.pts.length;
    for (const [e, o] of [[w.pts[0], w.pts[1]], [w.pts[n - 1], w.pts[n - 2]]]) {
      const l = Math.hypot(e[0] - p[0], e[1] - p[1]);
      if (l >= d) continue;
      const beside = Math.abs((e[0] - o[0]) * uz - (e[1] - o[1]) * ux) < 0.4 * Math.hypot(e[0] - o[0], e[1] - o[1]);
      if (heading([e[0], e[1]], l) || !beside) { d = l; best = [e[0], e[1]]; }
    }
  }
  if (best) return best;
  for (const w of doc.walls) {
    const q = nearestOnPath(w.pts, w.closed, p[0], p[1]);
    if (q.d < d && heading([q.x, q.z], q.d)) { d = q.d; best = [q.x, q.z]; }
  }
  return best;
}

/** Replace the last bit of the stroke by a straight run to s. */
function finishAt(p: Pt[], s: Pt): void {
  while (p.length > 1 && Math.hypot(p[p.length - 1][0] - s[0], p[p.length - 1][1] - s[1]) < SNAP) p.pop();
  p.push(s);
}

function snapEnd(doc: Doc, p: Pt[]): void {
  const n = p.length, e = p[n - 1], b = p[Math.max(0, n - 5)], l = Math.hypot(e[0] - b[0], e[1] - b[1]) || 1;
  const ux = (e[0] - b[0]) / l, uz = (e[1] - b[1]) / l;
  let s = snapPoint(doc, e, ux, uz);
  if (!s) {
    // Or it runs into an earlier part of itself, like the ring of a lollipop.
    let d = SNAP;
    for (let i = 0; i < n - 2.4 / STEP; i++) {
      const l = Math.hypot(p[i][0] - e[0], p[i][1] - e[1]);
      if (l < d && (l < 0.08 || (p[i][0] - e[0]) * ux + (p[i][1] - e[1]) * uz > 0.5 * l)) { d = l; s = p[i]; }
    }
    if (s) p.push(s); // nothing drawn is lost
    return;
  }
  finishAt(p, s);
}

/** If the stroke comes back to where it began, the part of it that makes the loop. */
function findLoop(p: Pt[]): Pt[] | null {
  const n = p.length, span = Math.min(12, Math.floor(n / 5));
  if ((n - 1) * STEP < 2.4) return null;
  let best = SNAP * SNAP, loop: Pt[] | null = null;
  for (let i = 0; i <= span; i++) for (let j = n - 1 - span; j < n; j++) {
    // A short overshoot is trimmed. A longer tail was meant, so then this is not a plain loop.
    if (i + n - 1 - j > 2) continue;
    const d = (p[i][0] - p[j][0]) ** 2 + (p[i][1] - p[j][1]) ** 2 + 0.004 * (i + n - 1 - j);
    if (d < best) { best = d; loop = p.slice(i, j + 1); }
  }
  if (!loop) return null;
  while (loop.length > 4 && Math.hypot(loop[0][0] - loop[loop.length - 1][0], loop[0][1] - loop[loop.length - 1][1]) < STEP * 0.8) loop.pop();
  return loop;
}

/** To the millimetre. The + 0 turns minus zero, which a save cannot keep, into zero. */
const round = (v: number) => Math.round(v * 1000) / 1000 + 0;

export function strokeToPath(raw: readonly Pt[], doc: Doc): { pts: Pt[]; closed: boolean } | null {
  let p: Pt[] = [];
  for (const [x, z] of raw) {
    if (!Number.isFinite(x) || !Number.isFinite(z)) continue;
    const r = Math.hypot(x, z), k = r > WORLD_RADIUS ? WORLD_RADIUS / r : 1;
    const q: Pt = [x * k, z * k], l = p[p.length - 1];
    if (!l || Math.hypot(q[0] - l[0], q[1] - l[1]) > 0.02) p.push(q);
  }
  if (p.length < 2 || pathLength(p) < MIN_LENGTH) return null;
  p = resample(p, STEP);
  const loop = findLoop(p);
  let out: Pt[];
  if (loop) {
    const c = corners(loop, true);
    if (!c.length) {
      const s = smooth(loop, true);
      out = rdp([...s, s[0]], FINE); out.pop();
    } else {
      out = [];
      for (let i = 0; i < c.length; i++) {
        const a = c[i], b = c[(i + 1) % c.length], run: Pt[] = [loop[a]];
        for (let k = (a + 1) % loop.length; k !== b; k = (k + 1) % loop.length) run.push(loop[k]);
        run.push(loop[b]);
        const t = tidyRun(run); t.pop(); out.push(...t);
      }
    }
  } else {
    snapEnd(doc, p); p.reverse(); snapEnd(doc, p); p.reverse();
    if (p.length < 2 || pathLength(p) < MIN_LENGTH) return null;
    p = resample(p, STEP);
    const c = [0, ...corners(p, false), p.length - 1];
    out = [p[0]];
    for (let i = 1; i < c.length; i++) out.push(...tidyRun(p.slice(c[i - 1], c[i] + 1)).slice(1));
  }
  const pts: Pt[] = [];
  for (const q of out) {
    const r: Pt = [round(q[0]), round(q[1])], l = pts[pts.length - 1];
    if (!l || Math.hypot(r[0] - l[0], r[1] - l[1]) > 0.04) pts.push(r);
  }
  // The end of a loop may have come to lie on its beginning.
  if (loop) while (pts.length > 3 && Math.hypot(pts[0][0] - pts[pts.length - 1][0], pts[0][1] - pts[pts.length - 1][1]) <= 0.04) pts.pop();
  const closed = !!loop && pts.length >= 3 && Math.hypot(pts[0][0] - pts[pts.length - 1][0], pts[0][1] - pts[pts.length - 1][1]) > 0.04;
  if (pts.length < 2 || pathLength(pts, closed) < MIN_LENGTH) return null;
  return { pts, closed };
}
