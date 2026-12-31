// A roof is a stack of ever smaller outlines. Each band between two outlines slopes up a little
// and carries a row of tiles. That works for any shape: hips, valleys and cones appear by themselves.
import earcut from 'earcut';
import type { Path, Paths } from 'clipper-lib';
import { area, boolean, ctDifference, ctIntersection, ctUnion, fromPath, inPath, jtMiter, moveSides, offset, SCALE, tidy, toPath } from './clip.ts';
import { WALL_HEIGHT } from './constants.ts';
import type { Pt } from './doc.ts';
import { distSeg2, inRing, len, rdp } from './geom.ts';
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
const ROW = 0.45;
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
  const e = 0.035 * SCALE, a = rdp(r.slice(0, far + 1), e), b = rdp(r.slice(far), e);
  return [...a, ...b.slice(1, -1)].map(([X, Y]) => ({ X, Y }));
}

/**
 * A triangle that joins corners metres apart can stand high above the slope where the outline bends
 * inwards, and one with all corners on one level is a flat shelf. Wherever two triangles could also be
 * split the other way, take whichever is nearer to the slope, which rises from the lower outline (the
 * first m points) by one row over `run` metres.
 */
function hug(t: number[], f: number[], m: number, run: number, rise: number) {
  const side = (p: number, q: number, r: number) => (f[2 * q] - f[2 * p]) * (f[2 * r + 1] - f[2 * p + 1]) - (f[2 * q + 1] - f[2 * p + 1]) * (f[2 * r] - f[2 * p]);
  const slope = (x: number, z: number) => {
    let d = run * run;
    for (let i = 0, j = m - 1; i < m; j = i++) d = Math.min(d, distSeg2(x, z, f[2 * j], f[2 * j + 1], f[2 * i], f[2 * i + 1]));
    return Math.sqrt(d) / run;
  };
  const up = (g: number) => (g < m ? 0 : 1);
  // First no triangle longer than it needs to be: from there, single turns lead to the slope.
  turn(t, f, (a, b, c, d) => {
    const ax = f[2 * a] - f[2 * d], az = f[2 * a + 1] - f[2 * d + 1], bx = f[2 * b] - f[2 * d], bz = f[2 * b + 1] - f[2 * d + 1], cx = f[2 * c] - f[2 * d], cz = f[2 * c + 1] - f[2 * d + 1];
    const A = ax * ax + az * az, B = bx * bx + bz * bz, C = cx * cx + cz * cz, k = A * (bx * cz - bz * cx) - B * (ax * cz - az * cx) + C * (ax * bz - az * bx);
    return k * side(a, b, c) > 1e-9;
  });
  turn(t, f, (a, b, c, d) => {
    // Heights where the two ways to split cross, as a share of the row.
    const p = side(c, d, a), u = p / (p - side(c, d, b)), r = side(a, b, c), w = r / (r - side(a, b, d));
    const now = up(a) + (up(b) - up(a)) * u, then = up(c) + (up(d) - up(c)) * w;
    if (Math.abs(now - then) * rise < 0.01) return false;
    const want = slope(f[2 * a] + (f[2 * b] - f[2 * a]) * u, f[2 * a + 1] + (f[2 * b + 1] - f[2 * a + 1]) * u);
    return Math.abs(then - want) < Math.abs(now - want) - 1e-6;
  });
}
/** Wherever triangles abc and bad could also be cdb and dca, ask which is better, until nothing changes. */
function turn(t: number[], f: number[], better: (a: number, b: number, c: number, d: number) => boolean) {
  const side = (p: number, q: number, r: number) => (f[2 * q] - f[2 * p]) * (f[2 * r + 1] - f[2 * p + 1]) - (f[2 * q + 1] - f[2 * p + 1]) * (f[2 * r] - f[2 * p]);
  // For every pair of corners, where the side between them stands in t, plus one.
  const n = f.length / 2, at = n < 256 ? new Int32Array(n * n) : new Map<number, number>(), quick = at instanceof Int32Array;
  const set = (a: number, b: number, k: number) => { if (quick) at[a * n + b] = k; else at.set(a * n + b, k); }, get = (a: number, b: number) => (quick ? at[a * n + b] : at.get(a * n + b) ?? 0);
  const put = (k: number) => { set(t[k], t[k + 1], k + 1); set(t[k + 1], t[k + 2], k + 2); set(t[k + 2], t[k], k + 3); };
  for (let k = 0; k < t.length; k += 3) put(k);
  const todo = Array.from(t, (_, k) => k);
  for (let turns = 0; todo.length && turns < 12 * t.length; turns++) {
    const k = todo.pop()!, k0 = k - (k % 3), a = t[k], b = t[k0 + ((k + 1) % 3)], c = t[k0 + ((k + 2) % 3)], o = get(b, a) - 1;
    if (o < 0) continue;
    const o0 = o - (o % 3), d = t[o0 + ((o + 2) % 3)], p = side(c, d, a), q = side(c, d, b);
    // Only if the four corners really surround the new diagonal.
    if (p * q >= 0 || Math.min(Math.abs(p), Math.abs(q)) < 1e-9 || !better(a, b, c, d)) continue;
    set(a, b, 0); set(b, a, 0);
    t[k0] = c; t[k0 + 1] = a; t[k0 + 2] = d; t[o0] = d; t[o0 + 1] = b; t[o0 + 2] = c;
    put(k0); put(o0);
    todo.push(k0, k0 + 1, k0 + 2, o0, o0 + 1, o0 + 2);
  }
}

/** Once in thousands of shapes earcut fills ground outside or leaves some out. The area gives that away, and turning the shape a little helps. */
function triangles(flat: number[], holes: number[]): number[] {
  let want = 0, best: number[] = [], least = Infinity;
  const ends = [0, ...holes, flat.length / 2];
  for (let h = 0; h + 1 < ends.length; h++) {
    let a = 0;
    for (let i = ends[h]; i < ends[h + 1]; i++) { const j = i + 1 < ends[h + 1] ? i + 1 : ends[h]; a += (flat[2 * i] * flat[2 * j + 1] - flat[2 * j] * flat[2 * i + 1]) / 2; }
    want += h ? -Math.abs(a) : Math.abs(a);
  }
  for (const turn of [0, 0.7, 1.9, 2.8, 4.1, 5.3]) {
    const c = Math.cos(turn), s = Math.sin(turn), f = turn ? flat.map((_, i) => (i % 2 ? flat[i - 1] * s + flat[i] * c : flat[i] * c - flat[i + 1] * s)) : flat, t = earcut(f, holes.length ? holes : undefined, 2);
    let got = 0;
    for (let k = 0; k < t.length; k += 3) { const [a, b, d] = [2 * t[k], 2 * t[k + 1], 2 * t[k + 2]]; got += Math.abs((flat[b] - flat[a]) * (flat[d + 1] - flat[a + 1]) - (flat[b + 1] - flat[a + 1]) * (flat[d] - flat[a])) / 2; }
    const off = Math.abs(got - want);
    if (off < least) { least = off; best = t; }
    if (least < 0.002) break;
  }
  return best;
}

function* build(key: string, rim: Path): Generator<void, Roof> {
  const v: number[] = [], idx: number[] = [], tiles: number[] = [];
  const ring = (f: number[], y: number) => { const o = v.length / 3; for (let i = 0; i < f.length; i += 2) v.push(f[i], y, f[i + 1]); return o; };
  /** Fill between an outer ring and the rings inside it. */
  const band = (outer: number[], yo: number, inner: number[][], yi: number, up: boolean, run = 0) => {
    const o = ring(outer, yo), flat = outer.slice(), holes: number[] = [];
    for (const h of inner) { holes.push(flat.length / 2); flat.push(...h); ring(h, yi); }
    const t = triangles(flat, holes);
    if (inner.length) { hug(t, flat, outer.length / 2, run, yi - yo); }
    for (let k = 0; k < t.length; k += 3) {
      const [a, b, c] = [t[k], t[k + 1], t[k + 2]];
      const ccw = (flat[2 * b] - flat[2 * a]) * (flat[2 * c + 1] - flat[2 * a + 1]) - (flat[2 * b + 1] - flat[2 * a + 1]) * (flat[2 * c] - flat[2 * a]) > 0;
      if (ccw === up) idx.push(o + a, o + c, o + b); else idx.push(o + a, o + b, o + c);
    }
  };
  /** The same where the inner outline is the outer one with every corner moved. */
  const strip = (outer: number[], yo: number, inner: number[], yi: number) => {
    const o = ring(outer, yo), h = ring(inner, yi), n = outer.length / 2;
    for (let i = 0; i < n; i++) { const j = (i + 1) % n; idx.push(o + i, h + i, h + j, o + i, h + j, o + j); }
  };
  interface Side { x: number; z: number; ux: number; uz: number; l: number; a: number; b: number; part: number; /** The sides that a tile of this one could meet, found when first needed. */ near?: Side[] }
  /** The sides of an outline, with how much each loses at its corners on its way up the slope: a hip takes some, a valley gives some. */
  const sides = (f: number[], run: number): Side[] => {
    const n = f.length, dir: number[] = [], out: Side[] = [];
    for (let i = 0; i < n; i += 2) { const x = f[(i + 2) % n] - f[i], z = f[(i + 3) % n] - f[i + 1], l = len(x, z) || 1; dir.push(x / l, z / l, l); }
    const lose = (i: number) => {
      const p = ((i + n / 2 - 1) % (n / 2)) * 3, q = i * 3, cross = dir[p] * dir[q + 1] - dir[p + 1] * dir[q], dot = dir[p] * dir[q] + dir[p + 1] * dir[q + 1];
      return run * Math.max(-2.9, Math.min(3, Math.tan(Math.atan2(cross, dot) / 2)));
    };
    for (let i = 0; i < n / 2; i++) {
      const l = dir[i * 3 + 2], a = lose(i), b = lose((i + 1) % (n / 2));
      // A side that runs out before the next row ends in a point part of the way up.
      const part = a + b > l ? l / (a + b) : 1;
      out.push({ x: f[2 * i], z: f[2 * i + 1], ux: dir[i * 3], uz: dir[i * 3 + 1], l, a: a * part, b: b * part, part });
    }
    return out;
  };
  /** Where along a side a tile starts, and how far it leans over on its way up. At a valley tiles go straight up and disappear under the other slope. */
  const place = ({ l, a, b }: Side, t: number) => { const u0 = Math.min(0, a) * (1 - t) + (l - Math.min(0, b)) * t; return { u0, du: a * (1 - t) + (l - b) * t - u0 }; };
  /** How far a tile at fraction t of a side can go up (1 = the whole row) before it meets the slope from the other side. */
  const climb = (f: number[], list: Side[], i: number, t: number, run: number, most: number): number => {
    const s = list[i], { u0, du } = place(s, t);
    if (!s.near) {
      // The ground its tiles can reach, and how far another side's slope can come to meet them there.
      const D = run * 1.3 + 0.01, A = 1.3 * Math.abs(s.a) + 0.01, B = 1.3 * Math.abs(s.b) + 0.01, x0: number[] = [];
      for (const u of [-A - B, s.l + A + B]) for (const w of [0, D]) x0.push(s.x + s.ux * u - s.uz * w, s.z + s.uz * u + s.ux * w);
      const X0 = Math.min(x0[0], x0[2], x0[4], x0[6]) - D, X1 = Math.max(x0[0], x0[2], x0[4], x0[6]) + D, Z0 = Math.min(x0[1], x0[3], x0[5], x0[7]) - D, Z1 = Math.max(x0[1], x0[3], x0[5], x0[7]) + D;
      s.near = list.filter((q, j) => {
        // Specks have no slope worth the name, and may point anywhere.
        if (j === i || q.l < 0.03) return false;
        // Round an inner corner the two slopes only meet in the valley: neither ends the other.
        if (s.a < 0 && j === (i || list.length) - 1 || s.b < 0 && j === (i + 1) % list.length) return false;
        const a = 1.3 * Math.min(0, q.a), b = q.l - 1.3 * Math.min(0, q.b), ax = q.x + q.ux * a, az = q.z + q.uz * a, bx = q.x + q.ux * b, bz = q.z + q.uz * b;
        return Math.min(ax, bx) < X1 && Math.max(ax, bx) > X0 && Math.min(az, bz) < Z1 && Math.max(az, bz) > Z0;
      });
    }
    const others = s.near;
    const free = (r: number) => {
      const at = u0 + du * r, x = s.x + s.ux * at - s.uz * run * r, z = s.z + s.uz * at + s.ux * run * r, d = run * r - 0.02;
      // Past an inner corner a tile may even start beyond the opposite edge.
      if (d <= 0) return r * run < 0.002 || inRing(f, x, z);
      for (const q of others) {
        // At an inner corner a slope carries on past the end of its side, up to the valley.
        const X = x - q.x, Z = z - q.z, h = Z * q.ux - X * q.uz;
        if (h >= d || h <= -d) continue;
        const u = X * q.ux + Z * q.uz, a = Math.min(0, q.a) * r - u, b = u - q.l + Math.min(0, q.b) * r, e = a > 0 ? a : b > 0 ? b : 0;
        if (h * h + e * e < d * d) return false;
      }
      // Far from everything can also mean out on the other side.
      return inRing(f, x, z);
    };
    if (free(most)) return most;
    if (most > 1.2 && free(1)) return 1;
    let a = 0, b = Math.min(most, 1.2);
    for (let c = 0; c < 6; c++) { const m = (a + b) / 2; if (free(m)) a = m; else b = m; }
    return a;
  };
  /** How far up a row the first wing ends, and how far the rest goes on (1.2 = into the next row). */
  const ridges = (f: number[], list: Side[], run: number): [number, number] => {
    let low = 1.2, top = 0;
    list.forEach((s, i) => {
      if (s.l < 0.3 || s.part < 1) return;
      // Where only part of a side meets the other slope, the wing just tapers off.
      let r = 0;
      for (const t of [0.5, 0.2, 0.8]) if (r < 1.2) r = Math.max(r, climb(f, list, i, t, run, 1.2));
      top = Math.max(top, r);
      if (r * run > 0.035) low = Math.min(low, r);
    });
    return [low, top];
  };
  const row = (f: number[], list: Side[], y: number, fullRun: number, fullRise: number, last: boolean, wide: boolean) => {
    list.forEach(({ x, z, ux, uz, l, a, b, part }, i) => {
      if (l < 0.05) return;
      const run = fullRun * part, rise = fullRise * part, top = l - a - b, low = l - Math.min(0, a) - Math.min(0, b), k = Math.max(1, Math.round(low / 0.36));
      for (let q = 0; q < k; q++) {
        const t = (q + 0.5) / k, { u0, du } = place(list[i], t);
        // Tiles start a little below the row and run up under the next one, unless the slope ends here.
        const lo = -Math.max(0.12, Math.min(1, 0.06 / run)), most = last ? 1 + 0.06 / run : part < 1 ? 1 : 1.22, free = wide ? most : climb(f, list, i, t, run, most);
        if (free < 0.02) continue;
        const hi = Math.min(most, free + 0.03 / run);
        const mid = (lo + hi) / 2, long = hi - lo, at = u0 + du * mid;
        tiles.push(
          x + ux * at - uz * run * mid, y + rise * mid, z + uz * at + ux * run * mid, ux, uz,
          (ux * du - uz * run) * long, rise * long, (uz * du + ux * run) * long, (low * (1 - 0.45) + top * 0.45) / k,
        );
      }
    });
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
    const f = fromPath(p), cut = (d: number, tiny: number) => offset([p], -d, jtMiter, 3).filter((q) => area(q) > tiny);
    // If even more than a row fits simply, no wing ends here and no tile can reach the other side.
    const wide = moveSides(f, -1.3 * step) !== null, list = sides(f, step), [low, top] = wide ? [1.2, 1.2] : ridges(f, list, step);
    let inner: Paths = [], last = false, simple = false;
    // Only this one is sure to have the same corners in the same order.
    const moved = wide ? moveSides(f, -step, 3) : null;
    if (low < 1.15 && (top - low) * step > 0.02) {
      // A wing ends before the rest does. Stop just short of its ridge, so that a thin strip of it
      // stays in the outline and holds the slope up.
      inner = cut(step * low - 0.02, 1e-5).map((q) => tidy(q, 0.008)).filter((q) => q.length > 2);
      if (inner.length) step = step * low - 0.02;
    }
    if (moved) {
      const q = toPath(moved);
      if (area(q) > 0.002 && tidy(q, 0.03).length === q.length) { inner = [q]; simple = true; }
    }
    if (!inner.length && (low >= 1.15 || top >= 1)) {
      inner = cut(step, 0.002).map((q) => tidy(q, 0.03)).filter((q) => q.length > 2 && area(q) > 0.002);
    }
    if (inner.length > 1 && step > 0.15) {
      // The outline splits in two on the way. A shorter row follows that more closely.
      const t = cut(step / 2, 1e-5).map((q) => tidy(q, 0.008)).filter((q) => q.length > 2);
      if (t.length) { step /= 2; inner = t; }
    }
    if (!inner.length) {
      // This part ends within the next row: find the ridge.
      last = true;
      let round = 0;
      for (let i = 0; i < p.length; i++) { const q = p[(i + 1) % p.length]; round += len(q.X - p[i].X, q.Y - p[i].Y) / SCALE; }
      // The ridge of an even strip lies between area / perimeter and twice that, but a wing may be wider than the rest. Where the sides meet is a good first guess.
      const guess = Math.max(...list.map((s, i) => climb(f, list, i, 0.5, s.part * step, 1.2) * s.part * step));
      let a = 0, b = Math.min(step, Math.max((2.1 * area(p)) / round, guess));
      for (let i = 0; i < 4 && b - a > 0.012; i++) { const mid = i ? (a + b) / 2 : Math.min(b, guess) - 0.008, t = mid > a ? cut(mid, 1e-5) : []; if (t.length) { a = mid; inner = t; if (!i) break; } else b = Math.max(mid, 0.012); }
      step = a;
    }
    const y = y0 + lift(d), y1 = y0 + lift(d + step);
    if (simple) strip(f, y, fromPath(inner[0]), y1); else band(f, y, inner.map(fromPath), y1, true, step);
    if (step > 0.015) row(f, sides(f, step), y, step, y1 - y, last, wide);
    for (const q of inner) if (last) band(fromPath(q), y1, [], 0, true); else todo.push({ p: q, d: d + step, k: k + 1 });
  }
  return { key, outline: base, surface: { v: new Float32Array(v), i: new Uint32Array(idx) }, tiles: new Float32Array(tiles) };
}

interface Rim { p: Path; snug?: () => number[]; out: Path; eave: number; x0: number; x1: number; z0: number; z1: number }
/** Buildings of up to this many rooms get one roof. In bigger ones every room has its own part, so that a change stays local. */
const WHOLE = 6;

const before = (a: Path, b: Path) => {
  if (a.length !== b.length) return a.length - b.length;
  for (let i = 0; i < a.length; i++) { const d = a[i].X - b[i].X || a[i].Y - b[i].Y; if (d) return d; }
  return 0;
};
/** Distance between two outlines in metres, 0 if they overlap. */
function apart(a: Path, b: Path): number {
  const inside = (p: Path, q: Path) => inPath(p, q[0].X / SCALE, q[0].Y / SCALE);
  if (inside(a, b) || inside(b, a)) return 0;
  let best = Infinity;
  for (const [p, q] of [[a, b], [b, a]]) for (let i = 0; i < p.length; i++) {
    const s = p[i], t = p[(i + 1) % p.length], x0 = Math.min(s.X, t.X), x1 = Math.max(s.X, t.X), z0 = Math.min(s.Y, t.Y), z1 = Math.max(s.Y, t.Y);
    for (let j = 0; j < q.length; j++) {
      const u = q[j], v = q[(j + 1) % q.length], g = Math.max(x0 - Math.max(u.X, v.X), Math.min(u.X, v.X) - x1, z0 - Math.max(u.Y, v.Y), Math.min(u.Y, v.Y) - z1);
      if (g > 0 && g * g >= best) continue;
      best = Math.min(best, distSeg2(u.X, u.Y, s.X, s.Y, t.X, t.Y));
      const side = (m: typeof s, n: typeof s, o: typeof s) => (n.X - m.X) * (o.Y - m.Y) - (n.Y - m.Y) * (o.X - m.X);
      if (side(s, t, u) * side(s, t, v) < 0 && side(u, v, s) * side(u, v, t) < 0) return 0;
    }
  }
  return Math.sqrt(best) / SCALE;
}

/** Outlines with eaves of this share of their full width, in one piece. */
const eaves = (rims: readonly Rim[], share: number): Paths => {
  const all = rims.flatMap((e) => offset([e.p], e.eave * share, jtMiter, 2));
  return boolean(ctUnion, all, []);
};
/** Open ground, big enough to matter, that these outlines close in. */
const yards = (p: Paths): Paths => p.filter((q) => area(q) < -YARD);
const YARD = 0.3;
/**
 * Where eaves meet across a gateway, the yard behind it would disappear under the roof. Pull them
 * back in the yard and the gateway, just enough to keep the way in open to the sky.
 */
function opened(rims: readonly Rim[], full: Paths, tries = 0): Paths {
  const outer = (p: Paths) => p.filter((q) => area(q) > 0);
  let out = full;
  if (!yards(out).length) return outer(out);
  let a = 0, b = 1;
  for (let i = 0; i < 6; i++) { const m = (a + b) / 2; if (yards(eaves(rims, m)).length) b = m; else a = m; }
  if (!a) {
    // Sharp corners reach a little past the walls, and may be all that closes it. Or it is the small margin around the walls.
    if (tries > 1) return outer(out);
    const close = rims.flatMap((e) => (tries ? offset([e.p], -0.06, jtMiter, 2) : [e.snug ? toPath(e.snug()) : e.p]).map((p) => ({ ...e, p, eave: e.eave + (tries ? 0.06 : 0) })));
    return opened(close, full, tries + 1);
  }
  const small = eaves(rims, a * 0.75);
  for (let far = 0.3; far < 12 && yards(out).length; far += 0.3) {
    const hole = yards(out).map((q) => q.slice().reverse());
    const free = boolean(ctDifference, offset(hole, far, jtMiter, 2), small);
    // Only what the yard leads to, not the other side of the house.
    const mine = free.filter((q) => area(q) < 0 || boolean(ctIntersection, [q], hole).length);
    const next = boolean(ctDifference, full, mine);
    if (!yards(next).length) out = next;
  }
  return outer(out);
}

export class Roofs {
  private rims = new Map<Room, Rim>();
  private gaps = new Map<string, number>();
  private made = new Map<string, Roof[]>();
  private shapes = new Map<string, Roof>();

  *update(rooms: Room[]): Generator<void, readonly Roof[]> {
    const rims = new Map<Room, Rim>(), gaps = new Map<string, number>(), made = new Map<string, Roof[]>(), out: Roof[] = [];
    for (const r of rooms) {
      let e = this.rims.get(r);
      if (!e) {
        e = { p: toPath(r.outline), snug: r.snug, out: [], eave: 0, x0: Infinity, x1: -Infinity, z0: Infinity, z1: -Infinity };
        for (const q of e.p) { e.x0 = Math.min(e.x0, q.X); e.x1 = Math.max(e.x1, q.X); e.z0 = Math.min(e.z0, q.Y); e.z1 = Math.max(e.z1, q.Y); }
      }
      rims.set(r, e);
    }
    this.rims = rims;
    // Rooms that share a wall belong to one building. Between buildings the eaves meet halfway.
    const list = [...rims], up = list.map((_, i) => i), root = (i: number): number => (up[i] === i ? i : (up[i] = root(up[i])));
    const eave = list.map(() => OVERHANG), M = 2 * OVERHANG * SCALE, near: number[][] = list.map(() => []), pairs: [number, number, number][] = [];
    for (let i = 0; i < list.length; i++) for (let j = 0; j < i; j++) {
      const a = list[i][1], b = list[j][1];
      if (a.x0 > b.x1 + M || b.x0 > a.x1 + M || a.z0 > b.z1 + M || b.z0 > a.z1 + M) continue;
      const key = `${list[i][0].id},${list[j][0].id}`, g = this.gaps.get(key) ?? this.gaps.get(`${list[j][0].id},${list[i][0].id}`) ?? apart(a.p, b.p);
      gaps.set(key, g); pairs.push([i, j, g]); near[i].push(j); near[j].push(i);
      if (g < 0.02) up[root(i)] = root(j);
    }
    this.gaps = gaps;
    for (const [i, j, g] of pairs) if (root(i) !== root(j)) { const e = Math.max(0.004, g / 2 - 0.004); eave[i] = Math.min(eave[i], e); eave[j] = Math.min(eave[j], e); }
    list.forEach(([, e], i) => {
      if (e.eave !== eave[i]) { e.eave = eave[i]; e.out = opened([e], offset([e.p], eave[i], jtMiter, 2)).sort((a, b) => area(b) - area(a))[0]; }
    });
    const name = (i: number) => `${list[i][0].id}@${eave[i]}`;
    const make = function* (this: Roofs, key: string, shape: () => Paths): Generator<void> {
      let roofs = this.made.get(key);
      if (!roofs) {
        roofs = [];
        yield;
        for (const p of shape()) if (area(p) > 0.003) { const q = simplify(p); if (q.length < 3) continue;
          // The rooms around may have changed without changing this shape.
          const id = q.map((c) => `${c.X},${c.Y}`).join();
          roofs.push(this.shapes.get(id) ?? (yield* build(id, q)));
        }
        this.made.set(key, roofs);
      }
      made.set(key, roofs); out.push(...roofs);
    }.bind(this);
    const sets = new Map<number, number[]>();
    list.forEach((_, i) => { const r = root(i); let s = sets.get(r); if (!s) sets.set(r, (s = [])); s.push(i); });
    for (const s of sets.values()) {
      if (s.length <= WHOLE) {
        // A stable order, whatever order the rooms were found in.
        const mine = s.map((i) => list[i][1]).sort((a, b) => before(a.out, b.out) || before(a.p, b.p)), paths = mine.map((e) => e.out);
        yield* make(s.map(name).sort().join('+'), () => (paths.length > 1 ? opened(mine, boolean(ctUnion, paths, [])) : paths));
      } else for (const i of s) {
        // Each spot belongs to the first room whose eaves reach it. A little overlap hides the seam,
        const me = list[i][1], first = near[i].filter((j) => root(j) === root(i) && before(list[j][1].p, me.p) < 0);
        yield* make(`${name(i)}<${first.map(name).sort().join()}`, () => {
          if (!first.length) return [me.out];
          // but nowhere past the eaves, or a narrow way into a yard would close again.
          const others = first.map((j) => list[j][1].out).sort(before), part = boolean(ctDifference, [me.out], others), grown = offset(part, 0.06, jtMiter, 2);
          const holes = (p: Paths) => p.filter((q) => area(q) < -YARD).length;
          return holes(grown) > holes(part) ? boolean(ctIntersection, grown, [me.out, ...others]) : grown;
        });
      }
    }
    this.made = made;
    this.shapes = new Map(out.map((r) => [r.key, r]));
    return out;
  }
}
