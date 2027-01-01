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
export function cutRegion(rings: Ring[], mx: number, mz: number, nx: number, nz: number, tag = 1): Ring[] {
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
        c!.p.push(x, z); c!.t.push(tag); c!.exit = z * nx - x * nz;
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

const insideAll = (rings: Ring[], x: number, z: number) => { let c = false; for (const r of rings) if (inRing(r.p, x, z)) c = !c; return c; };

/**
 * Union of two regions in general position. Returns null when edges touch, overlap or cross
 * too close to a corner to be sure; the caller then uses the slower integer library.
 */
export function uniteRegions(A: Ring[], B: Ring[]): Ring[] | null {
  interface Cross { x: number; z: number; ra: number; rb: number; pa: number; pb: number; aOut: boolean; used: boolean }
  const all: Cross[] = [];
  let bx0 = Infinity, bx1 = -Infinity, bz0 = Infinity, bz1 = -Infinity;
  for (const r of B) for (let i = 0; i < r.p.length; i += 2) { bx0 = Math.min(bx0, r.p[i]); bx1 = Math.max(bx1, r.p[i]); bz0 = Math.min(bz0, r.p[i + 1]); bz1 = Math.max(bz1, r.p[i + 1]); }
  const E = 1e-6;
  for (let ra = 0; ra < A.length; ra++) {
    const a = A[ra].p, n = a.length;
    for (let i = 0; i < n; i += 2) {
      const ax = a[i], az = a[i + 1], cx = a[(i + 2) % n], cz = a[(i + 3) % n];
      const x0 = ax < cx ? ax : cx, x1 = ax < cx ? cx : ax, z0 = az < cz ? az : cz, z1 = az < cz ? cz : az;
      if (x1 < bx0 || x0 > bx1 || z1 < bz0 || z0 > bz1) continue;
      const dx = cx - ax, dz = cz - az;
      for (let rb = 0; rb < B.length; rb++) {
        const b = B[rb].p, m = b.length;
        let px = b[m - 2], pz = b[m - 1];
        for (let j = 0; j < m; j += 2) {
          const qx = b[j], qz = b[j + 1], ux = px, uz = pz;
          px = qx; pz = qz;
          if ((ux < x0 - E && qx < x0 - E) || (ux > x1 + E && qx > x1 + E) || (uz < z0 - E && qz < z0 - E) || (uz > z1 + E && qz > z1 + E)) continue;
          const ex = qx - ux, ez = qz - uz, k = dx * ez - dz * ex, wx = ux - ax, wz = uz - az;
          const la = Math.abs(dx) + Math.abs(dz), lb = Math.abs(ex) + Math.abs(ez);
          if (Math.abs(k) < 1e-5 * la * lb) { if (Math.abs(wx * dz - wz * dx) < 1e-5 * la) return null; continue; }
          const t = (wx * ez - wz * ex) / k, s = (wx * dz - wz * dx) / k;
          const et = E / la, es = E / lb;
          if (t < -et || t > 1 + et || s < -es || s > 1 + es) continue;
          if (t < et || t > 1 - et || s < es || s > 1 - es) return null;
          all.push({ x: ax + dx * t, z: az + dz * t, ra, rb, pa: i / 2 + t, pb: ((j - 2 + m) % m) / 2 + s, aOut: k > 0, used: false });
        }
      }
    }
  }
  const out: Ring[] = [];
  for (let r = 0; r < A.length; r++) if (!all.some((c) => c.ra === r) && !insideAll(B, A[r].p[0], A[r].p[1])) out.push(A[r]);
  for (let r = 0; r < B.length; r++) if (!all.some((c) => c.rb === r) && !insideAll(A, B[r].p[0], B[r].p[1])) out.push(B[r]);
  if (!all.length) return out;
  const onA = A.map((_, r) => all.filter((c) => c.ra === r).sort((p, q) => p.pa - q.pa)), onB = B.map((_, r) => all.filter((c) => c.rb === r).sort((p, q) => p.pb - q.pb));
  for (const start of all) {
    if (start.used || !start.aOut) continue;
    const ring: Ring = { p: [], t: [] };
    let c = start, a = true;
    do {
      if (c.used || c.aOut !== a) return null;
      if (a) c.used = true;
      ring.p.push(c.x, c.z); ring.t.push(0);
      const list = a ? onA[c.ra] : onB[c.rb], next = list[(list.indexOf(c) + 1) % list.length], f = a ? A[c.ra].p : B[c.rb].p, n = f.length / 2;
      let i = Math.floor(a ? c.pa : c.pb), stop = Math.floor(a ? next.pa : next.pb);
      if (next === c || (a ? next.pa <= c.pa : next.pb <= c.pb)) stop += n;
      while (i < stop) { i++; ring.p.push(f[(i % n) * 2], f[(i % n) * 2 + 1]); ring.t.push(0); }
      c = next; a = !a;
    } while (c !== start || !a);
    out.push(ring);
  }
  return out;
}

/** Insertion sort: much quicker than Array.sort for the short lists used here. */
export function shortSort<T>(a: T[], cmp: (p: T, q: T) => number): T[] {
  for (let i = 1; i < a.length; i++) {
    const x = a[i];
    let j = i - 1;
    while (j >= 0 && cmp(a[j], x) > 0) { a[j + 1] = a[j]; j--; }
    a[j + 1] = x;
  }
  return a;
}
