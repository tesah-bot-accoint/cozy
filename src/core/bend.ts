// Stones are drawn with flat faces. Where the ground under a wall bends, a long stone would stay straight
// between its corners while the joint above it bends elsewhere. The ground is made of flat triangles on a grid,
// so a face cut along the lines of that grid lies on it exactly.
import { GAP } from './constants.ts';
import { STEP } from './ground.ts';

/** Nothing is further than this from where it belongs. Two stones may stray towards each other, so it is less than half a joint. */
export const CLOSE = GAP * 0.48;
/** Corners this close to a line, in steps of the grid, count as on it. */
const ON = 1e-4;
/** The ground bends along three kinds of lines: across, along, and the slanted one in each square. All are whole numbers here. */
const line = (kind: number, x: number, z: number) => (kind === 0 ? x : kind === 1 ? z : x + z) / STEP;

/** How far does a straight line on the ground stray from the ground? The same from both ends. */
export function strays(at: (x: number, z: number) => number, ax: number, az: number, bx: number, bz: number): number {
  let most = 0, a = NaN, b = 0;
  for (let kind = 0; kind < 3; kind++) {
    const p = line(kind, ax, az), q = line(kind, bx, bz), to = Math.max(p, q) - ON;
    for (let k = Math.ceil(Math.min(p, q) + ON); k <= to; k++) {
      if (a !== a) { a = at(ax, az); b = at(bx, bz); }
      const t = (k - p) / (q - p); most = Math.max(most, Math.abs(a + (b - a) * t - at(ax + (bx - ax) * t, az + (bz - az) * t)));
    }
  }
  return most;
}
/** Cut faces that stray from the ground. Each corner has `stride` numbers, x, y and z first. Null if all is well as it is. */
export function bend(v: Float32Array, index: ArrayLike<number>, stride: number, at: (x: number, z: number) => number): { v: Float32Array; i: Uint32Array } | null {
  const extra: number[] = [], out: number[] = [], n = v.length / stride, get = (p: number, k: number) => (p < n ? v[p * stride + k] : extra[(p - n) * stride + k]);
  // Triangles that share corners are one face, and are cut together or not at all: no cracks open between them.
  const face = Int32Array.from({ length: n }, (_, i) => i), root = (p: number) => { while (face[p] !== p) p = face[p] = face[face[p]]; return p; };
  for (let q = 0; q < index.length; q += 3) { const r = root(index[q]); face[root(index[q + 1])] = r; face[root(index[q + 2])] = r; }
  const bent = new Uint8Array(n), known = new Set<number>(); let any = false;
  for (let q = 0; q < index.length; q += 3) for (let e = 0; e < 3; e++) {
    const a = index[q + e], b = index[q + ((e + 1) % 3)], r = root(a), key = Math.min(a, b) * n + Math.max(a, b); if (bent[r] || known.has(key)) continue;
    known.add(key); if (strays(at, v[a * stride], v[a * stride + 2], v[b * stride], v[b * stride + 2]) > CLOSE) bent[r] = 1, any = true;
  }
  if (!any) return null;
  const cuts = new Map<string, number>();
  /** The corner where the line k of this kind crosses a side. Whoever shares the side shares the corner. */
  const cross = (a: number, b: number, kind: number, k: number): number => {
    if (a > b) [a, b] = [b, a];
    const key = `${a},${b},${kind},${k}`; let m = cuts.get(key); if (m !== undefined) return m;
    const p = line(kind, get(a, 0), get(a, 2)), q = line(kind, get(b, 0), get(b, 2)), t = (k - p) / (q - p); m = n + extra.length / stride;
    for (let c = 0; c < stride; c++) extra.push(get(a, c) + (get(b, c) - get(a, c)) * t);
    cuts.set(key, m); return m;
  };
  for (let q = 0; q < index.length; q += 3) {
    if (!bent[root(index[q])]) { out.push(index[q], index[q + 1], index[q + 2]); continue; }
    let parts: number[][] = [[index[q], index[q + 1], index[q + 2]]];
    for (let kind = 0; kind < 3; kind++) {
      const next: number[][] = [];
      for (let part of parts) {
        let side = part.map((p) => line(kind, get(p, 0), get(p, 2))); const last = Math.max(...side) - ON;
        for (let k = Math.ceil(Math.min(...side) + ON); k <= last; k++) {
          // What lies below the line is done, the rest goes on to the next one.
          const low: number[] = [], high: number[] = [];
          part.forEach((a, i) => {
            const j = (i + 1) % part.length, p = side[i] - k, r = side[j] - k, s = Math.abs(p) < ON ? 0 : p, t = Math.abs(r) < ON ? 0 : r;
            if (s <= 0) low.push(a); if (s >= 0) high.push(a);
            if (s * t < 0) { const m = cross(a, part[j], kind, k); low.push(m); high.push(m); }
          });
          if (low.length > 2) next.push(low);
          part = high; side = part.map((p) => line(kind, get(p, 0), get(p, 2)));
        }
        if (part.length > 2) next.push(part);
      }
      parts = next;
    }
    for (const part of parts) for (let i = 2; i < part.length; i++) out.push(part[0], part[i - 1], part[i]);
  }
  const all = new Float32Array(v.length + extra.length); all.set(v); all.set(extra, v.length);
  return { v: all, i: new Uint32Array(out) };
}
