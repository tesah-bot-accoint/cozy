// The world turns a Doc into stones. setDoc() compares the new doc with the old one and
// rebuilds only what changed, but every result is a pure function of the doc, so it never
// matters how you got there.
//
// How a wall is packed: along each centreline, each course gets a row of seed points. A stone
// is the set of points closer to its seed than to any other (a Voronoi cell), cut to the
// wall's footprint. Cells cannot overlap and leave no holes, whatever is drawn.
import { ctUnion, fromPath, regions, SCALE, toPath } from './clip.ts';
import { COURSES, COURSE_Y, GAP, GRID_HALF, HALF, MIN_SEED, REACH, STONE_LENGTH, TILE } from './constants.ts';
import { emptyDoc, type Doc, type Thing, type Wall } from './doc.ts';
import { clipHalfPlane, cutRegion, distSeg2, inRing, len, ringArea, shortSort, uniteRegions, type Ring } from './geom.ts';
import { hash } from './rng.ts';
import { openOpenings, type Opening } from './openings.ts';
import { LaneMap, onLane, pave, pieces, type Paving, type PavingPiece } from './lanes.ts';
import { SPREAD, standing, stature, THINGS, type Stature } from './things.ts';
import { homeward, plan, ROAM, type Route } from './walkers.ts';
import { regionOf } from './land.ts';
import { climb, growGround, IVY_REACH, LEAF, meadow, roots, type Ground, type Meadow, type Plant, type Root } from './plants.ts';
import { NT, Rooms } from './rooms.ts';
import { Roofs, type Roof } from './roof.ts';
import { beginPiece, emitStone, endPiece, mergePieces, stoneColor, type Piece, type Stone } from './stones.ts';

interface Seg { uid: number; w: number; i: number; ax: number; az: number; bx: number; bz: number; s: number; capA: boolean; capB: boolean; mark: number }
interface Seed {
  w: number; c: number; i: number; x: number; z: number;
  on: boolean; cell: number[];
  /** Outline before and after cutting windows and doors. */
  whole: Part[]; parts: Part[];
  /** 1: the top can be seen, 2: the underside. */
  lit: number; stones: Stone[]; piece: Piece | null; tile: number; mark: number;
}
/** One connected chunk of a cell after cutting it to the footprint. Shared between seeds, never mutated. */
interface Part { outer: number[]; holes: number[][]; tags: number[][] }
interface WallRT { wall: Wall; segs: Seg[]; seeds: Seed[][]; length: number; /** Openings the seeds were placed around. */ cuts: string; roots: Root[] }
export interface TileMesh { v: Float32Array; i: Uint32Array }

const NC = COURSES.length;
/** Courses c and c + LAYOUTS place their joints alike; heights, colours and splits still differ. */
const LAYOUTS = 2;
const PHASE = [0.5, 0];
const BUCKET = 2, NB = (GRID_HALF * 2) / BUCKET;
const bucket = (v: number) => Math.max(0, Math.min(NB - 1, Math.floor((v + GRID_HALF) / BUCKET)));
export const tileOf = (x: number, z: number) => Math.floor((x + GRID_HALF) / TILE) * NT + Math.floor((z + GRID_HALF) / TILE);
/** Most of the land is empty. All of that shares this list, which stays empty. */
const NONE: never[] = [];
/** The list in this spot, to be written to. */
const own = <T>(grid: T[][], i: number): T[] => (grid[i] === NONE ? (grid[i] = []) : grid[i]);
let uid = 0;
const before = (a: Seed, b: Seed) => a.w - b.w || a.i - b.i;

export class World {
  doc: Doc = emptyDoc(0);
  private walls = new Map<number, WallRT>();
  private segGrid: Seg[][] = new Array(NB * NB).fill(NONE);
  private seedGrid: Seed[][][] = Array.from({ length: NC }, () => new Array(NB * NB).fill(NONE));
  private tileSeeds = new Map<number, Set<Seed>>();
  readonly meshes = new Map<number, TileMesh>();
  readonly rooms = new Rooms();
  private roofer = new Roofs();
  private roofList: readonly Roof[] = [];
  private openList: readonly Opening[] = [];
  /** Openings close enough to matter to the stones of each tile. */
  private openAt = new Map<number, Opening[]>();
  private stamp = 0;

  /** The meadow of this seed, which of its plants are up, and the ivy leaves per tile. */
  meadow: Meadow = meadow(0);
  up = { grass: new Uint8Array(this.meadow.grass.x.length).fill(1), flowers: new Uint8Array(this.meadow.flowers.x.length).fill(1) };
  readonly ivy = new Map<number, Float32Array>();
  private tileRoots = new Map<number, Set<Root>>();

  // ---- queries -------------------------------------------------------------
  stones(): Stone[] {
    const out: Stone[] = [];
    for (const w of this.walls.values()) for (const row of w.seeds) for (const s of row) if (s.on) out.push(...s.stones);
    return out;
  }

  /** Bricks and stepping stones per tile. */
  readonly lanes = new Map<number, Paving>();
  private laneMap = new LaneMap();
  private thingList: readonly Thing[] = [];
  /** Lamps and the like, without those that a wall has taken the place of. */
  things(): readonly Thing[] { return this.thingList; }
  private routes = new Map<Thing, Route>();
  private planned: { walls: unknown; things: unknown } = { walls: null, things: null };
  /** Where an animal or a person walks. Worked out when asked for. */
  route(t: Thing): Route {
    if (this.planned.walls !== this.doc.walls || this.planned.things !== this.thingList) { this.routes.clear(); this.planned = { walls: this.doc.walls, things: this.thingList }; }
    let r = this.routes.get(t);
    if (!r) this.routes.set(t, (r = plan(this.doc.seed, t, this.thingList, (q) => this.stature(q).size, this.wallsNear(t.x, t.z, ROAM + 1))));
    return r;
  }
  /** Could it walk straight home from there? */
  clearHome(t: Thing, { x, z }: { x: number; z: number }): boolean { return homeward(t, x, z, this.thingList, (q) => this.stature(q).size, this.wallsNear(t.x, t.z, ROAM + 1)); }
  /** Walls around a spot, as straight pieces of their middle line. */
  wallsNear(x: number, z: number, r: number): readonly { ax: number; az: number; bx: number; bz: number }[] { return [...new Set(this.gather(x, z, r))]; }
  private statures = new Map<Thing, Stature>();
  /** While an edit is still being worked out, what can be said so far. */
  stature(t: Thing): Stature { return this.statures.get(t) ?? this.sizeUp(t); }
  private sizeUp(t: Thing): Stature { return stature(t, this.gather(t.x, t.z, SPREAD), this.rooms.enclosed(t.x, t.z)); }
  paving(): PavingPiece[] { return [...this.lanes.keys()].sort((a, b) => a - b).flatMap((t) => pieces(this.lanes.get(t)!)); }
  roofs(): readonly Roof[] { return this.roofList; }
  openings(): readonly Opening[] { return this.openList; }
  plants(): Plant[] {
    const out: Plant[] = [];
    for (const [kind, f, up] of [['grass', this.meadow.grass, this.up.grass], ['flower', this.meadow.flowers, this.up.flowers]] as const)
      for (let i = 0; i < up.length; i++) if (up[i]) out.push(((f.all ??= [])[i] ??= { kind, x: f.x[i], y: 0, z: f.z[i], r: f.r }));
    for (const t of [...this.ivy.keys()].sort((a, b) => a - b)) { const v = this.ivy.get(t)!; for (let i = 0; i < v.length; i += LEAF) out.push({ kind: 'ivy', x: v[i], y: v[i + 1], z: v[i + 2], r: v[i + 5] }); }
    return out;
  }

  /** Is this spot closed in by walls? */
  enclosed(x: number, z: number): boolean { return this.rooms.enclosed(x, z); }

  /** The wall whose centreline is closest to a point, if one is within r. `skip` ignores one wall. */
  nearestWall(x: number, z: number, r: number, skip = -1): { wall: Wall; s: number; d: number } | null {
    let best: Seg | null = null, d = r * r;
    for (const g of this.gather(x, z, r)) { if (g.w === skip) continue; const e = distSeg2(x, z, g.ax, g.az, g.bx, g.bz); if (e < d) { d = e; best = g; } }
    if (!best) return null;
    const dx = best.bx - best.ax, dz = best.bz - best.az, l = len(dx, dz);
    const t = Math.max(0, Math.min(l, ((x - best.ax) * dx + (z - best.az) * dz) / l));
    return { wall: this.walls.get(best.w)!.wall, s: best.s + t, d: Math.sqrt(d) };
  }

  // ---- update --------------------------------------------------------------
  /** Work still to do. It survives from one doc to the next, so an edit can be spread over frames. */
  private todo = { low: new Set<Seed>(), high: new Set<Seed>(), tiles: new Set<number>(), ground: new Set<number>(), roofs: false, plants: new Set<number>(), ivy: new Set<number>(), lanes: new Set<number>() };
  private job: Generator<void> | null = null;
  /** What changed since it was last asked: stone tiles to show again, and whether roofs did. */
  private news = { tiles: new Set<number>(), roofs: false, openings: false, meadow: true, plants: new Set<number>(), ivy: new Set<number>(), lanes: new Set<number>(), things: false };
  takeNews() { const n = this.news; this.news = { tiles: new Set(), roofs: false, openings: false, meadow: false, plants: new Set(), ivy: new Set(), lanes: new Set(), things: false }; return n; }

  setDoc(doc: Doc) { this.begin(doc); this.run(); }

  /** Finish pending work, or as much as fits in the time given. Returns true when all is done. */
  run(ms = Infinity): boolean {
    const end = ms === Infinity ? Infinity : performance.now() + ms;
    this.job ??= this.work();
    while (!this.job.next().done) if (end !== Infinity && performance.now() >= end) return false;
    this.job = null;
    return true;
  }

  /** Take in a new doc and work out what it affects. */
  begin(doc: Doc) {
    this.job = null;
    const segsChanged: Seg[] = [], seedsIn: Seed[] = [], seedsOut: Seed[] = [], todo = this.todo;
    if (doc.seed !== this.doc.seed) for (const w of [...this.walls.values()]) this.replaceWall(w, null, segsChanged, seedsIn, seedsOut);
    if (doc.seed !== this.doc.seed || regionOf(doc) !== regionOf(this.doc)) {
      this.meadow = meadow(doc.seed, regionOf(doc)); this.news.meadow = true;
      for (const k of ['grass', 'flowers'] as const) this.up[k] = new Uint8Array(this.meadow[k].x.length).fill(1);
      for (let t = 0; t < NT * NT; t++) todo.plants.add(t);
      for (const t of this.laneMap.used()) todo.lanes.add(t);
    }
    // Scenes from before there were roads have no list of them.
    this.laneMap.update(doc.lanes ?? [], (t) => { todo.lanes.add(t); todo.plants.add(t); });
    const next = new Set<number>();
    for (const w of doc.walls) next.add(w.id);
    for (const w of [...this.walls.values()]) if (!next.has(w.wall.id)) this.replaceWall(w, null, segsChanged, seedsIn, seedsOut);
    this.doc = doc;
    const list = openOpenings(doc), at = new Map<number, Opening[]>();
    for (const o of list) { const q = at.get(o.wall); if (q) q.push(o); else at.set(o.wall, [o]); }
    for (const w of doc.walls) {
      const old = this.walls.get(w.id), cuts = at.get(w.id) ?? [];
      if (old?.wall !== w || old.cuts !== cutsKey(cuts)) this.replaceWall(old ?? null, w, segsChanged, seedsIn, seedsOut, cuts);
    }
    const gone = new Set(this.thingList), things = standing(doc, (x, z, r) => this.gather(x, z, r)), changed = things.filter((t) => !gone.delete(t));
    this.thingList = things;
    for (const t of [...changed, ...gone]) { this.news.things = true; tilesNear(t.x, t.z, t.x, t.z, THINGS[t.kind].foot + 0.3, (k) => todo.plants.add(k)); }
    // Openings that came, went or moved.
    const had = new Map(this.openList.map((o) => [openingKey(o), o])), moved: Opening[] = [];
    this.openList = list.map((o) => { const k = openingKey(o), p = had.get(k); had.delete(k); if (!p) moved.push(o); return p ?? o; });
    moved.push(...had.values());
    if (moved.length) {
      this.news.openings = true;
      this.openAt.clear();
      for (const o of this.openList) tilesNear(o.x, o.z, o.x, o.z, REACH + 1, (t) => { const q = this.openAt.get(t); if (q) q.push(o); else this.openAt.set(t, [o]); });
    }
    for (const s of seedsOut) { this.tileSeeds.get(s.tile)?.delete(s); todo.low.delete(s); todo.high.delete(s); if (s.piece) todo.tiles.add(s.tile); }
    const toggled = this.settleSeeds(seedsIn, seedsOut);
    for (const s of toggled) if (!s.on) { todo.low.delete(s); todo.high.delete(s); todo.tiles.add(s.tile); }
    for (const s of this.dirtySeeds(segsChanged, toggled)) (s.c < LAYOUTS ? todo.low : todo.high).add(s);
    // Replaced seeds count as changed above, but there is nothing left to build for them.
    for (const s of seedsOut) { todo.low.delete(s); todo.high.delete(s); }
    for (const o of moved) for (let c = 0; c < NC; c++) this.nearSeeds(c, o.x, o.z, REACH + 1, (s) => { if (s.on && (!s.cell.length || reaches(s.cell, o))) (c < LAYOUTS ? todo.low : todo.high).add(s); });
    for (const s of segsChanged) { Rooms.tilesOf(s, (t) => todo.ground.add(t)); this.wiltNear(s.ax, s.az, s.bx, s.bz, IVY_REACH); }
    for (const o of moved) { tilesNear(o.x, o.z, o.x, o.z, 2.2, (t) => todo.plants.add(t)); this.wiltNear(o.x, o.z, o.x, o.z, IVY_REACH + 0.35); }
  }

  private *work(): Generator<void> {
    const { low, high, tiles, ground } = this.todo;
    // The upper courses copy the outlines of the lower ones, so those come first.
    for (const set of [low, high]) for (const s of set) { set.delete(s); if (this.shape(s)) tiles.add(s.tile); yield; }
    for (const t of tiles) { this.mergeTile(t); tiles.delete(t); this.news.tiles.add(t); yield; }
    if (ground.size) {
      const near = (t: number) => this.gather((Math.floor(t / NT) + 0.5) * TILE - GRID_HALF, ((t % NT) + 0.5) * TILE - GRID_HALF, TILE * Math.SQRT1_2 + 0.5);
      if (yield* this.rooms.update(ground, near, this.doc.walls)) this.todo.roofs = true;
      ground.clear();
      for (const [t, box] of this.rooms.flipped) {
        this.todo.plants.add(t);
        if (box) this.wiltNear(box.x0, box.z0, box.x1, box.z1, IVY_REACH, true);
      }
      this.rooms.flipped.clear();
    }
    if (this.todo.roofs) {
      this.roofList = yield* this.roofer.update(this.rooms.list);
      this.todo.roofs = false; this.news.roofs = true;
    }
    const had = this.statures;
    this.statures = new Map();
    for (const t of this.thingList) {
      const was = had.get(t), now = this.sizeUp(t);
      if (was?.size === now.size && was.indoors === now.indoors) this.statures.set(t, was); else { this.statures.set(t, now); this.news.things = true; }
    }
    const { plants, ivy, lanes } = this.todo;
    for (const t of lanes) {
      const p = pave(this.doc.seed, this.laneMap.at(t), t);
      if (p) this.lanes.set(t, p); else this.lanes.delete(t);
      lanes.delete(t); this.news.lanes.add(t); yield;
    }
    const g: Ground = { doc: this.doc, openings: this.openList, enclosed: (x, z) => this.rooms.enclosed(x, z), near: (x, z, r) => this.gather(x, z, r),
      taken: (t) => {
        const s = this.laneMap.at(t), cx = (Math.floor(t / NT) + 0.5) * TILE - GRID_HALF, cz = ((t % NT) + 0.5) * TILE - GRID_HALF, near = this.thingList.filter((q) => Math.max(Math.abs(q.x - cx), Math.abs(q.z - cz)) < TILE / 2 + THINGS[q.kind].foot + 0.3);
        return s.length || near.length ? (x, z, r) => onLane(s, x, z, r) || near.some((q) => len(q.x - x, q.z - z) < THINGS[q.kind].foot + r) : null;
      } };
    for (const t of plants) {
      const a = growGround(g, this.meadow.grass, this.up.grass, t), b = growGround(g, this.meadow.flowers, this.up.flowers, t);
      if (a || b) this.news.plants.add(t);
      plants.delete(t); yield;
    }
    for (const t of ivy) {
      const leaves: number[] = [];
      // Sorted, so that the order walls were built in does not matter.
      for (const r of [...(this.tileRoots.get(t) ?? [])].sort((a, b) => a.wall.id - b.wall.id || a.key - b.key)) leaves.push(...(r.leaves ??= climb(g, r)));
      const old = this.ivy.get(t);
      if (leaves.length) this.ivy.set(t, new Float32Array(leaves)); else this.ivy.delete(t);
      if (leaves.length || old) this.news.ivy.add(t);
      ivy.delete(t); yield;
    }
  }

  /** Ivy rooted within r of this segment (or box) has to grow anew. */
  private wiltNear(ax: number, az: number, bx: number, bz: number, r: number, box = false) {
    tilesNear(ax, az, bx, bz, r, (t) => {
      for (const q of this.tileRoots.get(t) ?? []) if (q.leaves && (box ? Math.max(ax - q.x, q.x - bx, az - q.z, q.z - bz) < r : distSeg2(q.x, q.z, ax, az, bx, bz) < r * r)) { q.leaves = null; this.todo.ivy.add(t); }
    });
  }

  private mergeTile(t: number) {
    const set = this.tileSeeds.get(t);
    const pieces: Piece[] = [];
    if (set) for (const s of set) if (s.piece) pieces.push(s.piece);
    if (pieces.length) this.meshes.set(t, mergePieces(pieces)); else this.meshes.delete(t);
  }

  private replaceWall(old: WallRT | null, wall: Wall | null, segsChanged: Seg[], seedsIn: Seed[], seedsOut: Seed[], cuts: Opening[] = []) {
    const fresh = wall ? this.layOut(wall, cuts) : null;
    const a = old?.segs ?? [], b = fresh?.segs ?? [];
    for (let i = 0; i < Math.max(a.length, b.length); i++) {
      const p = a[i], q = b[i];
      if (p && q && p.ax === q.ax && p.az === q.az && p.bx === q.bx && p.bz === q.bz && p.capA === q.capA && p.capB === q.capB) { b[i] = p; continue; }
      if (p) { this.segBuckets(p, (g) => g.splice(g.indexOf(p), 1)); segsChanged.push(p); }
      if (q) { this.segBuckets(q, (g) => g.push(q)); segsChanged.push(q); }
    }
    for (let c = 0; c < NC; c++) {
      const u = old?.seeds[c] ?? [], v = fresh?.seeds[c] ?? [];
      for (let i = 0; i < Math.max(u.length, v.length); i++) {
        const p = u[i], q = v[i];
        if (p && q && p.x === q.x && p.z === q.z && p.i === q.i) { v[i] = p; continue; }
        if (p) { const g = this.seedGrid[c][bucket(p.x) * NB + bucket(p.z)]; g.splice(g.indexOf(p), 1); seedsOut.push(p); }
        if (q) { own(this.seedGrid[c], bucket(q.x) * NB + bucket(q.z)).push(q); seedsIn.push(q); }
      }
    }
    if (old?.wall !== wall) {
      for (const r of old?.roots ?? []) { this.tileRoots.get(r.tile)?.delete(r); this.todo.ivy.add(r.tile); }
      for (const r of fresh?.roots ?? []) { let q = this.tileRoots.get(r.tile); if (!q) this.tileRoots.set(r.tile, (q = new Set())); q.add(r); this.todo.ivy.add(r.tile); }
    } else if (old && fresh) fresh.roots = old.roots;
    if (fresh) this.walls.set(fresh.wall.id, fresh); else if (old) this.walls.delete(old.wall.id);
  }

  private segBuckets(s: Seg, f: (g: Seg[]) => void) {
    const x1 = bucket(Math.max(s.ax, s.bx)), z1 = bucket(Math.max(s.az, s.bz));
    for (let i = bucket(Math.min(s.ax, s.bx)); i <= x1; i++) for (let j = bucket(Math.min(s.az, s.bz)); j <= z1; j++) f(own(this.segGrid, i * NB + j));
  }

  /** Split a path into short segments and place its seeds. */
  private layOut(wall: Wall, cuts: Opening[]): WallRT {
    const segs: Seg[] = [], { pts, closed, id } = wall, n = pts.length, m = closed ? n : n - 1;
    let s = 0;
    for (let i = 0; i < m; i++) {
      const [ax, az] = pts[i], [bx, bz] = pts[(i + 1) % n], l = len(bx - ax, bz - az);
      if (l === 0) continue;
      const parts = Math.ceil(l / BUCKET - 1e-9);
      const at = (k: number) => (k === parts ? 1 : (k * BUCKET) / l);
      for (let k = 0; k < parts; k++) {
        const u = at(k), v = at(k + 1);
        segs.push({
          uid: ++uid, w: id, i: segs.length, ax: ax + (bx - ax) * u, az: az + (bz - az) * u, bx: k + 1 === parts ? bx : ax + (bx - ax) * v, bz: k + 1 === parts ? bz : az + (bz - az) * v,
          s: s + l * u, capA: !closed && i === 0 && k === 0, capB: !closed && i === m - 1 && k === parts - 1, mark: 0,
        });
      }
      s += l;
    }
    const seeds: Seed[][] = [];
    for (let c = 0; c < NC; c++) {
      const row: Seed[] = [];
      let g = 0;
      const put = (at: number, i: number, straight: boolean) => {
        while (g < segs.length - 1 && segs[g + 1].s <= at) g++;
        while (g > 0 && segs[g].s > at) g--;
        const q = segs[g], dx = q.bx - q.ax, dz = q.bz - q.az, l = len(dx, dz), t = (at - q.s) / l;
        const side = straight ? 0 : (hash(id, c % LAYOUTS, i, 2) - 0.5) * 0.09;
        const x = q.ax + dx * t - (dz / l) * side, z = q.az + dz * t + (dx / l) * side;
        row.push({ w: id, c, i, x, z, on: false, cell: [], whole: [], parts: [], lit: 0, stones: [], piece: null, tile: tileOf(x, z), mark: 0 });
      };
      const jitter = (i: number) => (hash(id, c % LAYOUTS, i, 1) - 0.5) * 0.34;
      const phase = PHASE[c % LAYOUTS];
      const spots: number[] = [];
      if (closed) {
        const k = Math.max(3, Math.round(s / STONE_LENGTH)), step = s / k;
        for (let i = 0; i < k; i++) spots.push((((i + phase + jitter(i)) * step) % s + s) % s);
      } else {
        for (let i = 0; ; i++) {
          const at = (i + phase + (i ? jitter(i) : 0)) * STONE_LENGTH;
          if (at > s && i) break;
          spots.push(Math.max(0, Math.min(s, at)));
        }
        if (s - spots[spots.length - 1] > 0.55 * STONE_LENGTH) spots.push(s - 0.05);
      }
      const straight = this.alignJoints(spots, cuts, s, closed);
      spots.forEach((at, i) => put(at, i, straight.has(i)));
      seeds.push(row);
    }
    return { wall, segs, seeds, length: s, cuts: cutsKey(cuts), roots: roots(this.doc.seed, wall) };
  }

  /**
   * A joint just outside the edge of an opening would leave a sliver of stone there. Slide such
   * joints onto the edge. Returns the seeds that must stay on the centreline to keep them square.
   */
  private alignJoints(spots: number[], cuts: Opening[], total: number, closed: boolean): Set<number> {
    const fixed = new Set<number>(), n = spots.length;
    const wrap = (d: number) => (closed ? d - Math.round(d / total) * total : d);
    for (const o of cuts) for (const dir of [-1, 1]) {
      const edge = o.s + (dir * o.width) / 2;
      for (let i = 0; i < (closed ? n : n - 1); i++) {
        const j = (i + 1) % n;
        if (fixed.has(i) || fixed.has(j)) continue;
        const a = wrap(spots[i] - edge), b = wrap(spots[j] - edge), off = (a + b) / 2;
        if (a > 0 || b < 0 || b - a > 2 * STONE_LENGTH || off * dir < -0.05 || off * dir > 0.2) continue;
        for (const k of [i, j]) { spots[k] = closed ? (((spots[k] - off) % total) + total) % total : Math.max(0, Math.min(total, spots[k] - off)); fixed.add(k); }
        break;
      }
    }
    return fixed;
  }

  private nearSeeds(c: number, x: number, z: number, r: number, f: (s: Seed) => void) {
    const g = this.seedGrid[c], i1 = bucket(x + r), j0 = bucket(z - r), j1 = bucket(z + r);
    for (let i = bucket(x - r); i <= i1; i++) for (let j = j0; j <= j1; j++) for (const s of g[i * NB + j]) f(s);
  }

  /**
   * Where walls meet, seeds crowd. Older walls win: a seed counts only if no counted seed that
   * comes before it is too close. Returns every seed that appeared or disappeared.
   */
  private settleSeeds(seedsIn: Seed[], seedsOut: Seed[]): Seed[] {
    const changed: Seed[] = [], heap: Seed[] = [], stamp = ++this.stamp;
    const push = (s: Seed) => {
      if (s.mark === stamp) return;
      s.mark = stamp;
      let i = heap.push(s) - 1;
      while (i) { const p = (i - 1) >> 1; if (before(heap[p], s) <= 0) break; heap[i] = heap[p]; i = p; }
      heap[i] = s;
    };
    const pop = () => {
      const top = heap[0], s = heap.pop()!;
      if (heap.length) {
        let i = 0;
        for (;;) {
          let k = i * 2 + 1;
          if (k >= heap.length) break;
          if (k + 1 < heap.length && before(heap[k + 1], heap[k]) < 0) k++;
          if (before(s, heap[k]) <= 0) break;
          heap[i] = heap[k]; i = k;
        }
        heap[i] = s;
      }
      return top;
    };
    const D = MIN_SEED * MIN_SEED;
    const wake = (s: Seed) => this.nearSeeds(s.c, s.x, s.z, MIN_SEED, (o) => { if (before(s, o) < 0 && (o.x - s.x) ** 2 + (o.z - s.z) ** 2 < D) push(o); });
    for (const s of seedsOut) if (s.on) { changed.push(s); wake(s); }
    for (const s of seedsIn) push(s);
    while (heap.length) {
      const s = pop();
      let on = true;
      this.nearSeeds(s.c, s.x, s.z, MIN_SEED, (o) => { if (on && o.on && before(o, s) < 0 && (o.x - s.x) ** 2 + (o.z - s.z) ** 2 < D) on = false; });
      if (on === s.on) continue;
      s.on = on; changed.push(s); wake(s);
      if (on) { let t = this.tileSeeds.get(s.tile); if (!t) this.tileSeeds.set(s.tile, (t = new Set())); t.add(s); }
      else { this.tileSeeds.get(s.tile)?.delete(s); s.stones = []; s.piece = null; s.cell = []; s.whole = []; s.parts = []; }
    }
    return changed;
  }

  private dirtySeeds(segs: Seg[], toggled: Seed[]): Seed[] {
    const out: Seed[] = [], stamp = ++this.stamp;
    const add = (s: Seed) => { if (s.mark !== stamp) { s.mark = stamp; out.push(s); } };
    for (const t of toggled) {
      if (t.on && this.walls.has(t.w)) add(t);
      this.nearSeeds(t.c, t.x, t.z, 2 * REACH, (s) => {
        if (s.on && s.mark !== stamp && borders(s, t)) add(s);
      });
    }
    for (const g of segs) {
      const x = (g.ax + g.bx) / 2, z = (g.az + g.bz) / 2;
      const r = REACH * Math.SQRT2 + HALF + 0.01 + Math.max(Math.abs(g.bx - g.ax), Math.abs(g.bz - g.az)) / 2;
      for (let c = 0; c < NC; c++) this.nearSeeds(c, x, z, r, (s) => {
        if (s.on && s.mark !== stamp && touches(s.cell, g)) add(s);
      });
    }
    return out;
  }

  private gather(x: number, z: number, r: number): Seg[] {
    const out: Seg[] = [], stamp = ++this.stamp, i1 = bucket(x + r), j0 = bucket(z - r), j1 = bucket(z + r);
    for (let i = bucket(x - r); i <= i1; i++) for (let j = j0; j <= j1; j++) for (const s of this.segGrid[i * NB + j]) {
      if (s.mark === stamp) continue;
      s.mark = stamp;
      if (distSeg2(x, z, s.ax, s.az, s.bx, s.bz) < r * r) out.push(s);
    }
    return shortSort(out, (a, b) => a.w - b.w || a.i - b.i);
  }

  // ---- one stone -----------------------------------------------------------
  /** Rebuild one seed's stones. Returns false if they came out exactly as they were. */
  private shape(s: Seed): boolean {
    const twin = s.c >= LAYOUTS ? this.walls.get(s.w)!.seeds[s.c % LAYOUTS][s.i] : null;
    const { cell, whole } = twin ?? this.carve(s);
    s.cell = cell; s.whole = whole;
    let parts = whole, lit = s.c === NC - 1 ? 1 : 0;
    for (const o of this.openAt.get(s.tile) ?? []) {
      if (!reaches(cell, o)) continue;
      if (o.c0 === s.c + 1) lit |= 1;
      if (o.c1 === s.c) lit |= 2;
      if (s.c >= o.c0 && s.c < o.c1) parts = cutOpening(parts, o);
    }
    if (s.piece && lit === s.lit && sameParts(parts, s.parts)) return false;
    s.parts = parts; s.lit = lit;
    this.dress(s);
    return true;
  }

  /** The plan outline of a stone. */
  private carve(s: Seed): { cell: number[]; whole: Part[] } {
    // 1. The convex cell: everything nearer to this seed than to its neighbours.
    const box = [s.x - REACH, s.z - REACH, s.x + REACH, s.z - REACH, s.x + REACH, s.z + REACH, s.x - REACH, s.z + REACH];
    let cell = box.slice(), tags = [-1, -1, -1, -1], tmp: number[] = [], tmpTags: number[] = [];
    const near: { d: number; o: Seed }[] = [], far: { d: number; o: Seed }[] = [];
    this.nearSeeds(s.c, s.x, s.z, 2 * REACH, (o) => {
      if (!o.on || o === s) return;
      const dx = o.x - s.x, dz = o.z - s.z;
      if (dx >= 2 * REACH || dx <= -2 * REACH || dz >= 2 * REACH || dz <= -2 * REACH) return;
      const d = len(dx, dz);
      (d < CLOSE ? near : far).push({ d, o });
    });
    // Nearest first. The far ones rarely matter, so they are only sorted when they do.
    const byDistance = (a: { d: number; o: Seed }, b: { d: number; o: Seed }) => a.d - b.d || before(a.o, b.o);
    shortSort(near, byDistance);
    let more = true;
    const cut = (i: number) => {
      const { d, o } = near[i], nx = (o.x - s.x) / d, nz = (o.z - s.z) / d, k = (d - GAP) / 2;
      clipHalfPlane(cell, tags, s.x + nx * k, s.z + nz * k, nx, nz, tmp, tmpTags, i);
      [cell, tmp] = [tmp, cell]; [tags, tmpTags] = [tmpTags, tags];
    };
    let r = REACH * Math.SQRT2;
    for (let i = 0; ; i++) {
      if (more && i === near.length && (CLOSE - GAP) / 2 < r) { more = false; near.push(...shortSort(far.filter((q) => (q.d - GAP) / 2 < r), byDistance)); }
      if (i >= near.length || (near[i].d - GAP) / 2 >= r) break;
      const { d, o } = near[i], k = ((d - GAP) / 2) * d, dx = o.x - s.x, dz = o.z - s.z;
      let hit = false;
      for (let q = 0; q < cell.length && !hit; q += 2) hit = (cell[q] - s.x) * dx + (cell[q + 1] - s.z) * dz > k;
      if (!hit) continue;
      cut(i);
      r = 0;
      for (let q = 0; q < cell.length; q += 2) r = Math.max(r, (cell[q] - s.x) ** 2 + (cell[q + 1] - s.z) ** 2);
      r = Math.sqrt(r);
    }
    // Do it again with only the neighbours that ended up on the border. Others can leave a trace
    // in the last bits of the numbers, and then the result would depend on what is far away.
    const real = new Set<number>();
    for (let i = 0; i < tags.length; i++) {
      const j = (i + 1) % tags.length;
      if (tags[i] >= 0 && Math.abs(cell[2 * i] - cell[2 * j]) + Math.abs(cell[2 * i + 1] - cell[2 * j + 1]) > 1e-7) real.add(tags[i]);
    }
    cell = box; tags = [-1, -1, -1, -1];
    for (const i of [...real].sort((a, b) => a - b)) cut(i);
    const done = cell;
    // 2. Cut it to the wall's footprint.
    const parts: Part[] = [];
    const cut2 = (rings: Ring[]) => {
      for (let i = 0; i < cell.length && rings.length; i += 2) {
        const j = (i + 2) % cell.length;
        rings = cutRegion(rings, cell[i], cell[i + 1], cell[j + 1] - cell[i + 1], cell[i] - cell[j]);
      }
      return rings;
    };
    const whole: Ring[] = [], bits: Ring[] = [];
    for (const p of this.strips(this.gather(s.x, s.z, r + HALF).filter((g) => touches(done, g)))) {
      const ring: Ring = { p, t: new Array(p.length / 2).fill(0) }, got = cut2([ring]).flatMap((q) => clean(q) ?? []);
      if (got.length) { whole.push(ring); bits.push(...got); }
    }
    if (whole.length === 1) for (const q of bits) parts.push({ outer: q.p, holes: [], tags: [q.t] });
    else if (whole.length) {
      // Several strips meet in this stone: join them first, then cut.
      let sum: Ring[] | null = [whole[0]];
      for (let i = 1; i < whole.length && sum; i++) sum = uniteRegions(sum, [whole[i]]);
      if (sum) {
        const rings = cut2(sum).flatMap((q) => clean(q) ?? []);
        for (const q of rings) if (ringArea(q.p) > 0) parts.push({ outer: q.p, holes: [], tags: [q.t] });
        for (const q of rings) if (ringArea(q.p) < 0) {
          const home = parts.find((o) => inRing(o.outer, q.p[0], q.p[1]));
          if (home) { home.holes.push(q.p); home.tags.push(q.t); }
        }
      } else for (const p of regions(ctUnion, bits.map((q) => toPath(q.p)), [])) {
        const rings = [p.outer, ...p.holes].map((q) => { const f = fromPath(q); return clean({ p: f, t: jointTags(f, cell) }); });
        if (rings[0]) parts.push({ outer: rings[0].p, holes: rings.slice(1).flatMap((q) => (q ? [q.p] : [])), tags: rings.flatMap((q) => (q ? [q.t] : [])) });
      }
    }
    return { cell, whole: parts };
  }

  /** Give the outline its height, colour and mesh. */
  private dress(s: Seed) {
    s.stones = [];
    beginPiece();
    const y0 = COURSE_Y[s.c] + (s.c ? GAP / 2 : 0), y1 = COURSE_Y[s.c + 1] - (s.c < NC - 1 ? GAP / 2 : 0);
    const split = hash(s.w, s.c, s.i, 3) < 0.16 ? y0 + (y1 - y0) * (0.42 + 0.16 * hash(s.w, s.c, s.i, 4)) : 0;
    s.parts.forEach((p, k) => {
      const key = `${s.w}.${s.c}.${s.i}.${k}`;
      const put = (id: string, a: number, b: number, n: number) => {
        const st: Stone = { key: id, course: s.c, y0: a, y1: b, outer: p.outer, holes: p.holes };
        s.stones.push(st);
        emitStone(st, p.tags, stoneColor(s.w, s.c, s.i, k * 2 + n), b === y1 && (s.lit & 1) > 0, a === y0 && (s.lit & 2) > 0);
      };
      if (split) { put(key + 'a', y0, split - GAP / 2, 0); put(key + 'b', split + GAP / 2, y1, 1); } else put(key, y0, y1, 0);
    });
    s.piece = endPiece();
  }

  /** Outlines of the wall strips along these segments, split wherever a wall turns sharply. */
  private strips(segs: Seg[]): number[][] {
    const out: number[][] = [];
    let run: Seg[] = [], bend = 0;
    for (const s of segs) {
      const p = run[run.length - 1];
      if (p) {
        const px = p.bx - p.ax, pz = p.bz - p.az, qx = s.bx - s.ax, qz = s.bz - s.az;
        const turn = Math.abs(Math.atan2(px * qz - pz * qx, px * qx + pz * qz));
        bend += turn;
        // A bend tighter than the wall is thick would fold the inner edge over itself.
        const short = Math.sqrt(Math.min(px * px + pz * pz, qx * qx + qz * qz));
        if (p.w !== s.w || p.i + 1 !== s.i || turn > 0.5 || bend > 1.4 || turn * 0.36 > short) { out.push(stripOutline(run)); run = []; bend = 0; }
      }
      run.push(s);
    }
    if (run.length) out.push(stripOutline(run));
    return out;
  }
}

/** Tiles within r of a box or segment. */
function tilesNear(ax: number, az: number, bx: number, bz: number, r: number, add: (t: number) => void) {
  const at = (v: number) => Math.max(0, Math.min(NT - 1, Math.floor((v + GRID_HALF) / TILE)));
  for (let i = at(Math.min(ax, bx) - r); i <= at(Math.max(ax, bx) + r); i++) for (let j = at(Math.min(az, bz) - r); j <= at(Math.max(az, bz) + r); j++) add(i * NT + j);
}

const cutsKey = (cuts: Opening[]) => cuts.map((o) => `${o.s},${o.width}`).join();
const openingKey = (o: Opening) => `${o.id},${o.kind},${o.x},${o.z},${o.tx},${o.tz},${o.depth}`;

/** Take the opening out of these outlines. Cut faces are tagged 2: they are visible stone. */
/** Can a stone from this cell touch the opening? */
function reaches(cell: number[], o: Opening): boolean {
  const r = o.width / 2 + o.depth;
  let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
  for (let i = 0; i < cell.length; i += 2) { x0 = Math.min(x0, cell[i]); x1 = Math.max(x1, cell[i]); z0 = Math.min(z0, cell[i + 1]); z1 = Math.max(z1, cell[i + 1]); }
  return o.x + r > x0 && o.x - r < x1 && o.z + r > z0 && o.z - r < z1;
}

/** Neighbours within this distance usually shape a stone; hardly any further ones do. */
const CLOSE = 1.4;

function cutOpening(parts: Part[], o: Opening): Part[] {
  const e = o.width / 2, D = o.depth, out: Part[] = [];
  for (const p of parts) {
    const rings: Ring[] = [p.outer, ...p.holes].map((q, i) => ({ p: q, t: p.tags[i] }));
    const beyond = (r: Ring[], side: number) => cutRegion(r, o.x + o.tx * e * side, o.z + o.tz * e * side, -o.tx * side, -o.tz * side, 2);
    // Only stones that reach into the hole itself; others may lie in line with it, further away.
    let hit = cutRegion(cutRegion(rings, o.x + o.tx * e, o.z + o.tz * e, o.tx, o.tz), o.x - o.tx * e, o.z - o.tz * e, -o.tx, -o.tz);
    hit = cutRegion(cutRegion(hit, o.x - o.tz * D, o.z + o.tx * D, -o.tz, o.tx), o.x + o.tz * D, o.z - o.tx * D, o.tz, -o.tx);
    if (!hit.length) { out.push(p); continue; }
    // What stays: beyond either side edge, and whatever of this stone lies in another wall's body behind the hole.
    const strip = cutRegion(cutRegion(rings, o.x + o.tx * e, o.z + o.tz * e, o.tx, o.tz, 2), o.x - o.tx * e, o.z - o.tz * e, -o.tx, -o.tz, 2), across = (side: number) => cutRegion(strip, o.x - o.tz * D * side, o.z + o.tx * D * side, o.tz * side, -o.tx * side, 2);
    for (const rest of [beyond(rings, -1), beyond(rings, 1), across(-1), across(1)].map((r) => r.flatMap((q) => clean(q) ?? []))) {
      for (const q of rest) if (ringArea(q.p) > 0) out.push({ outer: q.p, holes: rest.filter((h) => ringArea(h.p) < 0 && inRing(q.p, h.p[0], h.p[1])).map((h) => h.p), tags: [q.t, ...rest.filter((h) => ringArea(h.p) < 0 && inRing(q.p, h.p[0], h.p[1])).map((h) => h.t)] });
    }
  }
  return out;
}

function sameParts(a: Part[], b: Part[]): boolean {
  if (a === b) return true;
  if (a.length !== b.length) return false;
  return a.every((p, i) => same(p.outer, b[i].outer) && p.holes.length === b[i].holes.length && p.holes.every((h, k) => same(h, b[i].holes[k])) && p.tags.every((t, k) => same(t, b[i].tags[k])));
}
function same(a: number[], b: number[]): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false;
  return true;
}

/** Would (or did) seed t's border cut into the cell of s? A cell not built yet always counts. */
function borders(s: Seed, t: Seed): boolean {
  const c = s.cell, dx = t.x - s.x, dz = t.z - s.z, d = len(dx, dz), k = ((d - GAP) / 2 - 1e-7) * d;
  for (let i = 0; i < c.length; i += 2) if ((c[i] - s.x) * dx + (c[i + 1] - s.z) * dz >= k) return true;
  return !c.length;
}

/** False when some edge of the cell has the whole strip of this segment on its far side. */
function touches(cell: number[], g: Seg): boolean {
  const n = cell.length;
  for (let i = 0; i < n; i += 2) {
    const j = (i + 2) % n, dx = cell[j] - cell[i], dz = cell[j + 1] - cell[i + 1], far = HALF * len(dx, dz) + 1e-7;
    if ((g.ax - cell[i]) * dz - (g.az - cell[i + 1]) * dx > far && (g.bx - cell[i]) * dz - (g.bz - cell[i + 1]) * dx > far) return false;
  }
  return true;
}

const CAP = Array.from({ length: 7 }, (_, k) => { const a = Math.PI / 2 - ((k + 1) * Math.PI) / 8; return [Math.cos(a), Math.sin(a)]; });

/** Cap radii differ by a hair so that two walls ending on the same spot never have identical edges. */
const capRadius = (s: Seg, end: number) => HALF - 5e-5 - 1e-4 * hash(s.w, s.i, end, 9);

/** Round-ended outline of a gently bending run of segments, counter-clockwise. */
function stripOutline(run: Seg[]): number[] {
  const left: number[] = [], ring: number[] = [], n = run.length;
  let ex = 0, ez = 0;
  for (let q = 0; q < n; q++) {
    const s = run[q], l = len(s.bx - s.ax, s.bz - s.az), dx = (s.bx - s.ax) / l, dz = (s.bz - s.az) / l;
    const px = -dz * HALF, pz = dx * HALF;
    if (q === 0) {
      const R = capRadius(s, 0);
      for (const [u, v] of CAP) { const c = u * R, e = v * R; ring.push(s.ax - dx * c - dz * e, s.az - dz * c + dx * e); }
      left.push(s.ax + px, s.az + pz); ring.push(s.ax - px, s.az - pz);
    } else {
      const cos = ex * dx + ez * dz;
      if (cos < 0.99999999) {
        // Mitre on the inside of the bend, a tiny arc on the outside.
        const mx = ex + dx, mz = ez + dz, ml = len(mx, mz), ux = -mz / ml, uz = mx / ml, inner = (2 * HALF) / ml;
        const k = ex * dz - ez * dx > 0 ? 1 : -1, ins = k > 0 ? left : ring, outs = k > 0 ? ring : left;
        ins.push(s.ax + ux * inner * k, s.az + uz * inner * k);
        outs.push(s.ax + ez * HALF * k, s.az - ex * HALF * k, s.ax - ux * HALF * k, s.az - uz * HALF * k, s.ax - px * k, s.az - pz * k);
      }
    }
    if (q === n - 1) {
      ring.push(s.bx - px, s.bz - pz);
      const R = capRadius(s, 1);
      for (let i = CAP.length - 1; i >= 0; i--) { const c = CAP[i][0] * R, e = CAP[i][1] * R; ring.push(s.bx + dx * c - dz * e, s.bz + dz * c + dx * e); }
      left.push(s.bx + px, s.bz + pz);
    }
    ex = dx; ez = dz;
  }
  for (let i = left.length - 2; i >= 0; i -= 2) ring.push(left[i], left[i + 1]);
  return ring;
}

/** Drop repeated points; null if there is no real area left. */
function clean({ p: f, t: tags }: Ring): Ring | null {
  const p: number[] = [], t: number[] = [], n = f.length;
  for (let i = 0; i < n; i += 2) {
    const j = (i + 2) % n;
    if (Math.abs(f[i] - f[j]) + Math.abs(f[i + 1] - f[j + 1]) < 1e-4) continue;
    p.push(f[i], f[i + 1]); t.push(tags[i / 2]);
  }
  return t.length < 3 || Math.abs(ringArea(p)) < 2e-6 ? null : { p, t };
}

/** Which edges of a cut piece lie on the cell border, i.e. face another stone. */
function jointTags(f: number[], cell: number[]): number[] {
  const out: number[] = [], n = f.length, m = cell.length;
  for (let i = 0; i < n; i += 2) {
    const j = (i + 2) % n, x = (f[i] + f[j]) / 2, z = (f[i + 1] + f[j + 1]) / 2;
    let hit = 0;
    for (let a = 0; a < m && !hit; a += 2) { const b = (a + 2) % m; if (distSeg2(x, z, cell[a], cell[a + 1], cell[b], cell[b + 1]) < (3 / SCALE) ** 2) hit = 1; }
    out.push(hit);
  }
  return out;
}
