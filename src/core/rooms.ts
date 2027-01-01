// Finds the ground that walls enclose. A fine grid answers "is this spot indoors?" quickly and
// tells which walls surround a room; the room's exact outline then comes from those walls.
import type { Path, Paths } from 'clipper-lib';
import { area, boolean, buffer, ctDifference, ctIntersection, ctUnion, fromPath, inPath, jtMiter, offset, ringAround, SCALE, tidy, toPath } from './clip.ts';
import { GRID_HALF, HALF, TILE } from './constants.ts';
import { distSeg2, inRing, len } from './geom.ts';

export interface SegLike { uid: number; /** Which wall, and which piece of it. */ w: number; i: number; ax: number; az: number; bx: number; bz: number }
export interface Loop { readonly id?: number; readonly pts: readonly (readonly [number, number])[]; readonly closed: boolean }
export interface Room { id: number; /** Inside plus the walls around it, flat ring. */ outline: number[]; /** Just the floor. */ floor: number[]; /** The outline before it was cut back to the walls, if it was. */ raw?: number[]; trim?: (others: SegLike[]) => Cut; /** The outline without corners that reach past the walls. */ snug?: () => number[]; /** Other tiles whose walls it depends on. */ needs?: Set<number> }

const N = 50, CELL = TILE / N;
/** Walls as thick as they really are, give or take a hair. */
const THIN = HALF + 0.004;
export const NT = Math.ceil((GRID_HALF * 2) / TILE);
/** Walls count as this much thicker here, so hairline slits do not keep a room open. */
export const SEAL = HALF + 0.07;
/** Floors smaller than this are pockets between walls, not rooms. */
const MIN_CELLS = 2, MIN_AREA = 0.003, MIN_GAP = 0.0005;
/** Loops whose area is more than this times their length are wide enough for the grid to see. */
const BROAD = 0.4;
/** A way that is just wide enough may pass beside the middles of its cells, by up to half their diagonal. */
const LOOSE = SEAL - 0.0708;

/** For ground between walls so close together that no floor is left, walls count as hardly more than lines. */
const LINE = 0.015;
/** Walls closer together than this may leave no floor between them. */
const PAIR = 2 * SEAL + 0.02;
/** In the corner of a small triangle, the wall across can be this far away. */
const ACROSS = 1.2;

/** A room the grid itself cannot see, and some spots all over it. */
interface Nook { spots: [number, number][]; room: Room }
/** What was seen around a spot. */
interface Scan {
  /** The free ground there and the holes in it. */ rings: number[][]; box: Box;
  /** The walls in view, and whether they close that ground in. */ segs: SegLike[]; shut: boolean; /** Just the walls around that ground. */ walls: SegLike[];
  /** The rooms in view, and a spot in the open that can be reached. While these stay, so does the rest. */ by: string; /** What can be seen of those rooms' outlines. */ sides: string; /** The outlines of the rooms that touch it. */ rooms: number[][]; out: [number, number] | null;
  /** Whether spots are in it, by x and then z. */ told?: Map<number, Map<number, boolean>>;
  room?: Room | null; /** Whether there is any floor in it. */ floor?: boolean; at: [number, number];
}
/** The least distance from a ring to a segment, 0 if they cross. */
function apart(f: number[], s: SegLike): number {
  let d = Infinity;
  const x0 = Math.min(s.ax, s.bx), x1 = Math.max(s.ax, s.bx), z0 = Math.min(s.az, s.bz), z1 = Math.max(s.az, s.bz);
  const side = (ax: number, az: number, bx: number, bz: number, x: number, z: number) => (bx - ax) * (z - az) - (bz - az) * (x - ax);
  for (let i = 0; i < f.length; i += 2) {
    const x = f[i], z = f[i + 1], j = (i + 2) % f.length, u = f[j], v = f[j + 1], g = Math.max(x0 - Math.max(x, u), Math.min(x, u) - x1, z0 - Math.max(z, v), Math.min(z, v) - z1);
    if (g > 0 && g * g >= d) continue;
    if (side(x, z, u, v, s.ax, s.az) * side(x, z, u, v, s.bx, s.bz) < 0 && side(s.ax, s.az, s.bx, s.bz, x, z) * side(s.ax, s.az, s.bx, s.bz, u, v) < 0) return 0;
    d = Math.min(d, distSeg2(x, z, s.ax, s.az, s.bx, s.bz), distSeg2(s.ax, s.az, x, z, u, v), distSeg2(s.bx, s.bz, x, z, u, v));
  }
  return Math.sqrt(d);
}
/** Spots right beside walls that have another wall close by on that side, each with the spot midway, for the tile at x0, z0. */
function slim(segs: SegLike[], x0: number, z0: number, shut: (k: number) => boolean): number[] {
  const out: number[] = [];
  for (const s of segs) {
    const l = len(s.bx - s.ax, s.bz - s.az), dx = (s.bx - s.ax) / l, dz = (s.bz - s.az) / l, k = Math.max(1, Math.round(l / 0.2));
    const x1 = Math.min(s.ax, s.bx) - ACROSS, x2 = Math.max(s.ax, s.bx) + ACROSS, z1 = Math.min(s.az, s.bz) - ACROSS, z2 = Math.max(s.az, s.bz) + ACROSS;
    for (const o of segs) {
      if (o === s || o.ax < x1 && o.bx < x1 || o.ax > x2 && o.bx > x2 || o.az < z1 && o.bz < z1 || o.az > z2 && o.bz > z2) continue;
      // The other wall as seen from this one: along it, and to its side.
      const a = (o.ax - s.ax) * dx + (o.az - s.az) * dz, b = (o.bx - s.ax) * dx + (o.bz - s.az) * dz, u = (o.az - s.az) * dx - (o.ax - s.ax) * dz, v = (o.bz - s.az) * dx - (o.bx - s.ax) * dz;
      if (Math.max(a, b) <= 0 || Math.min(a, b) >= l || Math.min(u, v) > ACROSS || Math.max(u, v) < -ACROSS || Math.abs(b - a) < Math.abs(v - u) * 0.5) continue;
      for (let q = 0; q < k; q++) {
        const at = ((q + 0.5) * l) / k, f = (at - a) / (b - a);
        if (f < 0 || f > 1) continue;
        const d = u + (v - u) * f, g = Math.abs(d), x = s.ax + dx * at, z = s.az + dz * at, w = Math.sign(d) * (LINE + 0.002);
        // Each pair once: in the tile that has the middle between them.
        if (g < 2 * LINE + 0.1 || g > ACROSS || Math.floor((x - (dz * d) / 2 - x0) / TILE) || Math.floor((z + (dx * d) / 2 - z0) / TILE)) continue;
        // With floor on the way, there is a room or open ground.
        let free = false;
        for (let e = 0.15; !free && e < g - 0.1; e += 0.1) {
          const i = Math.floor((x - dz * e * Math.sign(d) - x0) / CELL), j = Math.floor((z + dx * e * Math.sign(d) - z0) / CELL);
          free = i >= 0 && j >= 0 && i < N && j < N && !shut(i * N + j);
        }
        if (!free) out.push(x - dz * w, z + dx * w, x - (dz * d) / 2, z + (dx * d) / 2);
      }
    }
  }
  return out;
}
/** The walls right beside this ground. Not just those that were in view: how far we looked depends on what was there before. */
function wallsAt(s: Scan, walls: readonly Loop[]): Set<number> {
  const out = new Set<number>(), far = 0.45, { x0, x1, z0, z1 } = s.box;
  for (const { id, pts, closed } of walls) for (let i = closed ? 0 : 1; i < pts.length; i++) {
    const [ax, az] = pts[i ? i - 1 : pts.length - 1], [bx, bz] = pts[i];
    if (Math.max(ax, bx) < x0 - far || Math.min(ax, bx) > x1 + far || Math.max(az, bz) < z0 - far || Math.min(az, bz) > z1 + far) continue;
    if (s.rings.some((f) => apart(f, { ax, az, bx, bz } as SegLike) < far)) { out.add(id!); break; }
  }
  return out;
}
/** Does the outline g come this close to f? */
function touch(f: number[], g: number[], far: number): boolean {
  for (let i = 0; i < g.length; i += 2) { const j = (i + 2) % g.length; if (apart(f, { ax: g[i], az: g[i + 1], bx: g[j], bz: g[j + 1] } as SegLike) < far) return true; }
  return false;
}
/** The same ring, starting from its first corner in reading order, wherever it was found. */
function first(f: number[]): number[] {
  let k = 0;
  for (let i = 2; i < f.length; i += 2) if (f[i] < f[k] || f[i] === f[k] && f[i + 1] < f[k + 1]) k = i;
  return [...f.slice(k), ...f.slice(0, k)];
}
const meets = (a: Box, b: Box, far: number) => a.x0 - far <= b.x1 && b.x0 - far <= a.x1 && a.z0 - far <= b.z1 && b.z0 - far <= a.z1;
/** Does this wall come within that distance of a box (going by a larger box)? */
function hits(b: Box, s: SegLike, far: number): boolean {
  const x0 = b.x0 - far, x1 = b.x1 + far, z0 = b.z0 - far, z1 = b.z1 + far, dx = s.bx - s.ax, dz = s.bz - s.az;
  if (Math.max(s.ax, s.bx) < x0 || Math.min(s.ax, s.bx) > x1 || Math.max(s.az, s.bz) < z0 || Math.min(s.az, s.bz) > z1) return false;
  // Not if all corners of the box lie on one side of it.
  const p = (x0 - s.ax) * dz - (z0 - s.az) * dx, q = (x1 - s.ax) * dz - (z0 - s.az) * dx, r = (x0 - s.ax) * dz - (z1 - s.az) * dx, t = (x1 - s.ax) * dz - (z1 - s.az) * dx;
  return !(p > 0 && q > 0 && r > 0 && t > 0 || p < 0 && q < 0 && r < 0 && t < 0);
}
/** At least this far from a box, going by the sides of both. */
function toBox(b: Box, s: SegLike): number {
  return Math.max(b.x0 - Math.max(s.ax, s.bx), Math.min(s.ax, s.bx) - b.x1, b.z0 - Math.max(s.az, s.bz), Math.min(s.az, s.bz) - b.z1);
}
const inBox = (b: Box, x: number, z: number) => x > b.x0 && x < b.x1 && z > b.z0 && z < b.z1;
const inScan = ({ rings, box }: Scan, x: number, z: number) => rings.length > 0 && inBox(box, x, z) && inRing(rings[0], x, z) && !rings.some((h, i) => i > 0 && inRing(h, x, z));
/** The same, for spots that are asked about again with every edit: remembers its answers. */
const seenIn = (s: Scan, x: number, z: number): boolean => {
  if (!inBox(s.box, x, z)) return false;
  let row = (s.told ??= new Map()).get(x);
  if (!row) s.told.set(x, (row = new Map()));
  let is = row.get(z);
  if (is === undefined) row.set(z, (is = inScan(s, x, z)));
  return is;
};
interface Cut { outline: number[]; snug: () => number[] }
/** The rooms found for an area, and the walls that say so. */
interface Known { rooms: Room[]; walls: Set<number> }
/** Spots in other areas that can be reached from one, though the grid shows no way, and the places that depends on. */
interface Ways { views: Map<string, number[][]>; boxes: Box[]; to: [number, number][] }
interface Raster { /** Spots between walls too close together for the grid, x and z by turns. */ tight?: number[]; /** Spots beside walls that have another one close by. */ slim?: number[]; label: Uint16Array; n: number; /** Cells per label. */ size: number[]; /** 1 where a way might still pass, though the grid shows none. */ loose?: Uint8Array; /** Those at the border of the tile, and the others by which label they are beside. */ edge?: number[]; rims?: number[][]; /** Per label, a name that stays while its cells do, and the box around them in cells. */ names?: string[]; spans?: [number, number, number, number][]; /** Per label, how deep its deepest cell lies and which one that is. */ deep?: [number, number][] }
/** Per label a cell well inside it: halfway along both its row and its column, where the shorter of the two is longest. */
function deepest({ label, n }: Raster): [number, number][] {
  const best = Array.from({ length: n }, (): [number, number] => [-1, 0]);
  for (let i = 0; i < N; i++) for (let j = 0; j < N;) {
    const l = label[i * N + j], j0 = j;
    while (j < N && label[i * N + j] === l) j++;
    if (!l || j - j0 <= best[l - 1][0]) continue;
    const m = (j0 + j - 1) >> 1;
    let a = i, b = i;
    while (a > 0 && label[(a - 1) * N + m] === l) a--;
    while (b < N - 1 && label[(b + 1) * N + m] === l) b++;
    const d = Math.min(j - j0, b - a + 1);
    if (d > best[l - 1][0]) best[l - 1] = [d, ((a + b) >> 1) * N + m];
  }
  return best;
}
const BESIDE = [-N, N, -1, 1, -N - 1, -N + 1, N - 1, N + 1], BESIDE_X = [-1, 1, 0, 0, -1, -1, 1, 1], BESIDE_Z = [0, 0, -1, 1, -1, 1, -1, 1];
/** Per cell of the whole ground, from which one it was reached, plus one; -2 = from the area itself, 0 = not. All 0 between uses. */
const FROM = new Int32Array((NT * N) ** 2);
const STACK = new Int32Array(N * N), OPEN = new Uint8Array(N * N);
const EMPTY: Raster = { label: new Uint16Array(N * N).fill(1), n: 1, size: [N * N] };

export interface Box { x0: number; x1: number; z0: number; z1: number }

export class Rooms {
  private raster: Raster[] = new Array(NT * NT).fill(EMPTY);
  private base = new Int32Array(NT * NT + 1);
  /** Room number per label, 0 = outdoors. */
  private roomOf: Int32Array = new Int32Array(NT * NT + 1);
  /** Per tile, the walls there at the last update. */
  private had = new Map<number, SegLike[]>();
  private byMembers = new Map<string, Known>();
  private byWalls = new Map<string, Room[]>();
  /** Per segment, the grid areas beside it. Only good during one update. */
  private beside = new Map<number, number[]>();
  private nextId = 1;
  list: Room[] = [];

  /** Tiles whose grid may change when this segment does, and those of rooms that look at it. */
  static tilesOf(s: SegLike, add: (t: number) => void) {
    const at = (v: number) => Math.max(0, Math.min(NT - 1, Math.floor((v + GRID_HALF) / TILE)));
    const x1 = at(Math.max(s.ax, s.bx) + SEAL + 0.15), z1 = at(Math.max(s.az, s.bz) + SEAL + 0.15);
    for (let i = at(Math.min(s.ax, s.bx) - SEAL - 0.15); i <= x1; i++) for (let j = at(Math.min(s.az, s.bz) - SEAL - 0.15); j <= z1; j++) add(i * NT + j);
  }

  private node(x: number, z: number): number {
    const cx = Math.floor((x + GRID_HALF) / CELL), cz = Math.floor((z + GRID_HALF) / CELL);
    if (cx < 0 || cz < 0 || cx >= NT * N || cz >= NT * N) return -1;
    const t = Math.floor(cx / N) * NT + Math.floor(cz / N), l = this.raster[t].label[(cx % N) * N + (cz % N)];
    return l ? this.base[t] + l - 1 : -1;
  }
  /** How many cells the area here has within its tile. */
  private sizeAt(x: number, z: number): number {
    const n = this.node(x, z);
    if (n < 0) return 0;
    const at = (v: number) => Math.floor(Math.floor((v + GRID_HALF) / CELL) / N), t = at(x) * NT + at(z);
    return this.raster[t].size[n - this.base[t]];
  }
  /** Is this spot inside a room? (False on the walls themselves.) */
  indoors(x: number, z: number): boolean { const n = this.node(x, z); return n >= 0 && this.roomOf[n] > 0; }

  /** Like indoors, but also true in shafts too small to count as a room. */
  enclosed(x: number, z: number): boolean { const n = this.node(x, z); return n >= 0 && this.roomOf[n] !== 0; }

  /** Per tile, which of its areas are enclosed. */
  private inside: string[] = new Array(NT * NT).fill('0');
  /** Per tile and cell, 1 if enclosed. */
  private cells: (Uint8Array | null)[] = new Array(NT * NT).fill(null);
  /** Tiles that changed, with the box around all ground that became enclosed or open. Whoever uses them empties the list. */
  readonly flipped = new Map<number, Box | null>();

  private draw(t: number, segs: SegLike[]): Raster {
    if (!segs.length) return EMPTY;
    const x0 = Math.floor(t / NT) * TILE - GRID_HALF + CELL / 2, z0 = (t % NT) * TILE - GRID_HALF + CELL / 2;
    const label = new Uint16Array(N * N).fill(65535), R2 = SEAL * SEAL, S2 = LOOSE * LOOSE, loose = new Uint8Array(N * N), H2 = (THIN - CELL / 2) ** 2, open = OPEN.fill(1);
    for (const s of segs) {
      const lo = (v: number, o: number) => Math.max(0, Math.ceil((v - SEAL - o) / CELL)), hi = (v: number, o: number) => Math.min(N - 1, Math.floor((v + SEAL - o) / CELL));
      const i1 = hi(Math.max(s.ax, s.bx), x0), j0 = lo(Math.min(s.az, s.bz), z0), j1 = hi(Math.max(s.az, s.bz), z0);
      for (let i = lo(Math.min(s.ax, s.bx), x0); i <= i1; i++) for (let j = j0; j <= j1; j++) {
        if (!open[i * N + j]) continue;
        const d = distSeg2(x0 + i * CELL, z0 + j * CELL, s.ax, s.az, s.bx, s.bz);
        if (d >= R2) continue;
        // 2 = certainly blocked.
        const k = i * N + j; label[k] = 0; if (d < S2) loose[k] = 2; else if (!loose[k]) loose[k] = 1;
        if (d < H2) open[k] = 0;
      }
    }
    let n = 0;
    const size: number[] = [], names: string[] = [], spans: [number, number, number, number][] = [];
    for (let k = 0; k < N * N; k++) {
      if (label[k] !== 65535) continue;
      label[k] = ++n; STACK[0] = k;
      let cells = 0, top = 1, i0 = N, i1 = 0, j0 = N, j1 = 0;
      while (top) {
        const q = STACK[--top], j = q % N, i = (q - j) / N;
        cells++;
        if (i < i0) i0 = i; if (i > i1) i1 = i; if (j < j0) j0 = j; if (j > j1) j1 = j;
        if (q >= N && label[q - N] === 65535) { label[q - N] = n; STACK[top++] = q - N; }
        if (q < N * (N - 1) && label[q + N] === 65535) { label[q + N] = n; STACK[top++] = q + N; }
        if (j && label[q - 1] === 65535) { label[q - 1] = n; STACK[top++] = q - 1; }
        if (j < N - 1 && label[q + 1] === 65535) { label[q + 1] = n; STACK[top++] = q + 1; }
      }
      size.push(cells); names.push(`${t}.${k}.${cells}`); spans.push([i0, i1, j0, j1]);
    }
    const edge: number[] = [], rims: number[][] = size.map(() => []);
    for (let k = 0; k < N * N; k++) {
      if (loose[k] !== 1) continue;
      const j = k % N;
      if (j === 0 || j === N - 1 || k < N || k >= N * (N - 1)) { edge.push(k); continue; }
      let last = 0;
      for (let o = 0; o < 8; o++) { const l = label[k + BESIDE[o]]; if (l && l !== last) { const q = rims[l - 1]; if (q[q.length - 1] !== k) q.push(k); last = l; } }
    }
    // Free ground further than a cell from every area lies between walls that nearly touch.
    const tight: number[] = [], big = (k: number) => label[k] > 0 && size[label[k] - 1] >= MIN_CELLS;
    for (let i = 0, k = 0; i < N; i++) for (let j = 0; j < N; j++, k++) {
      if (!open[k] || big(k)) continue;
      let alone = true;
      for (let u = Math.max(0, i - 2), u1 = Math.min(N - 1, i + 2); alone && u <= u1; u++) for (let v = Math.max(0, j - 2), v1 = Math.min(N - 1, j + 2); v <= v1; v++) if (big(u * N + v)) { alone = false; break; }
      if (!alone) continue;
      // The slit may pass just beside the middle of the cell: step away from the nearest wall.
      const x = x0 + i * CELL, z = z0 + j * CELL;
      let best = Infinity, nx = 0, nz = 0;
      for (const s of segs) {
        const dx = s.bx - s.ax, dz = s.bz - s.az, t = Math.max(0, Math.min(1, ((x - s.ax) * dx + (z - s.az) * dz) / (dx * dx + dz * dz))), X = x - s.ax - dx * t, Z = z - s.az - dz * t, d = len(X, Z);
        if (d < best) { best = d; nx = X / (d || 1); nz = Z / (d || 1); }
      }
      for (const go of best > THIN + 0.002 ? [0] : [0.004, 0.012, 0.025, 0.04]) {
        const g = go && THIN - best + go, X = x + nx * g, Z = z + nz * g;
        if (segs.every((s) => distSeg2(X, Z, s.ax, s.az, s.bx, s.bz) > (THIN + 0.002) ** 2)) { tight.push(X, Z); break; }
      }
    }
    return { label, n, size, slim: slim(segs, x0 - CELL / 2, z0 - CELL / 2, (k) => !label[k] || size[label[k] - 1] < MIN_CELLS), tight, loose, edge, rims, names, spans };
  }

  /** near(t) lists the segments that may touch tile t, in a stable order. Returns true if any room changed. */
  *update(dirty: Set<number>, gather: (t: number) => SegLike[], walls: readonly Loop[] = []): Generator<void, boolean> {
    if (!dirty.size) return false;
    // The walls that reach each tile, looked up once.
    this.beside.clear();
    const known = new Map<number, SegLike[]>();
    const near = (t: number) => {
      let q = known.get(t);
      if (!q) {
        const x = Math.floor(t / NT) * TILE - GRID_HALF, z = (t % NT) * TILE - GRID_HALF, M = SEAL + 0.15;
        known.set(t, (q = gather(t).filter((s) => Math.max(s.ax, s.bx) + M >= x && Math.min(s.ax, s.bx) - M <= x + TILE && Math.max(s.az, s.bz) + M >= z && Math.min(s.az, s.bz) - M <= z + TILE)));
      }
      return q;
    };
    // Which walls came and went since the last update that was finished. Whatever they do not come near stays as it is.
    const before = new Map<number, SegLike>(), after = new Map<number, SegLike>();
    for (const t of dirty) { for (const s of this.had.get(t) ?? []) before.set(s.uid, s); for (const s of near(t)) after.set(s.uid, s); }
    const changed = [...[...before.values()].filter((s) => !after.has(s.uid)), ...[...after.values()].filter((s) => !before.has(s.uid))];
    const all = boxOf(changed.flatMap((s) => [s.ax, s.az, s.bx, s.bz]));
    const touched = (boxes: Box[], far: number) => boxes.some((b) => b.x0 - far <= all.x1 && b.x1 + far >= all.x0 && b.z0 - far <= all.z1 && b.z1 + far >= all.z0 && changed.some((s) => hits(b, s, far)));
    const nameOf = (m: [number, number][]) => m.map(([t, l]) => this.raster[t].names?.[l] ?? `${t}`).join();
    for (const t of dirty) { this.raster[t] = this.draw(t, near(t)); yield; }
    // Join labels across tile borders.
    let total = 0;
    for (let t = 0; t < NT * NT; t++) { this.base[t] = total; total += this.raster[t].n; }
    const up = new Int32Array(total);
    for (let i = 0; i < total; i++) up[i] = i;
    const root = (a: number) => { while (up[a] !== a) { up[a] = up[up[a]]; a = up[a]; } return a; };
    const join = (a: number, b: number) => { a = root(a); b = root(b); if (a < b) up[b] = a; else up[a] = b; };
    for (let t = 0; t < NT * NT; t++) {
      const A = this.raster[t];
      for (const [o, p, q, step] of [[t + NT, N * (N - 1), 0, 1], [(t + 1) % NT ? t + 1 : NT * NT, N - 1, 0, N]]) {
        if (o >= NT * NT) continue;
        const B = this.raster[o];
        if (A === EMPTY && B === EMPTY) { join(this.base[t], this.base[o]); continue; }
        let la = 0, lb = 0;
        for (let k = 0; k < N; k++) {
          const a = A.label[p + k * step], b = B.label[q + k * step];
          if (a && b && (a !== la || b !== lb)) { join(this.base[t] + a - 1, this.base[o] + b - 1); la = a; lb = b; }
        }
      }
    }
    // Everything not connected to the far corner is a room.
    const grouped = () => {
      const members = new Map<number, [number, number][]>();
      for (let t = 0; t < NT * NT; t++) for (let l = 0; l < this.raster[t].n; l++) {
        const r = root(this.base[t] + l);
        if (r === 0) continue;
        let m = members.get(r); if (!m) members.set(r, (m = [])); m.push([t, l]);
      }
      return members;
    };
    // That is, unless a way too narrow for the grid leads on from there.
    const ways = new Map<string, Ways>(), found: [number, number][] = [];
    for (const m of grouped().values()) {
      const key = nameOf(m);
      let w = this.ways.get(key);
      if (!w || touched(w.boxes, SEAL + 0.15)) { w = this.slits(m, near); yield; }
      ways.set(key, w);
      for (const [x, z] of w.to) { const n = this.node(x, z); if (n >= 0) found.push([this.base[m[0][0]] + m[0][1], n]); }
    }
    for (const [a, b] of found) join(a, b);
    const members = grouped();
    const seen = new Map<string, Known>(), seenWalls = new Map<string, Room[]>(), list: Room[] = [];
    const roomOf = new Int32Array(total);
    for (const m of members.values()) for (const [t, l] of m) roomOf[this.base[t] + l] = -1;
    for (const m of members.values()) {
      const key = nameOf(m);
      if (m.length === 1 && this.raster[m[0][0]].size[m[0][1]] < MIN_CELLS) { continue; }
      let known = this.byMembers.get(key);
      if (known && (changed.some((s) => known!.walls.has(s.w)) || touched(m.map(([t, l]) => this.reach(t, l)), SEAL + 0.6) || known.rooms.some((r) => r.raw && touched([boxOf(r.raw)], 0.1)) || (known.rooms.some((r) => this.sharp.has(r)) && m.some(([t]) => dirty.has(t))))) known = undefined;
      if (!known) { const by = new Set<number>(); known = { rooms: yield* this.measure(m, near, seenWalls, by, walls), walls: by }; yield; }
      seen.set(key, known);
      const { rooms } = known;
      if (!rooms.length) continue;
      for (const r of rooms) if (!list.includes(r)) list.push(r);
      for (const [t, l] of m) roomOf[this.base[t] + l] = rooms[0].id;
    }
    // Loops too small or narrow for the grid, unless other rooms cover them completely.
    const boxes = list.map((r) => boxOf(r.outline));
    const add = (n: Nook) => { if (!list.includes(n.room) && n.spots.some(([x, z]) => !list.some((r, k) => inBox(boxes[k], x, z) && inRing(r.outline, x, z)))) { list.push(n.room); boxes.push(boxOf(n.room.outline)); } };
    for (const w of walls) for (const n of this.nooks(w)) add(n);
    const scans = new Map<string, Scan>();
    list.push(...(yield* this.gaps(near, list, roomOf, changed, scans, walls)));
    list.push(...(yield* this.strips(near, list, roomOf, changed, scans)));
    // Remembered only now: an update can be dropped half way.
    this.scans = scans;
    // Cells that the grid cuts off in the tip of an open wedge are outdoors after all.
    for (let t = 0; t < NT * NT; t++) for (let l = 0; l < this.raster[t].n; l++) if (roomOf[this.base[t] + l] < 0) {
      const [x, z] = this.spot([[t, l]]);
      if (!list.some((r, k) => inBox((boxes[k] ??= boxOf(r.outline)), x, z) && inRing(r.outline, x, z))) roomOf[this.base[t] + l] = 0;
    }
    this.roomOf = roomOf;
    for (let t = 0; t < NT * NT; t++) {
      let now = '';
      for (let l = 0; l < this.raster[t].n; l++) now += roomOf[this.base[t] + l] ? 1 : 0;
      if (now === this.inside[t] && !dirty.has(t)) continue;
      this.inside[t] = now;
      const { label } = this.raster[t], cells = (this.cells[t] ??= new Uint8Array(N * N)), x = Math.floor(t / NT) * TILE - GRID_HALF, z = (t % NT) * TILE - GRID_HALF;
      let i0 = N, i1 = -1, j0 = N, j1 = -1;
      for (let i = 0, k = 0; i < N; i++) for (let j = 0; j < N; j++, k++) {
        const c = label[k] && roomOf[this.base[t] + label[k] - 1] ? 1 : 0;
        if (c === cells[k]) continue;
        cells[k] = c;
        if (i < i0) i0 = i; if (i > i1) i1 = i; if (j < j0) j0 = j; if (j > j1) j1 = j;
      }
      const old = this.flipped.get(t), box = i1 < 0 ? null : { x0: x + i0 * CELL, x1: x + (i1 + 1) * CELL, z0: z + j0 * CELL, z1: z + (j1 + 1) * CELL };
      this.flipped.set(t, old && box ? { x0: Math.min(old.x0, box.x0), x1: Math.max(old.x1, box.x1), z0: Math.min(old.z0, box.z0), z1: Math.max(old.z1, box.z1) } : (box ?? old ?? null));
    }
    this.byMembers = seen;
    this.ways = ways;
    this.views = new Map([...ways.values()].flatMap((w) => [...w.views]));
    for (const [k, r] of this.byWalls) if (!seenWalls.has(k) && r.some((q) => list.includes(q))) seenWalls.set(k, r);
    this.byWalls = seenWalls;
    for (const t of dirty) this.had.set(t, near(t));
    const other = list.length !== this.list.length || list.some((r, i) => r !== this.list[i]);
    this.list = list;
    return other;
  }

  private *measure(m: [number, number][], near: (t: number) => SegLike[], seenWalls: Map<string, Room[]>, by: Set<number>, walls: readonly Loop[]): Generator<void, Room[]> {
    const mine = new Set(m.map(([t, l]) => this.base[t] + l)), all = new Map<number, SegLike>();
    for (const t of new Set(m.map((q) => q[0]))) for (const s of near(t)) all.set(s.uid, s); // only walls whose changes would send us back here
    const around: SegLike[] = [];
    for (const s of all.values()) {
      let areas = this.beside.get(s.uid);
      if (!areas) this.beside.set(s.uid, (areas = this.areasBeside(s)));
      if (areas.some((n) => mine.has(n))) around.push(s);
    }
    // The grid cannot see into sharp nooks, but the walls there carry on from those it does see.
    const got = new Set(around.map((s) => s.w * 65536 + s.i));
    for (const s of all.values()) { const k = s.w * 65536 + s.i; if (!got.has(k) && (got.has(k - 1) || got.has(k + 1) || got.has(k - 2) || got.has(k + 2))) around.push(s); }
    around.sort(order);
    for (const s of around) by.add(s.w);
    const at = this.spot(m);
    let room = this.look(around, at, seenWalls), used = around;
    if (!room) {
      // Walls along a narrow passage have no cells beside them. Then take all that are close.
      yield;
      const boxes = m.map(([t, l]) => this.reach(t, l)), had = new Set(around), more = [...all.values()].filter((s) => had.has(s) || boxes.some((b) => toBox(b, s) < SEAL + 0.5)).sort(order);
      room = more.length > around.length ? this.look(more, at, seenWalls) : null;
      if (!room) return [];
      used = more;
      for (const s of used) by.add(s.w);
    }
    if (!room.raw) return [this.withTips(room, by, at, walls)];
    // Each of the next parts can take a while in a big room.
    yield;
    // Its roof had to be cut back to the walls it knows. Tell it about others that stand there.
    if (!room.needs) {
      room.needs = new Set();
      const raw = room.raw, k = raw.length, at = (v: number) => Math.max(0, Math.min(NT - 1, Math.floor((v + GRID_HALF) / TILE)));
      for (let i = 0; i < k; i += 2) {
        const dx = raw[(i + 2) % k] - raw[i], dz = raw[(i + 3) % k] - raw[i + 1], n = Math.max(1, Math.ceil(len(dx, dz)));
        for (let q = 0; q <= n; q++) room.needs.add(at(raw[i] + (dx * q) / n) * NT + at(raw[i + 1] + (dz * q) / n));
      }
    }
    for (const t of room.needs) for (const s of near(t)) all.set(s.uid, s);
    const known = new Set(used), more = [...all.values()].filter((s) => !known.has(s) && (inRing(room.raw!, s.ax, s.az) || inRing(room.raw!, s.bx, s.bz)));
    more.sort(order);
    // The same outline, but cut back to other walls, is another room. Kept beside the first, so that both are remembered.
    const key = `${used.map((s) => s.uid).join()}+${more.map((s) => s.uid).join()}+${at.join()}`;
    let full = (seenWalls.get(key) ?? this.byWalls.get(key))?.[0];
    if (!full) { yield; full = trimmed({ ...room, id: this.nextId++ }, more); }
    seenWalls.set(key, [full]);
    return [this.withTips(full, by, at, walls)];
  }

  /** Rooms among whose walls there is a sharp corner: these depend on walls further away. */
  private sharp = new WeakSet<Room>();
  private tipped = new WeakMap<Room, { walls: Loop[]; room: Room }>();
  /** A room with its narrow ends. Going by the walls around it in full, as only parts of them lie beside the floor. */
  private withTips(room: Room, by: Set<number>, at: [number, number], all: readonly Loop[], R = SEAL): Room {
    const walls = all.filter((w) => by.has(w.id!)), old = this.tipped.get(room);
    if (old && old.walls.length === walls.length && old.walls.every((w, i) => w === walls[i])) return old.room;
    const more = tips(walls.map((w) => toPath((w.closed ? [...w.pts, w.pts[0]] : w.pts).flat())), at, toPath(room.floor), R);
    const out = more?.length ? { ...pointed(room, more), id: this.nextId++ } : room;
    if (more) this.sharp.add(out);
    this.tipped.set(room, { walls, room: out });
    return out;
  }

  private scans = new Map<string, Scan>();
  /** Look at the free ground around a spot between walls of this half thickness, further and further out until it is closed in or leads out into the open. */
  private *scan([x, z]: [number, number], thick: number, rooms: Room[], boxes: Box[], near: (t: number) => SegLike[], changed: SegLike[], roofOf: Int32Array, seen: Map<string, Scan>): Generator<void, Scan> {
    const id = `${thick},${x},${z}`, old = this.scans.get(id), at = (v: number) => Math.max(0, Math.min(NT - 1, Math.floor((v + GRID_HALF) / TILE)));
    const outside = (u: number, v: number) => { const n = this.node(u, v); return n >= 0 && roofOf[n] === 0; };
    const beside = (R: number) => rooms.filter((_, k) => boxes[k].x1 > x - R && boxes[k].x0 < x + R && boxes[k].z1 > z - R && boxes[k].z0 < z + R);
    const sidesIn = (rooms: Room[], R: number) => {
      const out: string[] = [];
      for (const { outline: f } of rooms) for (let i = 0; i < f.length; i += 2) {
        const j = (i + 2) % f.length;
        if (Math.max(f[i], f[j]) > x - R && Math.min(f[i], f[j]) < x + R && Math.max(f[i + 1], f[j + 1]) > z - R && Math.min(f[i + 1], f[j + 1]) < z + R) out.push(`${f[i]},${f[i + 1]},${f[j]},${f[j + 1]}`);
      }
      return out.sort().join(';');
    };
    const view = (R: number) => {
      const all = new Map<number, SegLike>();
      for (let i = at(x - R); i <= at(x + R); i++) for (let j = at(z - R); j <= at(z + R); j++) for (const s of near(i * NT + j)) if (distSeg2(x, z, s.ax, s.az, s.bx, s.bz) < 2 * (R + thick) ** 2) all.set(s.uid, s);
      return [...all.values()].sort(order);
    };
    /** Is what was seen still true with these walls? */
    const same = (old: Scan, segs: SegLike[]) => {
      const had = new Set(old.segs), has = new Set(segs), changed = [...segs.filter((s) => !had.has(s)), ...old.segs.filter((s) => !has.has(s))];
      if (!changed.length) return true;
      // Walls that do not touch open ground change nothing there.
      if (!old.rings.length || !old.out && !old.shut || !changed.every((s) => !inScan(old, s.ax, s.az) && old.rings.every((f) => apart(f, s) > thick + 0.05))) return false;
      old.segs = segs;
      return true;
    };
    if (old && (!old.out || outside(...old.out))) {
      const R = Number(old.by.slice(0, old.by.indexOf('|')));
      if ((!changed.some((s) => distSeg2(x, z, s.ax, s.az, s.bx, s.bz) < 2 * (R + thick) ** 2) || same(old, view(R)))) {
        const now = beside(R), by = `${R}|${now.map((r) => r.id).join()}`;
        // Rooms may have changed far away from here.
        if (old.by === by || old.sides === sidesIn(now, R) && old.rooms.every((f) => now.some((r) => r.outline.length === f.length && f.every((v, i) => v === r.outline[i])))) { old.by = by; seen.set(id, old); return old; }
      }
    }
    const see = function* (R: number): Generator<void, [Scan, boolean]> {
      const x0 = x - R, x1 = x + R, z0 = z - R, z1 = z + R, segs = view(R), by = beside(R);
      const now: Scan = { at: [x, z], rings: [], box: boxOf([]), segs, shut: false, walls: [], by: `${R}|${by.map((r) => r.id).join()}`, sides: sidesIn(by, R), rooms: [], out: null };
      // What is left of the square around the spot.
      const look = (walls: SegLike[], rooms: number[][]) => {
        const solid = boolean(ctUnion, buffer(chain(walls), thick, thick === THIN ? 0.002 : 0.02), rooms.map((f) => toPath(f)));
        const free = boolean(ctDifference, [toPath([x0, z0, x1, z0, x1, z1, x0, z1])], solid), p = ringAround(free, 1, 0, x, z);
        return p ? [first(fromPath(p)), ...free.filter((q) => area(q) < 0 && inPath(p, q[0].X / SCALE, q[0].Y / SCALE)).map(fromPath)] : [];
      };
      now.rings = look(segs, by.map((r) => r.outline));
      yield;
      let done = true;
      if (now.rings.length) {
        const b = (now.box = boxOf(now.rings[0]));
        if (Math.min(b.x0 - x0, x1 - b.x1, b.z0 - z0, z1 - b.z1) < 0.001) {
          // It goes on beyond the square. Out into the open, or do we need to see more?
          for (let u = b.x0 + CELL / 2; !now.out && u < b.x1; u += CELL) for (let v = b.z0 + CELL / 2; v < b.z1; v += CELL) if (outside(u, v) && inScan(now, u, v)) { now.out = [u, v]; break; }
          done = !!now.out || R > 30;
        } else {
          // Work it out again from only the walls and rooms that touch it, so that others make no difference at all: even far corners can nudge how the near ones round.
          now.shut = true;
          now.walls = segs.filter((s) => now.rings.some((f) => apart(f, s) <= thick + 0.05));
          now.rooms = by.filter((r) => meets(boxOf(r.outline), b, 0.05) && now.rings.some((f) => touch(f, r.outline, 0.05))).map((r) => r.outline).sort((p, q) => p.length - q.length || p[0] - q[0] || p[1] - q[1]);
          now.rings = look(now.walls, now.rooms); now.box = boxOf(now.rings[0] ?? []);
        }
      }
      return [now, done];
    };
    // Where it led out from last time, it probably still does. How far we had to look makes no difference to that.
    const last = old?.out ? Number(old.by.slice(0, old.by.indexOf('|'))) : 0;
    if (last > 0.9) { const [now] = yield* see(last); if (now.out) { seen.set(id, now); return now; } }
    for (let R = 0.9; ; R *= 2.2) {
      const [now, done] = yield* see(R);
      if (done) { seen.set(id, now); return now; }
    }
  }

  /** Ground that walls and the rooms found so far close in between them, too narrow for the grid: the arm of a house, a slot between two walls. */
  private *gaps(near: (t: number) => SegLike[], rooms: Room[], roofOf: Int32Array, changed: SegLike[], scans: Map<string, Scan>, walls: readonly Loop[]): Generator<void, Room[]> {
    const out: Room[] = []; // The rooms, and what was looked at so far, by tile.
    const there: number[][] = [], done: Scan[][] = [], at = (v: number) => Math.max(0, Math.min(NT - 1, Math.floor((v + GRID_HALF) / TILE)));
    const put = <T>(by: T[][], b: Box, v: T) => { for (let i = at(b.x0); i <= at(b.x1); i++) for (let j = at(b.z0); j <= at(b.z1); j++) (by[i * NT + j] ??= []).push(v); };
    const boxes = rooms.map((r) => boxOf(r.outline)), covers = (r: Room, b: Box, x: number, z: number) => inBox(b, x, z) && inRing(r.outline, x, z);
    boxes.forEach((b, k) => put(there, b, k));
    // Beside a grid area after all, across the border of the tile?
    const beside = (x: number, z: number) => { for (let i = -2; i < 3; i++) for (let j = -2; j < 3; j++) if (this.sizeAt(x + i * CELL, z + j * CELL) >= MIN_CELLS) return true; return false; };
    for (let t = 0; t < NT * NT; t++) {
      const r = this.raster[t], spots = r.tight?.slice() ?? [];
      // Areas that look closed in but whose room was not found.
      if (r !== EMPTY) for (let l = 0; l < r.n; l++) if (roofOf[this.base[t] + l] < 0) spots.push(...this.spot([[t, l]]));
      for (let i = 0; i < spots.length; i += 2) {
        const x = spots[i], z = spots[i + 1];
        if (there[t]?.some((k) => covers(rooms[k], boxes[k], x, z)) || done[t]?.some((s) => seenIn(s, x, z))) continue;
        if (i < (r.tight?.length ?? 0) && beside(x, z)) continue;
        const s = yield* this.scan([x, z], THIN, rooms, boxes, near, changed, roofOf, scans);
        if (s.rings.length) put(done, s.box, s);
        if (s.room === undefined) {
          const back = s.shut && toPath(s.rings[0]).reverse(), got = back && -area(back) > MIN_GAP && around(chain(s.walls), [back], [x, z], THIN, MIN_GAP);
          s.room = got ? { id: this.nextId++, ...trimmed(got) } : null;
        }
        if (s.room) out.push(this.withTips(s.room, wallsAt(s, walls), [x, z], walls, THIN));
      }
    }
    return out;
  }

  /** Ground between walls so close together that there is no floor, but which belongs to a house: its outer wall beside another one, or a very narrow arm. */
  private *strips(near: (t: number) => SegLike[], rooms: Room[], roofOf: Int32Array, changed: SegLike[], scans: Map<string, Scan>): Generator<void, Room[]> {
    const put = (by: Scan[][], s: Scan) => { for (let i = at(s.box.x0); i <= at(s.box.x1); i++) for (let j = at(s.box.z0); j <= at(s.box.z1); j++) (by[i * NT + j] ??= []).push(s); };
    const slots: number[][] = [], found: Scan[] = [], done: Scan[][] = [], boxes = rooms.map((r) => boxOf(r.outline)), at = (v: number) => Math.max(0, Math.min(NT - 1, Math.floor((v + GRID_HALF) / TILE)));
    for (let t = 0; t < NT * NT; t++) {
      const spots = this.raster[t].slim;
      if (!spots?.length) continue;
      const X = Math.floor(t / NT) * TILE - GRID_HALF, Z = (t % NT) * TILE - GRID_HALF, tile = { x0: X, x1: X + TILE, z0: Z, z1: Z + TILE }, here = rooms.map((_, k) => k).filter((k) => meets(boxes[k], tile, PAIR));
      for (let i = 0; i < spots.length; i += 4) {
        const x = spots[i], z = spots[i + 1];
        if (here.some((k) => inBox(boxes[k], x, z) && inRing(rooms[k].outline, x, z))) continue;
        const g = 2 * len(spots[i + 2] - x, spots[i + 3] - z) + 2 * LINE;
        if (g > 2 * THIN + 0.004 && g < PAIR) slots.push([x, z, spots[i + 2], spots[i + 3]]);
        if (done[t]?.some((s) => seenIn(s, x, z))) continue;
        const s = yield* this.scan([x, z], LINE, rooms, boxes, near, changed, roofOf, scans);
        if (!s.rings.length) continue;
        found.push(s);
        put(done, s);
      }
    }
    // Those that touch a room, those that touch these, and so on. A strip between two loops goes all the way round: the room is in its hole.
    let left = found.filter((s) => s.shut), next = left.filter((s) => (s.floor ??= buffer(chain(s.walls), HALF, 0.01).some((p) => area(p) < -MIN_AREA && inScan(s, p[0].X / SCALE, p[0].Y / SCALE))) || rooms.some((r, k) => meets(boxes[k], s.box, 0.02) && s.rings.some((f) => touch(f, r.outline, 0.02))));
    const out: Room[] = [];
    while (next.length) {
      const now = next;
      for (const s of now) {
        if (s.room === undefined) { const got = around(chain(s.walls), [toPath(s.rings[0]).reverse()], [s.at[0], s.at[1]], LINE, 0); s.room = got ? { id: this.nextId++, ...trimmed(got) } : null; }
        // Two such strips can end up with the same outline. A roof needs only one of them.
        const { room } = s;
        if (room && ![rooms, out].some((q) => q.some((o) => o.outline.length === room.outline.length && o.outline.every((v, i) => v === room.outline[i])))) out.push(room);
      }
      left = left.filter((s) => !now.includes(s));
      next = left.filter((s) => now.some((o) => meets(o.box, s.box, 0.1) && s.rings.some((f) => o.rings.some((g) => touch(f, g, 0.1)))));
    }
    // A slot between two walls can have floor and yet be too narrow to be seen, if a roof from one side ends on it.
    const seen: Scan[][] = [];
    for (const [x, z, mx, mz] of slots) {
      if (out.some((r) => inRing(r.outline, x, z)) || seen[at(mx) * NT + at(mz)]?.some((s) => seenIn(s, mx, mz))) continue;
      const s = yield* this.scan([mx, mz], THIN, [], [], near, changed, roofOf, scans);
      if (!s.rings.length) continue;
      put(seen, s);
      if (s.room === undefined) {
        const back = s.shut && toPath(s.rings[0]).reverse(), got = back && -area(back) > MIN_GAP && around(chain(s.walls), [back], [mx, mz], THIN, MIN_GAP);
        s.room = got ? { id: this.nextId++, ...trimmed(got) } : null;
      }
      if (s.room) out.push(s.room);
    }
    return out;
  }

  /** The box around the cells of one area within a tile. */
  private reach(t: number, l: number): Box {
    const x = Math.floor(t / NT) * TILE - GRID_HALF, z = (t % NT) * TILE - GRID_HALF, [i0, i1, j0, j1] = this.raster[t].spans?.[l] ?? [0, N - 1, 0, N - 1];
    return { x0: x + i0 * CELL, x1: x + (i1 + 1) * CELL, z0: z + j0 * CELL, z1: z + (j1 + 1) * CELL };
  }

  private ways = new Map<string, Ways>();
  /** The free ground at each of the places looked at, by the walls there. */
  private views = new Map<string, number[][]>();
  /**
   * Where a way too narrow for the grid leads on from this area. Any such way runs through cells the
   * grid is not sure of, so follow those until another area is close, and look there exactly.
   */
  private slits(m: [number, number][], near: (t: number) => SegLike[]): Ways {
    const views = new Map<string, number[][]>(), mine = new Uint8Array(this.base[NT * NT - 1] + this.raster[NT * NT - 1].n), W = NT * N, boxes = m.map(([t, l]) => this.reach(t, l)), to = new Map<number, [number, number]>();
    const tileOf = (cx: number, cz: number) => Math.floor(cx / N) * NT + Math.floor(cz / N), mid = (c: number) => (c + 0.5) * CELL - GRID_HALF;
    const inside = (cx: number, cz: number) => cx >= 0 && cz >= 0 && cx < W && cz < W;
    const areaAt = (cx: number, cz: number) => { const t = tileOf(cx, cz), l = this.raster[t].label[(cx % N) * N + (cz % N)]; return l ? this.base[t] + l - 1 : -1; };
    const unsure = (cx: number, cz: number) => this.raster[tileOf(cx, cz)].loose?.[(cx % N) * N + (cz % N)] === 1;
    for (const [t, l] of m) mine[this.base[t] + l] = 1;
    // The unsure cells beside this area, and from which cell each was reached.
    const from = FROM, queue: number[] = [], look = new Set<number>();
    for (const [t, l] of m) {
      // Next door only where it reaches the border.
      const { label } = this.raster[t], a = Math.floor(t / NT), b = t % NT, side = [false, false, false, false];
      for (let k = 0; k < N; k++) { if (label[k] === l + 1) side[0] = true; if (label[N * (N - 1) + k] === l + 1) side[1] = true; if (label[k * N] === l + 1) side[2] = true; if (label[k * N + N - 1] === l + 1) side[3] = true; }
      for (let i = side[0] ? -1 : 0; i <= (side[1] ? 1 : 0); i++) for (let j = side[2] ? -1 : 0; j <= (side[3] ? 1 : 0); j++) if (a + i >= 0 && b + j >= 0 && a + i < NT && b + j < NT) look.add((a + i) * NT + b + j);
    }
    for (const t of look) {
      const { edge } = this.raster[t], X = Math.floor(t / NT) * N, Z = (t % NT) * N;
      if (edge) for (const k of edge) {
        const i = Math.floor(k / N), j = k % N;
        for (let u = X + i - 1; u < X + i + 2; u++) for (let v = Z + j - 1; v < Z + j + 2; v++) if (inside(u, v)) { const n = areaAt(u, v); if (n >= 0 && mine[n]) { const c = (X + i) * W + Z + j; from[c] = -2; queue.push(c); u = v = W * 2; } }
      }
    }
    for (const [t, l] of m) {
      const c = Math.floor(t / NT) * N * W + (t % NT) * N;
      for (const k of this.raster[t].rims?.[l] ?? []) { const e = c + Math.floor(k / N) * W + (k % N); if (!from[e]) { from[e] = -2; queue.push(e); } }
    }
    const seen: Box[] = [];
    for (let q = 0; q < queue.length; q++) {
      const c = queue[q], cx = Math.floor(c / W), cz = c % W;
      const others: number[] = [], i = cx % N, j = cz % N;
      if (i > 0 && j > 0 && i < N - 1 && j < N - 1) {
        // All neighbours in the same tile, as for most: a quicker way to do the same.
        const t = tileOf(cx, cz), { label, loose } = this.raster[t], k = i * N + j, base = this.base[t] - 1;
        let alone = true;
        for (const o of BESIDE) { const l = label[k + o]; if (l && !mine[base + l]) { alone = false; break; } }
        if (alone) {
          for (let o = 0; o < 8; o++) if (loose![k + BESIDE[o]] === 1) { const e = c + (BESIDE_X[o] * W + BESIDE_Z[o]); if (!from[e]) { from[e] = c + 1; queue.push(e); } }
          continue;
        }
      }
      for (let u = cx - 1; u < cx + 2; u++) for (let v = cz - 1; v < cz + 2; v++) if (inside(u, v)) { const n = areaAt(u, v); if (n >= 0 && !mine[n]) others.push(u * W + v); }
      if (others.length) {
        const x = mid(cx), z = mid(cz);
        if (others.every((o) => to.has(areaAt(Math.floor(o / W), o % W))) || seen.some((b) => inBox(b, x, z))) continue;
        // The way there, with some room around it.
        const b: Box = { x0: x, x1: x, z0: z, z1: z }, put = (o: number) => { const x = mid(Math.floor(o / W)), z = mid(o % W); b.x0 = Math.min(b.x0, x); b.x1 = Math.max(b.x1, x); b.z0 = Math.min(b.z0, z); b.z1 = Math.max(b.z1, z); };
        others.forEach(put);
        for (let p = c; ; p = from[p] - 1) { put(p); if (from[p] === -2) break; }
        seen.push({ x0: b.x0 - 0.2, x1: b.x1 + 0.2, z0: b.z0 - 0.2, z1: b.z1 + 0.2 });
        const M = 0.4, x0 = b.x0 - M, x1 = b.x1 + M, z0 = b.z0 - M, z1 = b.z1 + M, walls = new Map<number, SegLike>(), at = (v: number) => Math.max(0, Math.min(NT - 1, Math.floor((v + GRID_HALF) / TILE)));
        for (let i = at(x0); i <= at(x1); i++) for (let j = at(z0); j <= at(z1); j++) { for (const s of near(i * NT + j)) if (toBox({ x0, x1, z0, z1 }, s) < SEAL) walls.set(s.uid, s); }
        boxes.push({ x0, x1, z0, z1 });
        const list = [...walls.values()].sort(order), key = `${x0},${z0},${x1},${z1}|${list.map((s) => s.uid).join()}`;
        const free = this.views.get(key) ?? boolean(ctDifference, [toPath([x0, z0, x1, z0, x1, z1, x0, z1])], buffer(chain(list), SEAL, 0.02)).filter((p) => area(p) > 0).map(fromPath);
        views.set(key, free);
        for (const f of free) {
          const g = boxOf(f), cell = (v: number) => Math.max(0, Math.min(W - 1, Math.floor((v + GRID_HALF) / CELL))), reached = new Map<number, [number, number]>();
          let own = false;
          for (let u = cell(g.x0); u <= cell(g.x1); u++) for (let v = cell(g.z0); v <= cell(g.z1); v++) {
            const n = areaAt(u, v);
            if (n < 0 || (mine[n] ? own : reached.has(n)) || !inRing(f, mid(u), mid(v))) continue;
            if (mine[n]) own = true; else reached.set(n, [mid(u), mid(v)]);
          }
          if (own) for (const [n, spot] of reached) if (!to.has(n)) to.set(n, spot);
        }
        continue;
      }
      for (let u = cx - 1; u < cx + 2; u++) for (let v = cz - 1; v < cz + 2; v++) if (inside(u, v) && unsure(u, v) && !from[u * W + v]) { from[u * W + v] = c + 1; queue.push(u * W + v); }
    }
    // Cells further along a passage, a box per tile.
    const along = new Map<number, Box>();
    for (const c of queue) {
      if (from[c] !== -2) { const u = Math.floor(c / W), v = c % W, t = tileOf(u, v), x = mid(u), z = mid(v), b = along.get(t); if (!b) along.set(t, { x0: x, x1: x, z0: z, z1: z }); else { b.x0 = Math.min(b.x0, x); b.x1 = Math.max(b.x1, x); b.z0 = Math.min(b.z0, z); b.z1 = Math.max(b.z1, z); } }
      from[c] = 0;
    }
    return { views, boxes: [...boxes, ...along.values()], to: [...to.values()] };
  }

  private small = new WeakMap<Loop, Nook[]>();
  /** What a narrow closed wall encloses all by itself. */
  private nooks(w: Loop): Nook[] {
    let got = this.small.get(w);
    if (got) return got;
    this.small.set(w, (got = []));
    const line = toPath(w.pts.flat());
    let round = 0;
    for (let i = 0; i < line.length; i++) { const p = line[i], q = line[(i + 1) % line.length]; round += len(q.X - p.X, q.Y - p.Y) / SCALE; }
    if (!w.closed || Math.abs(area(line)) > BROAD * round) return got;
    const R = THIN, lines = [[...line, line[0]]], rings = buffer(lines, R, 0.002);
    for (const p of rings) {
      if (area(p) > -MIN_AREA) continue;
      const f = fromPath(p);
      // Spots just inside its edge, all the way round.
      const all: [number, number][] = [], spots: [number, number][] = [];
      for (const deep of [0.02, 0.004]) {
        for (let i = 0; i < f.length; i += 2) {
          const x = f[i], z = f[i + 1], dx = f[(i + 2) % f.length] - x, dz = f[(i + 3) % f.length] - z, l = len(dx, dz), k = Math.ceil(l / 0.25);
          for (let q = 0; q < k; q++) all.push([x + (dx * (q + 0.5)) / k + (dz / l) * deep, z + (dz * (q + 0.5)) / k - (dx / l) * deep]);
        }
        for (let i = 0; i < all.length; i += Math.ceil(all.length / 60)) if (inRing(f, all[i][0], all[i][1])) spots.push(all[i]);
        if (spots.length) break;
        all.length = 0; // A mere crack: closer to the edge, then.
      }
      const at = spots[0];
      const found = at && around(lines, rings, at, R);
      if (found) got.push({ spots, room: { id: this.nextId++, ...pointed(trimmed(found), tips(lines, at, toPath(found.floor), R)) } });
    }
    return got;
  }

  /** The grid areas right beside a segment and past its ends. */
  private areasBeside(s: SegLike): number[] {
    const dx = s.bx - s.ax, dz = s.bz - s.az, l = len(dx, dz), k = Math.max(1, Math.ceil(l / 0.3)), out: number[] = [], D = SEAL + 0.1;
    const put = (x: number, z: number) => { const n = this.node(x, z); if (n >= 0 && !out.includes(n)) out.push(n); };
    for (let i = 0; i <= k; i++) {
      const x = s.ax + (dx * i) / k, z = s.az + (dz * i) / k;
      put(x - (dz / l) * D, z + (dx / l) * D); put(x + (dz / l) * D, z - (dx / l) * D);
    }
    put(s.ax - (dx / l) * D, s.az - (dz / l) * D); put(s.bx + (dx / l) * D, s.bz + (dz / l) * D);
    return out;
  }

  /** The room around this spot, going by these walls only. */
  private look(segs: SegLike[], at: [number, number], seenWalls: Map<string, Room[]>, R = SEAL): Room | null {
    const key = (R === SEAL ? '' : R + ':') + segs.map((s) => s.uid).join();
    let known = seenWalls.get(key) ?? this.byWalls.get(key);
    seenWalls.set(key, (known ??= []));
    let room = known.find((r) => inRing(r.floor, at[0], at[1])) ?? null;
    if (!room) { const found = trace(segs, at, R); if (found) known.push((room = { id: this.nextId++, ...found })); }
    return room;
  }

  /** The middle of the grid cell furthest from any wall: near the edge, grid and outline can disagree. */
  private spot(m: [number, number][]): [number, number] {
    let best = -1, tile = 0, cell = 0;
    for (const [t, l] of m) {
      const r = this.raster[t], [d, k] = (r.deep ??= deepest(r))[l];
      if (d > best) { best = d; tile = t; cell = k; }
    }
    return [Math.floor(tile / NT) * TILE - GRID_HALF + (Math.floor(cell / N) + 0.5) * CELL, (tile % NT) * TILE - GRID_HALF + ((cell % N) + 0.5) * CELL];
  }
}

const boxOf = (f: number[]): Box => { let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity; for (let i = 0; i < f.length; i += 2) { x0 = Math.min(x0, f[i]); x1 = Math.max(x1, f[i]); z0 = Math.min(z0, f[i + 1]); z1 = Math.max(z1, f[i + 1]); } return { x0, x1, z0, z1 }; };
const order = (a: SegLike, b: SegLike) => a.ax - b.ax || a.az - b.az || a.bx - b.bx || a.bz - b.bz;

/** Chain segments that follow each other into longer lines. */
function chain(segs: SegLike[]): Paths {
  const from = new Map<string, SegLike>(), ends = new Set<string>(), used = new Set<SegLike>(), out: Paths = [];
  for (const s of segs) { from.set(`${s.ax},${s.az}`, s); ends.add(`${s.bx},${s.bz}`); }
  const follow = (s: SegLike | undefined) => {
    if (!s || used.has(s)) return;
    const line = toPath([s.ax, s.az]);
    for (; s && !used.has(s); s = from.get(`${s.bx},${s.bz}`)) { used.add(s); line.push(...toPath([s.bx, s.bz])); }
    out.push(line);
  };
  for (const s of segs) if (!ends.has(`${s.ax},${s.az}`)) follow(s);
  for (const s of segs) follow(s);
  return out;
}

type Traced = { outline: number[]; floor: number[]; raw?: number[]; trim?: (others: SegLike[]) => Cut; snug?: () => number[] };
const trace = (segs: SegLike[], at: [number, number], R: number) => { const lines = chain(segs); return around(lines, buffer(lines, R, 0.02), at, R); };
/** The same outlines with these narrow ends added. */
function pointed<T extends { outline: number[]; raw?: number[]; snug?: () => number[] }>(r: T, more: Paths | null): T {
  if (!more?.length) return r;
  const grow = (f: number[]) => fromPath(boolean(ctUnion, [toPath(f), ...more], []).sort((a, b) => area(b) - area(a))[0]), { snug } = r;
  return { ...r, outline: grow(r.outline), raw: r.raw && grow(r.raw), snug: snug && (() => grow(snug())) };
}

/** Cuts off long corners where no two walls meet. Where a wall runs on past a round tower the floor has such a corner, but it points along the free wall. */
function blunt(q: Path, hole: Path, lines: Paths, R: number): Path {
  const most = Math.max(4 * R, 0.5) * SCALE;
  return q.flatMap((v, i) => {
    let d = Infinity;
    for (const h of hole) d = Math.min(d, len(h.X - v.X, h.Y - v.Y));
    if (d <= most || doubled(lines, v.X, v.Y, 2 * HALF)) return [v];
    return [q[(i + q.length - 1) % q.length], q[(i + 1) % q.length]].map((o) => { const l = len(o.X - v.X, o.Y - v.Y), t = Math.min(1, (d - most) / l); return { X: Math.round(v.X + (o.X - v.X) * t), Y: Math.round(v.Y + (o.Y - v.Y) * t) }; });
  });
}

/** Corners sharper than about 31 degrees: so narrow that well before the tip there is only wall. */
function spikes(lines: Paths): Path {
  const at = new Map<string, { p: Path[number]; to: [number, number][] }>(), out: Path = [];
  const put = (p: Path[number], q: Path[number]) => {
    const l = len(q.X - p.X, q.Y - p.Y), key = `${p.X},${p.Y}`;
    if (!l) return;
    let e = at.get(key); if (!e) at.set(key, (e = { p, to: [] }));
    e.to.push([(q.X - p.X) / l, (q.Y - p.Y) / l]);
  };
  for (const l of lines) for (let i = 1; i < l.length; i++) { put(l[i - 1], l[i]); put(l[i], l[i - 1]); }
  for (const { p, to } of at.values()) if (to.some((u, i) => to.some((v, j) => j < i && u[0] * v[0] + u[1] * v[1] > 0.857))) out.push(p);
  return out;
}
/** Are there two stretches of wall on top of each other, or nearly, at this spot? */
function doubled(lines: Paths, x: number, y: number, far = 0.08): boolean {
  let n = 0;
  for (const l of lines) for (let i = 1, on = false; i < l.length; i++) { const now = distSeg2(x, y, l[i - 1].X, l[i - 1].Y, l[i].X, l[i].Y) < (far * SCALE) ** 2; if (now && !on) n++; on = now; }
  return n > 1;
}
/** The narrow ends of the room around this spot that lead into such corners, walls included; null if there are no such corners. Going by the floor alone, they would be missed. */
function tips(lines: Paths, at: [number, number], hole: Path, R: number): Paths | null {
  const ends = spikes(lines);
  if (!ends.length) return null;
  const fine = 0.004, back = ringAround(buffer(lines, fine, 0.002), -1, MIN_AREA, at[0], at[1]);
  // With a slit somewhere the ground is not closed in.
  if (!back) return [];
  const narrow = boolean(ctDifference, [back.slice().reverse()], offset([hole], R * 1.05, jtMiter, 1.5)).filter((q) => area(q) > 1e-4), out: Paths = [];
  for (const q of narrow) for (const e of ends) {
    let d = 2.5 * SCALE, near: Path[number] | null = null;
    for (const p of q) { const l = len(p.X - e.X, p.Y - e.Y); if (l < d) { d = l; near = p; } }
    // Even lines this thin meet before the very tip, and the two sides may cross there. But they must run on side by side all the way.
    if (near && d > 0.3 * SCALE) for (let k = 0.2 * SCALE; near && k < d; k += 0.2 * SCALE) if (!doubled(lines, e.X + ((near.X - e.X) * k) / d, e.Y + ((near.Y - e.Y) * k) / d)) near = null;
    if (near) out.push(...offset([q], SEAL + fine, jtMiter, 1.5), ...(d > 1 ? buffer([[near, e]], SEAL, 0.01) : []));
  }
  return out;
}

/** The hole at this spot in walls of half thickness R along these lines. */
function around(lines: Paths, walls: Paths, at: [number, number], R: number, minArea = MIN_AREA): Traced | null {
  const back = ringAround(walls, -1, minArea, at[0], at[1]);
  if (!back) return null;
  const hole = tidy(back.slice().reverse(), 0.003);
  // Out to the middle of the walls, corners as sharp as the walls make them; then to their far side.
  const rings = offset(offset([hole], R, jtMiter, 60).map((q) => blunt(q, hole, lines, R)), SEAL, jtMiter, 1.5).sort((a, b) => area(b) - area(a)), outline = rings[0];
  if (!outline) return null;
  // Where walls meet at a shallow angle, that corner can lie far beyond the end of the walls. Keep to the walls then.
  const far = (SEAL * 1.5 + 0.2) * SCALE, near = (p: Path[number]) => lines.some((l) => l.some((b, i) => i > 0 && distSeg2(p.X, p.Y, l[i - 1].X, l[i - 1].Y, b.X, b.Y) < far * far));
  // A corner beyond all walls may happen to lie beside some other one, so look along the sides too.
  const along = (p: Path[number], i: number) => {
    const q = outline[(i + 1) % outline.length], n = Math.ceil(len(q.X - p.X, q.Y - p.Y) / SCALE / 0.8);
    for (let k = 0; k < n; k++) if (!near({ X: p.X + ((q.X - p.X) * k) / n, Y: p.Y + ((q.Y - p.Y) * k) / n })) return false;
    return true;
  };
  const strips = new Map<number, Paths>(), strip = (wide: number) => { let q = strips.get(wide); if (!q) strips.set(wide, (q = buffer(lines, wide, 0.01))); return q; };
  // The walls with this hole filled in, if we were given them.
  const least = Math.max(R, SEAL) * 1.02, whole = R >= SEAL && walls.some((p) => area(p) > 0) ? walls.filter((p) => p !== back) : null;
  const cut = (wide: number, extra: Paths = []): [number[] | null, boolean] => {
    const parts = boolean(ctIntersection, rings, whole && wide === least ? [...whole, ...extra] : [hole, ...strip(wide), ...extra]).sort((a, b) => area(b) - area(a)), mine = parts.find((p) => area(p) > 0 && inPath(p, at[0], at[1]));
    return [mine ? fromPath(mine) : null, parts.some((p) => area(p) < -0.02)];
  };
  const snug = (extra: Paths = []) => cut(least, extra)[0] ?? fromPath(outline);
  // Such a corner can also reach across a gateway and close it.
  if (!rings.some((q) => area(q) < 0) && outline.every(along)) return { outline: fromPath(outline), floor: fromPath(hole), snug: () => snug() };
  const raw = fromPath(outline), out: Traced = { outline: raw, floor: fromPath(hole), raw, snug: () => snug() };
  // In a big jumble the gentler cut hardly ever works out, and takes long.
  out.trim = (others) => {
    const extra = others.length ? buffer(chain(others), least, 0.01) : [], close = () => snug(extra);
    if (R > SEAL || hole.length > 80) return { outline: close(), snug: close };
    const [f, holes] = cut(SEAL * 1.45, extra);
    return { outline: f && !holes ? f : close(), snug: close };
  };
  return out;
}
/** Cut a room's roof back to the walls, once all of those are known. */
function trimmed<T extends Traced>(r: T, others: SegLike[] = []): T { if (r.trim) { Object.assign(r, r.trim(others)); r.trim = undefined; } return r; }
