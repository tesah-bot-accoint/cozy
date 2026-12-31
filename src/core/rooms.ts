// Finds the ground that walls enclose. A fine grid answers "is this spot indoors?" quickly and
// tells which walls surround a room; the room's exact outline then comes from those walls.
import type { Path, Paths } from 'clipper-lib';
import { area, boolean, buffer, ctDifference, ctIntersection, ctUnion, fromPath, inPath, jtMiter, offset, ringAround, SCALE, tidy, toPath } from './clip.ts';
import { GRID_HALF, HALF, TILE } from './constants.ts';
import { distSeg2, inRing, len } from './geom.ts';

export interface SegLike { uid: number; /** Which wall, and which piece of it. */ w: number; i: number; ax: number; az: number; bx: number; bz: number }
export interface Loop { readonly pts: readonly (readonly [number, number])[]; readonly closed: boolean }
export interface Room { id: number; /** Inside plus the walls around it, flat ring. */ outline: number[]; /** Just the floor. */ floor: number[]; /** The outline before it was cut back to the walls, if it was. */ raw?: number[]; trim?: () => number[]; /** Other tiles whose walls it depends on. */ needs?: Set<number> }

const N = 50, CELL = TILE / N;
/** Walls as thick as they really are, give or take a hair. */
const THIN = HALF + 0.01;
export const NT = Math.ceil((GRID_HALF * 2) / TILE);
/** Walls count as this much thicker here, so hairline slits do not keep a room open. */
export const SEAL = HALF + 0.07;
/** Floors smaller than this are pockets between walls, not rooms. */
const MIN_CELLS = 2, MIN_AREA = 0.003, MIN_GAP = 0.01;
/** Loops whose area is more than this times their length are wide enough for the grid to see. */
const BROAD = 0.4;
/** Up to this many cells it is not worth searching far and wide for an outline that was not found nearby. */
const POCKET = 20;

/** A room the grid itself cannot see, and some spots all over it. */
interface Nook { spots: [number, number][]; room: Room }
interface Look { floor: number[]; room: Room | null; done: boolean }
interface Raster { /** Spots between walls too close together for the grid, x and z by turns. */ tight?: number[]; label: Uint16Array; n: number; /** Cells per label. */ size: number[]; /** Per label, how deep its deepest cell lies and which one that is. */ deep?: [number, number][] }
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
const STACK = new Int32Array(N * N), OPEN = new Uint8Array(N * N);
const EMPTY: Raster = { label: new Uint16Array(N * N).fill(1), n: 1, size: [N * N] };

export interface Box { x0: number; x1: number; z0: number; z1: number }

export class Rooms {
  private raster: Raster[] = new Array(NT * NT).fill(EMPTY);
  private base = new Int32Array(NT * NT + 1);
  /** Room number per label, 0 = outdoors. */
  private roomOf: Int32Array = new Int32Array(NT * NT + 1);
  private byMembers = new Map<string, Room | null>();
  /** Areas that look closed in but have no outline, even with all walls around in view. */
  private failed = new Set<string>();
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
    const label = new Uint16Array(N * N).fill(65535), R2 = SEAL * SEAL, H2 = (THIN - CELL / 2) ** 2, open = OPEN.fill(1);
    for (const s of segs) {
      const lo = (v: number, o: number) => Math.max(0, Math.ceil((v - SEAL - o) / CELL)), hi = (v: number, o: number) => Math.min(N - 1, Math.floor((v + SEAL - o) / CELL));
      const i1 = hi(Math.max(s.ax, s.bx), x0), j0 = lo(Math.min(s.az, s.bz), z0), j1 = hi(Math.max(s.az, s.bz), z0);
      for (let i = lo(Math.min(s.ax, s.bx), x0); i <= i1; i++) for (let j = j0; j <= j1; j++) {
        if (!open[i * N + j]) continue;
        const d = distSeg2(x0 + i * CELL, z0 + j * CELL, s.ax, s.az, s.bx, s.bz);
        if (d < R2) { label[i * N + j] = 0; if (d < H2) open[i * N + j] = 0; }
      }
    }
    let n = 0;
    const size: number[] = [];
    for (let k = 0; k < N * N; k++) {
      if (label[k] !== 65535) continue;
      label[k] = ++n; STACK[0] = k;
      let cells = 0, top = 1;
      while (top) {
        const q = STACK[--top], j = q % N;
        cells++;
        if (q >= N && label[q - N] === 65535) { label[q - N] = n; STACK[top++] = q - N; }
        if (q < N * (N - 1) && label[q + N] === 65535) { label[q + N] = n; STACK[top++] = q + N; }
        if (j && label[q - 1] === 65535) { label[q - 1] = n; STACK[top++] = q - 1; }
        if (j < N - 1 && label[q + 1] === 65535) { label[q + 1] = n; STACK[top++] = q + 1; }
      }
      size.push(cells);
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
    return { label, n, size, tight };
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
    const members = new Map<number, [number, number][]>();
    for (let t = 0; t < NT * NT; t++) for (let l = 0; l < this.raster[t].n; l++) {
      const r = root(this.base[t] + l);
      if (r === 0) continue;
      let m = members.get(r); if (!m) members.set(r, (m = [])); m.push([t, l]);
    }
    const seen = new Map<string, Room | null>(), seenWalls = new Map<string, Room[]>(), list: Room[] = [];
    const roomOf = new Int32Array(total);
    for (const m of members.values()) for (const [t, l] of m) roomOf[this.base[t] + l] = -1;
    const lost: [number, number][][] = [];
    for (const m of members.values()) {
      const key = m.map((q) => q.join('.')).join();
      const clean = !m.some((q) => dirty.has(q[0]));
      if (m.length === 1 && this.raster[m[0][0]].size[m[0][1]] < MIN_CELLS) { seen.set(key, null); continue; }
      let room = clean ? this.byMembers.get(key) : undefined;
      if (room?.needs) for (const t of room.needs) if (dirty.has(t)) { room = undefined; break; }
      if (room === undefined) { room = yield* this.measure(m, near, seenWalls); yield; }
      if (!room) { seen.set(key, null); if (m.reduce((a, [t, l]) => a + this.raster[t].size[l], 0) > POCKET) lost.push(m); continue; }
      seen.set(key, room);
      if (!list.includes(room)) list.push(room);
      for (const [t, l] of m) roomOf[this.base[t] + l] = room.id;
    }
    // The grid can see two rooms where walls almost touch but the exact outline is one, so that
    // neither half knows enough walls. Look again at all lost ones close to each other together,
    // then also at the walls further around them.
    const failed = new Set<string>(), ring = (tiles: Iterable<number>, by: number) => {
      const out = new Set<number>();
      for (const t of tiles) for (let i = -by; i <= by; i++) for (let j = -by; j <= by; j++) { const a = Math.floor(t / NT) + i, b = (t % NT) + j; if (a >= 0 && b >= 0 && a < NT && b < NT) out.add(a * NT + b); }
      return out;
    };
    const groups: { members: [number, number][][]; tiles: Set<number>; around: Set<number> }[] = [];
    for (const m of lost) {
      const g = { members: [m], tiles: new Set(m.map((q) => q[0])), around: ring(m.map((q) => q[0]), 1) };
      for (let i = 0; i < groups.length; i++) if ([...groups[i].tiles].some((t) => g.around.has(t))) {
        const [o] = groups.splice(i--, 1);
        g.members = [...o.members, ...g.members]; for (const t of o.tiles) g.tiles.add(t); for (const t of o.around) g.around.add(t);
      }
      groups.push(g);
    }
    for (const { members, tiles } of groups) {
      const wider = ring(tiles, 2), id = members.map((m) => m.map((q) => q.join('.')).join()).join('/');
      const clean = ![...wider].some((t) => dirty.has(t));
      for (const m of members) {
        const at = this.spot(m), key = `${id}@${at}`;
        let room = list.find((r) => inRing(r.floor, at[0], at[1])) ?? null;
        for (const view of [tiles, wider]) {
          if (room || clean && this.failed.has(key)) break;
          const all = new Map<number, SegLike>();
          for (const t of view) for (const s of near(t)) all.set(s.uid, s);
          room = this.look([...all.values()].sort(order), at, seenWalls);
          if (room) trimmed(room);
          yield;
        }
        if (!room) { failed.add(key); continue; }
        if (!list.includes(room)) list.push(room);
        for (const [t, l] of m) roomOf[this.base[t] + l] = room.id;
      }
    }
    // Remembered only now: an update can be dropped half way.
    this.failed = failed;
    // Loops too small or narrow for the grid, unless other rooms cover them completely.
    const add = (n: Nook) => { if (!list.includes(n.room) && n.spots.some(([x, z]) => !list.some((r) => inRing(r.outline, x, z)))) list.push(n.room); };
    for (const w of walls) for (const n of this.nooks(w)) add(n);
    list.push(...(yield* this.gaps(near, list, roomOf)));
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
    for (const [k, r] of this.byWalls) if (!seenWalls.has(k) && r.some((q) => list.includes(q))) seenWalls.set(k, r);
    this.byWalls = seenWalls;
    const changed = list.length !== this.list.length || list.some((r, i) => r !== this.list[i]);
    this.list = list;
    return changed;
  }

  private *measure(m: [number, number][], near: (t: number) => SegLike[], seenWalls: Map<string, Room[]>): Generator<void, Room | null> {
    const mine = new Set(m.map(([t, l]) => this.base[t] + l)), all = new Map<number, SegLike>();
    for (const t of new Set(m.map((q) => q[0]))) for (const s of near(t)) all.set(s.uid, s); // only walls whose changes would send us back here
    const around: SegLike[] = [];
    for (const s of all.values()) {
      let by = this.beside.get(s.uid);
      if (!by) this.beside.set(s.uid, (by = this.areasBeside(s)));
      if (by.some((n) => mine.has(n))) around.push(s);
    }
    // The grid cannot see into sharp nooks, but the walls there carry on from those it does see.
    const got = new Set(around.map((s) => s.w * 65536 + s.i));
    for (const s of all.values()) { const k = s.w * 65536 + s.i; if (!got.has(k) && (got.has(k - 1) || got.has(k + 1) || got.has(k - 2) || got.has(k + 2))) around.push(s); }
    around.sort(order);
    const at = this.spot(m);
    const room = this.look(around, at, seenWalls);
    if (!room) { const r = this.look([...all.values()].sort(order), at, seenWalls); return r && trimmed(r); }
    if (!room.raw) return room;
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
    const known = new Set(around), more = [...all.values()].filter((s) => !known.has(s) && (inRing(room.raw!, s.ax, s.az) || inRing(room.raw!, s.bx, s.bz)));
    const full = more.length ? this.look([...around, ...more].sort(order), at, seenWalls) : room;
    if (full && full !== room) full.needs = room.needs;
    yield;
    return trimmed(full ?? room);
  }

  /** What was seen around a spot: a gap, ground that needs no roof, or not enough yet. */
  private byGap = new Map<string, Look>();
  /** Ground that walls and the rooms found so far close in between them, too narrow for the grid: the arm of a house, a slot between two walls. */
  private *gaps(near: (t: number) => SegLike[], rooms: Room[], roomOf: Int32Array): Generator<void, Room[]> {
    const at = (v: number) => Math.max(0, Math.min(NT - 1, Math.floor((v + GRID_HALF) / TILE))), out: Room[] = [], seen = new Map<string, Look>(), done: number[][] = [];
    const boxes = rooms.map((r) => boxOf(r.outline)), covers = (r: Room, b: Box, x: number, z: number) => x > b.x0 && x < b.x1 && z > b.z0 && z < b.z1 && inRing(r.outline, x, z);
    // Beside a grid area after all, across the border of the tile?
    const beside = (x: number, z: number) => { for (let i = -2; i < 3; i++) for (let j = -2; j < 3; j++) if (this.sizeAt(x + i * CELL, z + j * CELL) >= MIN_CELLS) return true; return false; };
    for (let t = 0; t < NT * NT; t++) {
      const r = this.raster[t];
      const spots = r.tight?.slice() ?? [];
      // Areas that look closed in but whose room was not found.
      if (r !== EMPTY) for (let l = 0; l < r.n; l++) if (roomOf[this.base[t] + l] < 0) spots.push(...this.spot([[t, l]]));
      for (let i = 0; i < spots.length; i += 2) {
        const x = spots[i], z = spots[i + 1];
        if (rooms.some((r, k) => covers(r, boxes[k], x, z)) || done.some((f) => inRing(f, x, z))) continue;
        if (i < (r.tight?.length ?? 0) && beside(x, z)) continue;
        // Look at the walls close by, then further and further out, until the whole gap is in view.
        for (let R = 0.9; R < 30; R *= 2.2) {
          const all = new Map<number, SegLike>(), x0 = x - R, x1 = x + R, z0 = z - R, z1 = z + R;
          for (let i = at(x0); i <= at(x1); i++) for (let j = at(z0); j <= at(z1); j++) for (const s of near(i * NT + j)) if (distSeg2(x, z, s.ax, s.az, s.bx, s.bz) < 2 * R * R) all.set(s.uid, s);
          const segs = [...all.values()].sort(order), by = rooms.filter((_, k) => boxes[k].x1 > x0 && boxes[k].x0 < x1 && boxes[k].z1 > z0 && boxes[k].z0 < z1);
          const key = `${x},${z},${R}|${segs.map((s) => s.uid).join()}|${by.map((r) => r.id).join()}`;
          let look = seen.get(key) ?? this.byGap.get(key);
          if (!look) {
            const lines = chain(segs), solid = boolean(ctUnion, buffer(lines, THIN, 0.02), by.map((r) => toPath(r.outline)));
            // What is left of the square around the spot.
            const p = ringAround(boolean(ctDifference, [toPath([x0, z0, x1, z0, x1, z1, x0, z1])], solid), 1, 0, x, z);
            const f = p ? fromPath(p) : [], b = boxOf(f);
            look = { floor: f, room: null, done: true };
            if (p && Math.min(b.x0 - x0, x1 - b.x1, b.z0 - z0, z1 - b.z1) < 0.001) {
              // It goes on beyond the square. Out into the open, or do we need to see more?
              look.done = false;
              for (let u = b.x0 + CELL / 2; !look.done && u < b.x1; u += CELL) for (let v = b.z0 + CELL / 2; v < b.z1; v += CELL) {
                const n = this.node(u, v);
                if (n >= 0 && roomOf[n] === 0 && inRing(f, u, v)) { look.done = true; break; }
              }
            } else if (p && area(p) > MIN_GAP) {
              const back = p.slice().reverse(), got = around(lines, [back], [x, z], THIN, MIN_GAP);
              if (got) look.room = { id: this.nextId++, ...trimmed(got) };
            }
          }
          if (!seen.has(key) && !this.byGap.has(key)) yield;
          seen.set(key, look);
          if (!look.done) continue;
          done.push(look.floor);
          if (look.room) out.push(look.room);
          break;
        }
      }
    }
    this.byGap = seen;
    return out;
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
    const R = THIN, lines = [[...line, line[0]]], rings = buffer(lines, R, 0.02);
    for (const p of rings) {
      if (area(p) > -MIN_AREA) continue;
      const f = fromPath(p);
      // Spots just inside its edge, all the way round.
      const all: [number, number][] = [], spots: [number, number][] = [];
      for (let i = 0; i < f.length; i += 2) {
        const x = f[i], z = f[i + 1], dx = f[(i + 2) % f.length] - x, dz = f[(i + 3) % f.length] - z, l = len(dx, dz), k = Math.ceil(l / 0.25);
        for (let q = 0; q < k; q++) all.push([x + (dx * (q + 0.5)) / k + (dz / l) * 0.02, z + (dz * (q + 0.5)) / k - (dx / l) * 0.02]);
      }
      for (let i = 0; i < all.length; i += Math.ceil(all.length / 60)) if (inRing(f, all[i][0], all[i][1])) spots.push(all[i]);
      const at = spots[0];
      const found = at && around(lines, rings, at, R);
      if (found) got.push({ spots, room: { id: this.nextId++, ...trimmed(found) } });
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
  private look(segs: SegLike[], at: [number, number], seenWalls: Map<string, Room[]>): Room | null {
    const key = segs.map((s) => s.uid).join();
    let known = seenWalls.get(key) ?? this.byWalls.get(key);
    seenWalls.set(key, (known ??= []));
    let room = known.find((r) => inRing(r.floor, at[0], at[1])) ?? null;
    if (!room) { const found = trace(segs, at); if (found) known.push((room = { id: this.nextId++, ...found })); }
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

type Traced = { outline: number[]; floor: number[]; raw?: number[]; trim?: () => number[] };
const trace = (segs: SegLike[], at: [number, number]) => { const lines = chain(segs); return around(lines, buffer(lines, SEAL, 0.02), at, SEAL); };

/** The hole at this spot in walls of half thickness R along these lines. */
function around(lines: Paths, walls: Paths, at: [number, number], R: number, minArea = MIN_AREA): Traced | null {
  const back = ringAround(walls, -1, minArea, at[0], at[1]);
  if (!back) return null;
  const hole = tidy(back.slice().reverse(), 0.003);
  // Out to the middle of the walls, corners as sharp as the walls make them; then to their far side.
  const outline = offset(offset([hole], R, jtMiter, 60), SEAL, jtMiter, 1.5).sort((a, b) => area(b) - area(a))[0];
  if (!outline) return null;
  // Where walls meet at a shallow angle, that corner can lie far beyond the end of the walls. Keep to the walls then.
  const far = (SEAL * 1.5 + 0.2) * SCALE, near = (p: Path[number]) => lines.some((l) => l.some((b, i) => i > 0 && distSeg2(p.X, p.Y, l[i - 1].X, l[i - 1].Y, b.X, b.Y) < far * far));
  // A corner beyond all walls may happen to lie beside some other one, so look along the sides too.
  const along = (p: Path[number], i: number) => {
    const q = outline[(i + 1) % outline.length], n = Math.ceil(len(q.X - p.X, q.Y - p.Y) / SCALE / 0.8);
    for (let k = 0; k < n; k++) if (!near({ X: p.X + ((q.X - p.X) * k) / n, Y: p.Y + ((q.Y - p.Y) * k) / n })) return false;
    return true;
  };
  if (outline.every(along)) return { outline: fromPath(outline), floor: fromPath(hole) };
  const raw = fromPath(outline), out: Traced = { outline: raw, floor: fromPath(hole), raw };
  out.trim = () => {
    const parts = boolean(ctIntersection, [outline], [hole, ...buffer(lines, SEAL * 1.45, 0.02)]).filter((p) => area(p) > 0).sort((a, b) => area(b) - area(a));
    return fromPath(parts.find((p) => inPath(p, at[0], at[1])) ?? outline);
  };
  return out;
}
/** Cut a room's roof back to the walls, once all of those are known. */
function trimmed<T extends Traced>(r: T): T { if (r.trim) { r.outline = r.trim(); r.trim = undefined; } return r; }
