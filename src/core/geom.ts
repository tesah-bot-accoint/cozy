import type { Pt } from './doc.ts';

/** Math.hypot, but many times faster. */
export const len = (x: number, z: number) => Math.sqrt(x * x + z * z);

export function distSeg2(x: number, z: number, ax: number, az: number, bx: number, bz: number): number {
  const dx = bx - ax, dz = bz - az, l = dx * dx + dz * dz;
  let t = l > 0 ? ((x - ax) * dx + (z - az) * dz) / l : 0;
  t = t < 0 ? 0 : t > 1 ? 1 : t;
  const ex = x - ax - t * dx, ez = z - az - t * dz;
  return ex * ex + ez * ez;
}

export interface Near { d: number; x: number; z: number; s: number; tx: number; tz: number }
/** Closest point on a path, with its arc length and direction. */
export function nearestOnPath(pts: readonly Pt[], closed: boolean, x: number, z: number): Near {
  const best: Near = { d: Infinity, x: 0, z: 0, s: 0, tx: 1, tz: 0 };
  let s = 0;
  const n = pts.length;
  for (let i = 0; i < (closed ? n : n - 1); i++) {
    const a = pts[i], b = pts[(i + 1) % n];
    const dx = b[0] - a[0], dz = b[1] - a[1], l = len(dx, dz);
    if (l === 0) continue;
    const t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (z - a[1]) * dz) / (l * l)));
    const px = a[0] + t * dx, pz = a[1] + t * dz, d = len(x - px, z - pz);
    if (d < best.d) { best.d = d; best.x = px; best.z = pz; best.s = s + t * l; best.tx = dx / l; best.tz = dz / l; }
    s += l;
  }
  return best;
}

export function pathLength(pts: readonly Pt[], closed = false): number {
  let s = 0;
  for (let i = 1; i < pts.length; i++) s += len(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
  if (closed && pts.length) s += len(pts[0][0] - pts[pts.length - 1][0], pts[0][1] - pts[pts.length - 1][1]);
  return s;
}

export function inRing(f: ArrayLike<number>, x: number, z: number): boolean {
  let c = false;
  for (let i = 0, j = f.length - 2; i < f.length; j = i, i += 2) {
    if (f[i + 1] > z !== f[j + 1] > z && x < ((f[j] - f[i]) * (z - f[i + 1])) / (f[j + 1] - f[i + 1]) + f[i]) c = !c;
  }
  return c;
}

/** Signed area; positive when x→z turns left (counter-clockwise in the x,z plane). */
export function ringArea(f: ArrayLike<number>): number {
  let a = 0;
  for (let i = 0, j = f.length - 2; i < f.length; j = i, i += 2) a += f[j] * f[i + 1] - f[i] * f[j + 1];
  return a / 2;
}

/**
 * Keep the part of a tagged ring where (p - m)·n <= 0. tags[i] belongs to the edge
 * that starts at vertex i; edges made by the cut get `tag`.
 */
export function clipHalfPlane(ring: number[], tags: number[], mx: number, mz: number, nx: number, nz: number, out: number[], outTags: number[], tag = 1): void {
  out.length = 0; outTags.length = 0;
  const n = ring.length;
  if (!n) return;
  let ax = ring[n - 2], az = ring[n - 1], da = (ax - mx) * nx + (az - mz) * nz, ta = tags[n / 2 - 1];
  for (let i = 0; i < n; i += 2) {
    const bx = ring[i], bz = ring[i + 1], db = (bx - mx) * nx + (bz - mz) * nz;
    if (da <= 0) { out.push(ax, az); outTags.push(ta); }
    if (da <= 0 !== db <= 0) {
      const t = da / (da - db);
      out.push(ax + (bx - ax) * t, az + (bz - az) * t);
      outTags.push(da <= 0 ? tag : ta);
    }
    ax = bx; az = bz; da = db; ta = tags[i / 2];
  }
}

export function rdp(p: Pt[], eps: number): Pt[] {
  if (p.length < 3) return p.slice();
  const keep = new Uint8Array(p.length); keep[0] = keep[p.length - 1] = 1;
  const stack: [number, number][] = [[0, p.length - 1]];
  while (stack.length) {
    const [a, b] = stack.pop()!;
    let worst = eps * eps, at = -1;
    for (let i = a + 1; i < b; i++) {
      const d = distSeg2(p[i][0], p[i][1], p[a][0], p[a][1], p[b][0], p[b][1]);
      if (d > worst) { worst = d; at = i; }
    }
    if (at > 0) { keep[at] = 1; stack.push([a, at], [at, b]); }
  }
  return p.filter((_, i) => keep[i]);
}

/** A ring whose edges carry tags: 1 where a cut was made, 0 on the original outline. */
export interface Ring { p: number[]; t: number[] }
interface Chain extends Ring { enter: number; exit: number; used: boolean }

/**
 * Cut a region (outer rings counter-clockwise, holes clockwise) by a line and keep the
 * side where (p - m)·n <= 0. Unlike clipHalfPlane this splits concave shapes properly
 * instead of leaving zero-width bridges along the cut.
 */
export function cutRegion(rings: Ring[], mx: number, mz: number, nx: number, nz: number): Ring[] {
  const out: Ring[] = [], chains: Chain[] = [], d: number[] = [];
  for (const ring of rings) {
    const { p, t } = ring, n = t.length;
    let ins = 0, start = -1;
    d.length = 0;
    for (let i = 0; i < n; i++) { const e = (p[2 * i] - mx) * nx + (p[2 * i + 1] - mz) * nz; d.push(e); if (e <= 0) ins++; }
    if (ins === n) { out.push(ring); continue; }
    if (!ins) continue;
    for (let i = 0; i < n && start < 0; i++) if (d[i] <= 0 && d[(i + n - 1) % n] > 0) start = i;
    let c: Chain | null = null;
    for (let k = 0; k < n; k++) {
      const i = (start + k) % n, h = (i + n - 1) % n, j = (i + 1) % n;
      if (d[i] > 0) continue;
      if (d[h] > 0) {
        const u = d[h] / (d[h] - d[i]), x = p[2 * h] + (p[2 * i] - p[2 * h]) * u, z = p[2 * h + 1] + (p[2 * i + 1] - p[2 * h + 1]) * u;
        c = { p: [x, z], t: [t[h]], enter: z * nx - x * nz, exit: 0, used: false };
        chains.push(c);
      }
      c!.p.push(p[2 * i], p[2 * i + 1]); c!.t.push(t[i]);
      if (d[j] > 0) {
        const u = d[i] / (d[i] - d[j]), x = p[2 * i] + (p[2 * j] - p[2 * i]) * u, z = p[2 * i + 1] + (p[2 * j + 1] - p[2 * i + 1]) * u;
        c!.p.push(x, z); c!.t.push(1); c!.exit = z * nx - x * nz;
      }
    }
  }
  if (chains.length === 1) { out.push(chains[0]); return out; }
  if (!chains.length) return out;
  // Along the cut, each exit joins the next entry.
  const exits = chains.slice().sort((a, b) => a.exit - b.exit), enters = chains.slice().sort((a, b) => a.enter - b.enter);
  for (const c of chains) {
    if (c.used) continue;
    const r: Ring = { p: [], t: [] };
    for (let q = c; !q.used; q = enters[exits.indexOf(q)]) { q.used = true; r.p.push(...q.p); r.t.push(...q.t); }
    out.push(r);
  }
  return out;
}
