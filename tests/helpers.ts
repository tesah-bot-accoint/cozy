// Independent checks: nothing here reuses the engine's own packing code.
import ClipperLib from 'clipper-lib';
import type { Stone } from '../src/core/stones.ts';
import type { World } from '../src/core/world.ts';
import { WALL_THICKNESS, WALL_HEIGHT } from '../src/core/constants.ts';
import type { Doc } from '../src/core/doc.ts';

const S = 1e5;
export type P = [number, number];

const toPath = (f: ArrayLike<number>) => {
  const out: { X: number; Y: number }[] = [];
  for (let i = 0; i < f.length; i += 2) out.push({ X: Math.round(f[i] * S), Y: Math.round(f[i + 1] * S) });
  return out;
};

export function overlapArea(a: Stone, b: Stone): number {
  const c = new ClipperLib.Clipper();
  c.AddPaths([a.outer, ...a.holes].map(toPath), ClipperLib.PolyType.ptSubject, true);
  c.AddPaths([b.outer, ...b.holes].map(toPath), ClipperLib.PolyType.ptClip, true);
  const out: { X: number; Y: number }[][] = [];
  c.Execute(ClipperLib.ClipType.ctIntersection, out, 0, 0);
  return out.reduce((s, p) => s + ClipperLib.Clipper.Area(p), 0) / (S * S);
}

interface Box { x0: number; x1: number; z0: number; z1: number }
export function bbox(f: ArrayLike<number>): Box {
  const b = { x0: Infinity, x1: -Infinity, z0: Infinity, z1: -Infinity };
  for (let i = 0; i < f.length; i += 2) {
    b.x0 = Math.min(b.x0, f[i]); b.x1 = Math.max(b.x1, f[i]);
    b.z0 = Math.min(b.z0, f[i + 1]); b.z1 = Math.max(b.z1, f[i + 1]);
  }
  return b;
}

/** Every pair of stones that share volume. */
export function overlaps(stones: Stone[]): string[] {
  const bad: string[] = [];
  const items = stones.map((s) => ({ s, b: bbox(s.outer) })).sort((a, b) => a.b.x0 - b.b.x0);
  for (let i = 0; i < items.length; i++) {
    for (let j = i + 1; j < items.length && items[j].b.x0 < items[i].b.x1; j++) {
      const A = items[i], B = items[j];
      if (A.b.z0 >= B.b.z1 || B.b.z0 >= A.b.z1) continue;
      if (A.s.y0 >= B.s.y1 - 1e-9 || B.s.y0 >= A.s.y1 - 1e-9) continue;
      const area = overlapArea(A.s, B.s);
      if (area > 1e-7) bad.push(`${A.s.key} x ${B.s.key}: ${area}`);
    }
  }
  return bad;
}

export function distSeg(x: number, z: number, ax: number, az: number, bx: number, bz: number): number {
  const dx = bx - ax, dz = bz - az, l = dx * dx + dz * dz;
  const t = l ? Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / l)) : 0;
  return Math.hypot(x - ax - t * dx, z - az - t * dz);
}

export function distToWalls(doc: Doc, x: number, z: number, skip?: number): number {
  let d = Infinity;
  for (const w of doc.walls) {
    if (w.id === skip) continue;
    const n = w.pts.length;
    for (let i = 0; i < (w.closed ? n : n - 1); i++) {
      const a = w.pts[i], b = w.pts[(i + 1) % n];
      d = Math.min(d, distSeg(x, z, a[0], a[1], b[0], b[1]));
    }
  }
  return d;
}

export function inRing(f: ArrayLike<number>, x: number, z: number): boolean {
  let c = false;
  for (let i = 0, j = f.length - 2; i < f.length; j = i, i += 2) {
    if (f[i + 1] > z !== f[j + 1] > z && x < ((f[j] - f[i]) * (z - f[i + 1])) / (f[j + 1] - f[i + 1]) + f[i]) c = !c;
  }
  return c;
}
export const inStone = (s: Stone, x: number, z: number) => inRing(s.outer, x, z) && !s.holes.some((h) => inRing(h, x, z));

export function distStone(s: Stone, x: number, z: number): number {
  if (inStone(s, x, z)) return 0;
  let d = Infinity;
  for (const f of [s.outer, ...s.holes]) {
    for (let i = 0, j = f.length - 2; i < f.length; j = i, i += 2) d = Math.min(d, distSeg(x, z, f[j], f[j + 1], f[i], f[i + 1]));
  }
  return d;
}

export function averageStoneSize(stones: Stone[]): number {
  // The strictest reading of "an average stone": its smallest average dimension, the height.
  return stones.reduce((s, q) => s + (q.y1 - q.y0), 0) / stones.length;
}

/**
 * Largest gap found inside the walls, as a diameter. Samples the ideal wall body
 * (everything within half a thickness of a centreline) and measures the distance
 * to the nearest stone at that height. `cut` removes openings.
 */
export function widestGap(doc: Doc, stones: Stone[], step = 0.03, cut?: (x: number, y: number, z: number) => boolean): { gap: number; at: string } {
  const cell = 0.5;
  const grid = new Map<string, Stone[]>();
  for (const s of stones) {
    const b = bbox(s.outer);
    for (let i = Math.floor((b.x0 - 0.1) / cell); i <= Math.floor((b.x1 + 0.1) / cell); i++)
      for (let j = Math.floor((b.z0 - 0.1) / cell); j <= Math.floor((b.z1 + 0.1) / cell); j++) {
        const k = i + ',' + j;
        let g = grid.get(k); if (!g) grid.set(k, (g = [])); g.push(s);
      }
  }
  let worst = 0, at = '';
  const heights = [...new Set(stones.flatMap((s) => [(s.y0 + s.y1) / 2]).map((y) => Math.round(y * 20) / 20))];
  const seen = new Set<string>();
  for (const w of doc.walls) {
    const n = w.pts.length;
    for (let i = 0; i < (w.closed ? n : n - 1); i++) {
      const a = w.pts[i], b = w.pts[(i + 1) % n];
      const R = WALL_THICKNESS / 2;
      for (let x = Math.floor((Math.min(a[0], b[0]) - R) / step) * step; x <= Math.max(a[0], b[0]) + R; x += step)
        for (let z = Math.floor((Math.min(a[1], b[1]) - R) / step) * step; z <= Math.max(a[1], b[1]) + R; z += step) {
          if (distSeg(x, z, a[0], a[1], b[0], b[1]) > R - 0.004) continue;
          const id = Math.round(x / step) + ',' + Math.round(z / step);
          if (seen.has(id)) continue; seen.add(id);
          const near = grid.get(Math.floor(x / cell) + ',' + Math.floor(z / cell)) ?? [];
          for (const y of heights) {
            if (cut?.(x, y, z)) continue;
            let d = Infinity;
            for (const s of near) {
              const dy = Math.max(0, s.y0 - y, y - s.y1);
              if (dy >= d) continue;
              const h = distStone(s, x, z);
              d = Math.min(d, Math.hypot(h, dy));
              if (d === 0) break;
            }
            if (2 * d > worst) { worst = 2 * d; at = `${x.toFixed(3)},${y.toFixed(2)},${z.toFixed(3)}`; }
          }
        }
    }
  }
  return { gap: worst, at };
}

/** How far any stone corner sticks out of the ideal wall body. */
export function worstPoke(doc: Doc, stones: Stone[]): number {
  let worst = 0;
  for (const s of stones) {
    if (s.y0 < -1e-9 || s.y1 > WALL_HEIGHT + 1e-9) return Infinity;
    for (let i = 0; i < s.outer.length; i += 2) worst = Math.max(worst, distToWalls(doc, s.outer[i], s.outer[i + 1]) - WALL_THICKNESS / 2);
  }
  return worst;
}

export function fingerprint(world: World): string {
  return world.stones().map((s) => `${s.key}|${s.y0}|${s.y1}|${s.outer.join()}|${s.holes.join(';')}`).sort().join('\n');
}

export const line = (ax: number, az: number, bx: number, bz: number, n = 40): P[] =>
  Array.from({ length: n + 1 }, (_, i) => [ax + ((bx - ax) * i) / n, az + ((bz - az) * i) / n] as P);
export const arc = (cx: number, cz: number, r: number, a0: number, a1: number, n = 60): P[] =>
  Array.from({ length: n + 1 }, (_, i) => { const a = a0 + ((a1 - a0) * i) / n; return [cx + r * Math.cos(a), cz + r * Math.sin(a)] as P; });
export const poly = (...c: P[]): P[] => c.slice(1).flatMap((p, i) => line(c[i][0], c[i][1], p[0], p[1], 25));

export function mulberry(a: number) {
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
/** A wobbly random stroke. */
export function scribble(rnd: () => number, size: number, steps: number): P[] {
  let x = (rnd() - 0.5) * size, z = (rnd() - 0.5) * size, a = rnd() * 6.28, turn = 0;
  const out: P[] = [];
  for (let i = 0; i < steps; i++) {
    out.push([x, z]);
    turn = turn * 0.9 + (rnd() - 0.5) * 0.25; a += turn;
    x += Math.cos(a) * 0.15; z += Math.sin(a) * 0.15;
  }
  return out;
}
