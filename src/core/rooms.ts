// Finds the ground that walls enclose. A fine grid answers "is this spot indoors?" quickly and
// tells which walls surround a room; the room's exact outline then comes from those walls.
import type { Paths } from 'clipper-lib';
import { area, buffer, fromPath, jtMiter, offset, ringAround, tidy, toPath } from './clip.ts';
import { GRID_HALF, HALF, TILE } from './constants.ts';
import { distSeg2, inRing, len } from './geom.ts';

export interface SegLike { uid: number; ax: number; az: number; bx: number; bz: number }
export interface Room { id: number; /** Inside plus the walls around it, flat ring. */ outline: number[]; /** Just the floor. */ floor: number[] }

const N = 50, CELL = TILE / N;
export const NT = Math.ceil((GRID_HALF * 2) / TILE);
/** Walls count as this much thicker here, so hairline slits do not keep a room open. */
export const SEAL = HALF + 0.07;
/** Floors smaller than this are pockets between walls, not rooms. */
const MIN_CELLS = 5, MIN_AREA = 0.02;
/** Up to this many cells it is not worth searching far and wide for an outline that was not found nearby. */
const POCKET = 20;

interface Raster { label: Uint16Array; n: number; /** Cells per label. */ size: number[]; /** Per label, how deep its deepest cell lies and which one that is. */ deep?: [number, number][] }
const DEPTH = new Int32Array(N * N);
function deepest({ label, n }: Raster): [number, number][] {
  // Distance to the nearest wall cell, in steps (straight 5, diagonal 7), swept there and back.
  const D = DEPTH, best = Array.from({ length: n }, (): [number, number] => [-1, 0]);
  for (let k = 0; k < N * N; k++) {
    if (!label[k]) { D[k] = 0; continue; }
    const j = k % N;
    let d = 9999;
    if (j) d = Math.min(d, D[k - 1] + 5);
    if (k >= N) { d = Math.min(d, D[k - N] + 5); if (j) d = Math.min(d, D[k - N - 1] + 7); if (j < N - 1) d = Math.min(d, D[k - N + 1] + 7); }
    D[k] = d;
  }
  for (let k = N * N - 1; k >= 0; k--) {
    if (!label[k]) continue;
    const j = k % N;
    let d = D[k];
    if (j < N - 1) d = Math.min(d, D[k + 1] + 5);
    if (k < N * (N - 1)) { d = Math.min(d, D[k + N] + 5); if (j) d = Math.min(d, D[k + N - 1] + 7); if (j < N - 1) d = Math.min(d, D[k + N + 1] + 7); }
    D[k] = d;
    const b = best[label[k] - 1];
    if (d >= b[0]) { b[0] = d; b[1] = k; }
  }
  return best;
}
const STACK = new Int32Array(N * N);
const EMPTY: Raster = { label: new Uint16Array(N * N).fill(1), n: 1, size: [N * N] };

export class Rooms {
  private raster: Raster[] = new Array(NT * NT).fill(EMPTY);
  private base = new Int32Array(NT * NT + 1);
  /** Room number per label, 0 = outdoors. */
  private roomOf: Int32Array = new Int32Array(NT * NT + 1);
  private byMembers = new Map<string, Room | null>();
  private byWalls = new Map<string, Room[]>();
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
  /** Is this spot inside a room? (False on the walls themselves.) */
  indoors(x: number, z: number): boolean { const n = this.node(x, z); return n >= 0 && this.roomOf[n] > 0; }

  /** Like indoors, but also true in shafts too small to count as a room. */
  enclosed(x: number, z: number): boolean { const n = this.node(x, z); return n >= 0 && this.roomOf[n] !== 0; }

  /** Per tile, which of its areas are enclosed. */
  private inside: string[] = new Array(NT * NT).fill('0');
  /** Tiles where that changed, and whether there is or was any room there. Whoever uses them empties the list. */
  readonly flipped = new Map<number, boolean>();

  private draw(t: number, segs: SegLike[]): Raster {
    if (!segs.length) return EMPTY;
    const x0 = Math.floor(t / NT) * TILE - GRID_HALF + CELL / 2, z0 = (t % NT) * TILE - GRID_HALF + CELL / 2;
    const label = new Uint16Array(N * N).fill(65535), R2 = SEAL * SEAL;
    for (const s of segs) {
      const lo = (v: number, o: number) => Math.max(0, Math.ceil((v - SEAL - o) / CELL)), hi = (v: number, o: number) => Math.min(N - 1, Math.floor((v + SEAL - o) / CELL));
      const i1 = hi(Math.max(s.ax, s.bx), x0), j0 = lo(Math.min(s.az, s.bz), z0), j1 = hi(Math.max(s.az, s.bz), z0);
      for (let i = lo(Math.min(s.ax, s.bx), x0); i <= i1; i++) for (let j = j0; j <= j1; j++)
        if (label[i * N + j] && distSeg2(x0 + i * CELL, z0 + j * CELL, s.ax, s.az, s.bx, s.bz) < R2) label[i * N + j] = 0;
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
    return { label, n, size };
  }

  /** near(t) lists the segments that may touch tile t, in a stable order. Returns true if any room changed. */
  *update(dirty: Set<number>, near: (t: number) => SegLike[]): Generator<void, boolean> {
    if (!dirty.size) return false;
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
      if (room === undefined) { room = this.measure(m, near, seenWalls); yield; }
      if (!room) { if (m.reduce((a, [t, l]) => a + this.raster[t].size[l], 0) > POCKET) lost.push(m); else seen.set(key, null); continue; }
      seen.set(key, room);
      if (!list.includes(room)) list.push(room);
      for (const [t, l] of m) roomOf[this.base[t] + l] = room.id;
    }
    // The grid can see two rooms where walls almost touch but the exact outline is one, so that
    // neither half knows enough walls. Look again at all of those together, then at everything.
    for (const wide of [false, true]) for (let i = 0; i < lost.length; i++) {
      const m = lost[i], at = this.spot(m);
      let room = list.find((r) => inRing(r.floor, at[0], at[1])) ?? null;
      if (!room) {
        const all = new Map<number, SegLike>(), tiles = wide ? this.raster.flatMap((r, t) => (r === EMPTY ? [] : [t])) : lost.flat().map((q) => q[0]);
        for (const t of new Set(tiles)) for (const s of near(t)) all.set(s.uid, s);
        room = this.look([...all.values()].sort(order), at, seenWalls);
        yield;
      }
      if (!room) continue;
      if (!list.includes(room)) list.push(room);
      for (const [t, l] of m) roomOf[this.base[t] + l] = room.id;
      lost.splice(i--, 1);
    }
    this.roomOf = roomOf;
    for (let t = 0; t < NT * NT; t++) {
      let now = '';
      for (let l = 0; l < this.raster[t].n; l++) now += roomOf[this.base[t] + l] ? 1 : 0;
      if (now !== this.inside[t] || dirty.has(t)) { this.flipped.set(t, this.flipped.get(t) || now.includes('1') || this.inside[t].includes('1')); this.inside[t] = now; }
    }
    this.byMembers = seen;
    for (const [k, r] of this.byWalls) if (!seenWalls.has(k) && r.some((q) => list.includes(q))) seenWalls.set(k, r);
    this.byWalls = seenWalls;
    const changed = list.length !== this.list.length || list.some((r, i) => r !== this.list[i]);
    this.list = list;
    return changed;
  }

  private measure(m: [number, number][], near: (t: number) => SegLike[], seenWalls: Map<string, Room[]>): Room | null {
    const mine = new Set(m.map(([t, l]) => this.base[t] + l)), all = new Map<number, SegLike>();
    for (const t of new Set(m.map((q) => q[0]))) for (const s of near(t)) Rooms.tilesOf(s, (q) => { if (q === t) all.set(s.uid, s); }); // only walls whose changes would send us back here
    const around: SegLike[] = [];
    for (const s of all.values()) {
      const dx = s.bx - s.ax, dz = s.bz - s.az, l = len(dx, dz), k = Math.max(1, Math.ceil(l / 0.3));
      let hit = false;
      for (let i = 0; i <= k && !hit; i++) for (const o of [SEAL + 0.1, -SEAL - 0.1]) {
        const x = s.ax + (dx * i) / k - (dz / l) * o, z = s.az + (dz * i) / k + (dx / l) * o;
        if (mine.has(this.node(x, z))) { hit = true; break; }
      }
      if (hit) around.push(s);
    }
    around.sort(order);
    const at = this.spot(m);
    return this.look(around, at, seenWalls) ?? this.look([...all.values()].sort(order), at, seenWalls);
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

function trace(segs: SegLike[], at: [number, number]): { outline: number[]; floor: number[] } | null {
  const back = ringAround(buffer(chain(segs), SEAL, 0.02), -1, MIN_AREA, at[0], at[1]);
  if (!back) return null;
  const hole = tidy(back.slice().reverse(), 0.003);
  // Out to the middle of the walls, corners as sharp as the walls make them; then to their far side.
  const outline = offset(offset([hole], SEAL, jtMiter, 60), SEAL, jtMiter, 1.5).sort((a, b) => area(b) - area(a))[0];
  return outline ? { outline: fromPath(outline), floor: fromPath(hole) } : null;
}
