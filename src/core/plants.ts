// Everything that grows by itself. Grass and flowers have fixed spots given by the seed; walls,
// rooms and doors only decide which of them are up. Ivy starts at spots along each wall and climbs.
import { GRID_HALF, HALF, TILE, WORLD_RADIUS } from './constants.ts';
import type { Doc, Wall } from './doc.ts';
import { distSeg2, len } from './geom.ts';
import { Cursor, pointAt, wallLength, type Opening } from './openings.ts';
import { REGIONS, type RegionKind } from './land.ts';
import { hash } from './rng.ts';
import { NT, SEAL, type SegLike } from './rooms.ts';

export interface Plant { kind: 'grass' | 'flower' | 'ivy'; x: number; y: number; z: number; /** Nothing of it reaches further than this. */ r: number }

/** The indoor grid is this coarse; closer to a wall it cannot tell in from out. */
const SURE = SEAL + 0.075;
/** Ground kept free on both sides of a door. */
const PATH = 1.3;
export const GRASS_R = 0.13, FLOWER_R = 0.12;

/** Spots for one kind of plant, sorted by tile: those of tile t are start[t] up to start[t + 1]. */
export interface Field { /** One plant for each spot, made when first asked for and shared by every scene with this meadow. */ all?: Plant[]; r: number; start: Int32Array; x: Float32Array; z: Float32Array; size: Float32Array; tone: Float32Array }
export interface Meadow { grass: Field; flowers: Field }

const smooth = (t: number) => t * t * (3 - 2 * t);
/** Soft noise in 0..1, about `scale` metres per blob. */
function patch(seed: number, x: number, z: number, scale: number): number {
  x /= scale; z /= scale;
  const i = Math.floor(x), j = Math.floor(z), u = smooth(x - i), v = smooth(z - j), h = (a: number, b: number) => hash(seed, i + a, j + b);
  return (h(0, 0) * (1 - u) + h(1, 0) * u) * (1 - v) + (h(0, 1) * (1 - u) + h(1, 1) * u) * v;
}

const OLD = (GRID_HALF - 50) / TILE;
function sow(seed: number, salt: number, per: number, r: number, chance: (x: number, z: number) => number): Field {
  const start = new Int32Array(NT * NT + 1), x: number[] = [], z: number[] = [], size: number[] = [], tone: number[] = [], step = TILE / per;
  for (let t = 0; t < NT * NT; t++) {
    const x0 = Math.floor(t / NT) * TILE - GRID_HALF, z0 = (t % NT) * TILE - GRID_HALF;
    // Counted as when the land was smaller, so that old meadows look the same.
    const i = Math.floor(t / NT) - OLD, j = (t % NT) - OLD, spot = i >= 0 && i < 20 && j >= 0 && j < 20 ? i * 20 + j : 400 + t;
    if (len(x0 + TILE / 2, z0 + TILE / 2) < WORLD_RADIUS + TILE) for (let k = 0; k < per * per; k++) {
      const h = (n: number) => hash(seed, spot, k, salt + n), a = x0 + (Math.floor(k / per) + h(0)) * step, b = z0 + ((k % per) + h(1)) * step;
      if (len(a, b) > WORLD_RADIUS + 1 || h(2) > chance(a, b)) continue;
      x.push(a); z.push(b); size.push(h(3)); tone.push(h(4));
    }
    start[t + 1] = x.length;
  }
  return { r, start, x: new Float32Array(x), z: new Float32Array(z), size: new Float32Array(size), tone: new Float32Array(tone) };
}

const meadows = new Map<string, Meadow>();
export function meadow(seed: number, region: RegionKind = 'meadow'): Meadow {
  const key = `${seed} ${region}`, { grass, flowers } = REGIONS[region];
  let m = meadows.get(key);
  if (m) return m;
  m = {
    grass: sow(seed, 100, 16, GRASS_R, (x, z) => grass * (0.16 + 1.1 * patch(seed ^ 0x51, x, z, 4.5) ** 1.5)),
    flowers: sow(seed, 200, 5, FLOWER_R, (x, z) => flowers * 1.5 * Math.max(0, patch(seed ^ 0xa7, x, z, 3.2) - 0.45)),
  };
  if (meadows.size > 3) meadows.delete(meadows.keys().next().value!);
  meadows.set(key, m);
  return m;
}

/** What plants need to know about their surroundings. */
export interface Ground { doc: Doc; openings: readonly Opening[]; enclosed(x: number, z: number): boolean; near(x: number, z: number, r: number): SegLike[]; /** Is there a road or some object less than r from here? */ taken(tile: number): ((x: number, z: number, r: number) => boolean) | null }

const middle = (t: number): [number, number] => [(Math.floor(t / NT) + 0.5) * TILE - GRID_HALF, ((t % NT) + 0.5) * TILE - GRID_HALF];
const clear = (segs: SegLike[], x: number, z: number, d: number) => { for (const s of segs) if (distSeg2(x, z, s.ax, s.az, s.bx, s.bz) < d * d) return false; return true; };

/** Mark which spots of one tile are up. Returns whether any changed. */
export function growGround(g: Ground, f: Field, up: Uint8Array, t: number): boolean {
  if (f.start[t] === f.start[t + 1]) return false;
  const [mx, mz] = middle(t), d = Math.max(SURE, HALF + f.r + 0.005), segs = g.near(mx, mz, TILE * Math.SQRT1_2 + d);
  const doors = g.openings.filter((o) => o.kind === 'door' && Math.abs(o.x - mx) < TILE / 2 + 2.2 && Math.abs(o.z - mz) < TILE / 2 + 2.2);
  const taken = g.taken(t);
  let changed = false;
  // With nothing near, all of the tile is indoors or all of it is not.
  if (!segs.length && !doors.length && !taken) {
    const ok = +!g.enclosed(mx, mz);
    for (let k = f.start[t]; k < f.start[t + 1]; k++) if (up[k] !== ok) { up[k] = ok; changed = true; }
    return changed;
  }
  for (let k = f.start[t]; k < f.start[t + 1]; k++) {
    const x = f.x[k], z = f.z[k];
    let ok = !g.enclosed(x, z) && clear(segs, x, z, d) && !taken?.(x, z, f.r + 0.01);
    for (const o of doors) if (ok && Math.abs((x - o.x) * o.tx + (z - o.z) * o.tz) < o.width / 2 + f.r + 0.06 && Math.abs((z - o.z) * o.tx - (x - o.x) * o.tz) < PATH + f.r) ok = false;
    if (up[k] !== +ok) { up[k] = +ok; changed = true; }
  }
  return changed;
}

/** Per leaf: x, y, z, the wall's outward direction (x, z), size, turn, tone. */
export const LEAF = 8;
/** A strand strays at most this far sideways. */
const STRAY = 0.8;
/** Nothing further from its root than this matters to an ivy: strand, side leaf, and the open air it needs. */
export const IVY_REACH = STRAY + 0.15 + 2 * (SURE + 0.02) + 0.02;
const EVERY = 2.1, STEP = 0.1, OFF = 0.03;

export interface Root { wall: Wall; s: number; side: number; key: number; tile: number; x: number; z: number; /** What grew here, null if it has to be worked out again. */ leaves: number[] | null }
/** Where ivy may take root along a wall. */
export function roots(seed: number, w: Wall): Root[] {
  const out: Root[] = [], total = wallLength(w), n = Math.max(1, Math.round(total / EVERY)), step = total / n;
  if (total < 0.6) return out;
  for (let i = 0; i < n; i++) for (const side of [-1, 1]) {
    const key = i * 2 + (side > 0 ? 1 : 0);
    if (hash(seed, w.id, key, 300) > 0.36) continue;
    const s = (i + 0.15 + 0.7 * hash(seed, w.id, key, 301)) * step, [x, z] = pointAt(w, s);
    out.push({ wall: w, s, side, key, tile: Math.floor((x + GRID_HALF) / TILE) * NT + Math.floor((z + GRID_HALF) / TILE), x, z, leaves: null });
  }
  return out;
}

export function climb(g: Ground, root: Root): number[] {
  const out: number[] = [];
  const { wall: w, side, key } = root, seed = g.doc.seed, total = wallLength(w), { x: rx, z: rz } = root;
  const segs = [...new Set(g.near(rx, rz, IVY_REACH))].filter((q) => distSeg2(rx, rz, q.ax, q.az, q.bx, q.bz) < IVY_REACH ** 2), holes = g.openings.filter((o) => len(o.x - rx, o.z - rz) < IVY_REACH + 0.35);
  /** A leaf at this spot of the wall's face, or false if something is in the way. */
  const leaf = (s: number, y: number, size: number, n: number): boolean => {
    if (!w.closed && (s < 0.06 || s > total - 0.06)) return false;
    if (!at.set(s)) return false;
    const cx = at.x, cz = at.z, nx = -at.tz * side, nz = at.tx * side;
    const x = cx + nx * (HALF + OFF), z = cz + nz * (HALF + OFF);
    // Open air in front, which also means that no other wall covers this spot.
    const ox = cx + nx * (SURE + 0.02), oz = cz + nz * (SURE + 0.02);
    if (!clear(segs, ox, oz, SURE + 0.012) || g.enclosed(ox, oz)) return false;
    for (const o of holes) {
      const u = Math.abs((x - o.x) * o.tx + (z - o.z) * o.tz), v = Math.abs((z - o.z) * o.tx - (x - o.x) * o.tz);
      if (u < o.width / 2 + size + 0.02 && v < 1 && y > o.y0 - size - 0.02 && y < o.y1 + size + 0.02) return false;
    }
    out.push(x, y, z, nx, nz, size, (hash(seed, w.id, key, n) - 0.5) * 2.4, hash(seed, w.id, key, n + 1));
    return true;
  };
  const at = new Cursor(w);
  const strands = 3 + Math.floor(hash(seed, w.id, key, 302) * 4), tall = 0.7 + 1.25 * hash(seed, w.id, key, 303);
  for (let k = 0; k < strands; k++) {
    const h = (n: number) => hash(seed, w.id, key, 400 + k * 400 + n);
    let s = root.s + (h(0) - 0.5) * 0.7, y = 0.05, lean = (h(1) - 0.5) * 1.5;
    const top = Math.min(1.95, tall * (0.55 + 0.6 * h(2)));
    for (let i = 0; i < 30 && y < top; i++) {
      const n = 3 + i * 8, size = 0.1 * (1.15 - (0.55 * y) / top) + 0.03 * h(n);
      if (Math.abs(s - root.s) > STRAY || !leaf(s, y, size, 400 + k * 400 + n + 1)) break;
      // Side leaves make it bushy near the ground.
      if (h(n + 3) < 0.75 - (0.45 * y) / top) leaf(s + (h(n + 4) - 0.5) * 0.3, y + (h(n + 5) - 0.4) * 0.12 + 0.01, size * 0.85, 400 + k * 400 + n + 6);
      lean = lean * 0.86 + (h(n + 2) - 0.5) * 0.6;
      s += Math.sin(lean) * STEP; y += Math.cos(lean) * STEP;
    }
  }
  return out;
}
