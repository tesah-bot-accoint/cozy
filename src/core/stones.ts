import earcut from 'earcut';
import { len } from './geom.ts';
import { hash } from './rng.ts';

export interface Stone {
  key: string;
  course: number;
  y0: number;
  y1: number;
  /** Plan outline, flat [x, z, x, z, ...], counter-clockwise. */
  outer: number[];
  holes: number[][];
}
/**
 * Mesh piece: a range of a big shared block, because thousands of small arrays are slow to make.
 * Vertices are 13 floats: position, normal, colour, (u, v, w, h) on the face.
 */
export interface Piece { v: Float32Array; i: Uint32Array; v0: number; v1: number; i0: number; i1: number }
export const STRIDE = 13;

const BLOCK = 1 << 18;
// Filled from fv / fi onwards. nv and ni count within the piece being written.
let V = new Float32Array(BLOCK), I = new Uint32Array(BLOCK >> 2), fv = 0, fi = 0, nv = 0, ni = 0;
export function beginPiece() { nv = 0; ni = 0; }
export function endPiece(): Piece {
  const p = { v: V, i: I, v0: fv, v1: fv + nv * STRIDE, i0: fi, i1: fi + ni };
  fv = p.v1; fi = p.i1;
  return p;
}
function vert(x: number, y: number, z: number, nx: number, ny: number, nz: number, r: number, g: number, b: number, u: number, v: number, w: number, h: number): number {
  let o = fv + nv * STRIDE;
  if (o + STRIDE > V.length) {
    const t = new Float32Array(Math.max(BLOCK, nv * STRIDE * 2));
    t.set(V.subarray(fv, o)); V = t; o = nv * STRIDE; fv = 0;
  }
  V[o++] = x; V[o++] = y; V[o++] = z; V[o++] = nx; V[o++] = ny; V[o++] = nz;
  V[o++] = r; V[o++] = g; V[o++] = b; V[o++] = u; V[o++] = v; V[o++] = w; V[o] = h;
  return nv++;
}
function tri(a: number, b: number, c: number) {
  let o = fi + ni;
  if (o + 3 > I.length) { const t = new Uint32Array(Math.max(BLOCK >> 2, ni * 2)); t.set(I.subarray(fi, o)); I = t; o = ni; fi = 0; }
  I[o] = a; I[o + 1] = b; I[o + 2] = c; ni += 3;
}

// Rosy sandstone with a few cool slate-blue and pale cream stones mixed in.
const PALETTE = [
  [0.79, 0.62, 0.55], [0.83, 0.68, 0.59], [0.74, 0.57, 0.53], [0.86, 0.75, 0.66],
  [0.77, 0.65, 0.61], [0.67, 0.61, 0.65], [0.61, 0.61, 0.69], [0.81, 0.64, 0.52],
];
export function stoneColor(a: number, b: number, c: number, d: number): [number, number, number] {
  const p = PALETTE[Math.floor(hash(a, b, c, d) * PALETTE.length)], k = 0.9 + 0.2 * hash(d, c, b, a);
  return [p[0] * k, p[1] * k, p[2] * k];
}

function isConvex(f: number[]): boolean {
  const n = f.length;
  for (let i = 0; i < n; i += 2) {
    const j = (i + 2) % n, k = (i + 4) % n;
    if ((f[j] - f[i]) * (f[k + 1] - f[j + 1]) - (f[j + 1] - f[i + 1]) * (f[k] - f[j]) < -1e-9) return false;
  }
  return true;
}

const JOINT = 0.42; // how dark the hidden faces between stones are

function sides(f: number[], tags: number[], y0: number, y1: number, col: readonly number[]) {
  const n = tags.length, h = y1 - y0;
  const dx: number[] = [], dz: number[] = [], lens: number[] = [];
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n, x = f[j * 2] - f[i * 2], z = f[j * 2 + 1] - f[i * 2 + 1], l = len(x, z) || 1e-9;
    dx.push(x / l); dz.push(z / l); lens.push(l);
  }
  // Does edge i continue smoothly into the next one as the same stone face?
  const flows = (i: number) => { const j = (i + 1) % n; return !tags[i] && !tags[j] && dx[i] * dx[j] + dz[i] * dz[j] > 0.82; };
  let start = 0;
  while (start < n && flows((start + n - 1) % n)) start++;
  if (start === n) start = 0;
  for (let done = 0; done < n;) {
    const first = (start + done) % n;
    let k = 1, w = lens[first];
    while (done + k < n && flows((first + k - 1) % n)) { w += lens[(first + k) % n]; k++; }
    const joint = tags[first] === 1, m = joint ? JOINT : 1;
    const r = col[0] * m, g = col[1] * m, b = col[2] * m;
    let u = 0, prev = -1;
    for (let q = 0; q <= k; q++) {
      const e = (first + Math.min(q, k - 1)) % n, p = (first + Math.max(0, q - 1)) % n, at = ((first + q) % n) * 2;
      let nx = dz[e] + dz[p], nz = -dx[e] - dx[p]; const l = len(nx, nz) || 1; nx /= l; nz /= l;
      const lo = vert(f[at], y0, f[at + 1], nx, 0, nz, r, g, b, u, 0, w, h);
      vert(f[at], y1, f[at + 1], nx, 0, nz, r, g, b, u, h, w, h);
      if (prev >= 0) { tri(prev, prev + 1, lo + 1); tri(prev, lo + 1, lo); }
      prev = lo; u += lens[(first + q) % n];
    }
    done += k;
  }
}

function caps(outer: number[], holes: number[][], y: number, up: boolean, col: readonly number[], m: number) {
  const r = col[0] * m, g = col[1] * m, b = col[2] * m, base = nv, ny = up ? 1 : -1;
  const all = holes.length ? outer.concat(...holes) : outer;
  for (let i = 0; i < all.length; i += 2) vert(all[i], y, all[i + 1], 0, ny, 0, r, g, b, 1, 1, 2, 2);
  if (!holes.length && isConvex(outer)) {
    for (let i = 1; i < outer.length / 2 - 1; i++) up ? tri(base, base + i + 1, base + i) : tri(base, base + i, base + i + 1);
    return;
  }
  const at: number[] = []; let o = outer.length / 2;
  for (const h of holes) { at.push(o); o += h.length / 2; }
  const t = earcut(all, at.length ? at : undefined, 2);
  for (let i = 0; i < t.length; i += 3) {
    const a = t[i], p = t[i + 1], q = t[i + 2];
    const cw = (all[p * 2] - all[a * 2]) * (all[q * 2 + 1] - all[a * 2 + 1]) - (all[p * 2 + 1] - all[a * 2 + 1]) * (all[q * 2] - all[a * 2]) < 0;
    cw === up ? tri(base + a, base + p, base + q) : tri(base + a, base + q, base + p);
  }
}

/** Append one stone to the current piece. lit = its top (or underside) can be seen. */
export function emitStone(s: Stone, tags: number[][], col: readonly number[], topLit: boolean, bottomLit: boolean) {
  sides(s.outer, tags[0], s.y0, s.y1, col);
  s.holes.forEach((h, i) => sides(h, tags[i + 1], s.y0, s.y1, col));
  caps(s.outer, s.holes, s.y1, true, col, topLit ? 1 : JOINT);
  if (s.y0 > 0) caps(s.outer, s.holes, s.y0, false, col, bottomLit ? 0.9 : JOINT);
}

/** Join pieces into one buffer. */
export function mergePieces(list: Piece[]): { v: Float32Array; i: Uint32Array } {
  let a = 0, b = 0;
  for (const p of list) { a += p.v1 - p.v0; b += p.i1 - p.i0; }
  const v = new Float32Array(a), idx = new Uint32Array(b);
  a = 0; b = 0;
  for (const p of list) {
    v.set(p.v.subarray(p.v0, p.v1), a);
    const o = a / STRIDE, src = p.i, n = p.i1;
    for (let k = p.i0; k < n; k++) idx[b++] = src[k] + o;
    a += p.v1 - p.v0;
  }
  return { v, i: idx };
}
