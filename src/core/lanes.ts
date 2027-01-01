// Paths of stepping stones and roads of brick. Every possible brick and stone has a fixed spot on the
// board; roads only decide which of them are there. So nothing can overlap and crossings just join.
import { GRID_HALF, TILE, WORLD_RADIUS } from './constants.ts';
import { emptyDoc, type Doc, type Lane, type LaneKind, type Pt } from './doc.ts';
import { distSeg2, len, nearestOnPath, pathLength } from './geom.ts';
import { hash } from './rng.ts';
import { NT } from './rooms.ts';
import { strokeToPath } from './stroke.ts';

/** half: how far from the middle line bricks or stones may lie. bed: how far the bare ground around them reaches. */
export const LANES: Record<LaneKind, { half: number; bed: number }> = { path: { half: 0.43, bed: 0.62 }, brick: { half: 0.8, bed: 0.95 } };
/** A brick is twice as long as wide. The joint comes off this. */
const BRICK = 0.24, JOINT = 0.012;
/** No corner of a brick is further from its middle. */
const BRICK_R = BRICK * Math.sqrt(5) / 2;
/** Stepping stones stand about this far apart. */
const PACE = 0.44;
const REACH = 1.3;

/** x, z, turn, tone for a brick; x, z, radius, turn, tone for a stone. */
export const BRICK_FLOATS = 4, STONE_FLOATS = 5;
export interface Paving { bricks: number[]; stones: number[] }
/** One brick (half its length and width, and its turn) or stone. */
export type PavingPiece = { kind: 'brick'; x: number; z: number; long: number; wide: number; turn: number } | { kind: 'path'; x: number; z: number; r: number };
export const pieces = ({ bricks, stones }: Paving): PavingPiece[] => {
  const out: PavingPiece[] = [];
  for (let i = 0; i < bricks.length; i += BRICK_FLOATS) out.push({ kind: 'brick', x: bricks[i], z: bricks[i + 1], long: BRICK - JOINT / 2, wide: (BRICK - JOINT) / 2, turn: bricks[i + 2] });
  for (let i = 0; i < stones.length; i += STONE_FLOATS) out.push({ kind: 'path', x: stones[i], z: stones[i + 1], r: stones[i + 2] });
  return out;
};
export const BRICK_SIZE: readonly [number, number] = [2 * BRICK - JOINT, BRICK - JOINT];

// ---- drawing and changing ---------------------------------------------------
const round = (v: number) => Math.round(v * 1000) / 1000 + 0;
/** A stroke on the ground becomes a tidy line, like a wall, but it joins nothing. */
export function strokeToLane(stroke: readonly Pt[]): { pts: Pt[]; closed: boolean } | null {
  const R = WORLD_RADIUS - 1;
  // Where it leaves the board it stops at the edge, and goes on where it comes back.
  const on: Pt[] = [], inside = ([x, z]: Pt) => len(x, z) <= R;
  stroke.forEach((p, i) => {
    const a = stroke[i - 1];
    if (a && inside(a) !== inside(p)) {
      let lo = 0, hi = 1;
      for (let k = 0; k < 12; k++) { const m = (lo + hi) / 2; if (inside([a[0] + (p[0] - a[0]) * m, a[1] + (p[1] - a[1]) * m]) === inside(a)) lo = m; else hi = m; }
      const m = inside(a) ? lo : hi; on.push([a[0] + (p[0] - a[0]) * m, a[1] + (p[1] - a[1]) * m]);
    }
    if (inside(p)) on.push(p);
  });
  return on.length > 1 ? strokeToPath(on, emptyDoc(0)) : null;
}
/** The road under a spot on the ground; the last one drawn lies on top. */
export function laneAt(doc: Doc, x: number, z: number): { lane: Lane; s: number } | null {
  let best: { lane: Lane; s: number } | null = null, least = 1;
  for (const lane of doc.lanes) {
    const q = nearestOnPath(lane.pts, lane.closed, x, z), d = q.d / LANES[lane.kind].bed;
    if (d <= least) { least = d; best = { lane, s: q.s }; }
  }
  return best;
}
/** Slide a road. Held by an end, only that end comes along and the rest stretches. */
export function dragLane(doc: Doc, id: number, s: number, dx: number, dz: number): Doc {
  const lane = doc.lanes.find((l) => l.id === id);
  if (!lane) return doc;
  const total = pathLength(lane.pts, lane.closed), END = Math.min(0.8, total / 4), first = !lane.closed && s < END, last = !lane.closed && s > total - END;
  const at = (k: number): Pt[] => {
    let way = 0;
    return lane.pts.map(([x, z], i) => {
      if (i) way += len(x - lane.pts[i - 1][0], z - lane.pts[i - 1][1]);
      const w = k * (first ? 1 - way / total : last ? way / total : 1);
      return [round(x + dx * w), round(z + dz * w)];
    });
  };
  const fits = (p: Pt[]) => p.every(([x, z]) => len(x, z) <= WORLD_RADIUS - 0.9);
  let pts = at(1);
  if (!fits(pts)) { let a = 0, b = 1; for (let i = 0; i < 12; i++) { const m = (a + b) / 2; if (fits(at(m))) a = m; else b = m; } pts = at(a); }
  pts = pts.filter((p, i) => !i || len(p[0] - pts[i - 1][0], p[1] - pts[i - 1][1]) > 0.001);
  if (pathLength(pts, lane.closed) < 0.4 || pts.every((p, i) => p[0] === lane.pts[i]?.[0] && p[1] === lane.pts[i][1])) return doc;
  return { ...doc, lanes: doc.lanes.map((l) => (l === lane ? { ...l, pts } : l)) };
}

// ---- which bricks and stones are there --------------------------------------
interface Seg { ax: number; az: number; bx: number; bz: number; kind: LaneKind }

/** Knows which stretches of road pass which tile. */
export class LaneMap {
  private lanes = new Map<number, Lane>();
  private tiles = new Map<number, Map<number, Seg[]>>();

  /** Take in the roads of a doc. Calls back for every tile where something may look different. */
  update(next: readonly Lane[], dirty: (tile: number) => void) {
    const ids = new Set(next.map((l) => l.id));
    for (const l of this.lanes.values()) if (!ids.has(l.id)) this.drop(l, dirty);
    for (const l of next) {
      const old = this.lanes.get(l.id);
      if (old === l) continue;
      if (old) this.drop(old, dirty);
      this.lanes.set(l.id, l);
      for (let i = l.closed ? 0 : 1; i < l.pts.length; i++) {
        const [ax, az] = l.pts[(i || l.pts.length) - 1], [bx, bz] = l.pts[i], g: Seg = { ax, az, bx, bz, kind: l.kind }, t = (v: number) => Math.floor((v + GRID_HALF) / TILE);
        for (let a = t(Math.min(ax, bx) - REACH); a <= t(Math.max(ax, bx) + REACH); a++) for (let b = t(Math.min(az, bz) - REACH); b <= t(Math.max(az, bz) + REACH); b++) {
          const key = a * NT + b;
          let at = this.tiles.get(key); if (!at) this.tiles.set(key, (at = new Map()));
          const q = at.get(l.id); if (q) q.push(g); else { at.set(l.id, [g]); dirty(key); }
        }
      }
    }
  }
  private drop(l: Lane, dirty: (tile: number) => void) {
    this.lanes.delete(l.id);
    for (const [t, at] of this.tiles) if (at.delete(l.id)) { dirty(t); if (!at.size) this.tiles.delete(t); }
  }
  used(): Iterable<number> { return this.tiles.keys(); }
  at(tile: number): Seg[] { const q = this.tiles.get(tile); return q ? [...q.values()].flat() : []; }
}

const within = (segs: readonly Seg[], kind: LaneKind, x: number, z: number, d: number) => { for (const s of segs) if (s.kind === kind && distSeg2(x, z, s.ax, s.az, s.bx, s.bz) <= d * d) return true; return false; };
/** Is this spot on a road, or closer than r to one? */
export const onLane = (segs: readonly Seg[], x: number, z: number, r: number) => within(segs, 'path', x, z, LANES.path.bed + r) || within(segs, 'brick', x, z, LANES.brick.bed + r);

/** The spot of stepping stone (i, j), for the whole board. */
const spot = (seed: number, i: number, j: number): Pt => [(i + (j & 1) * 0.5 + 0.3 * (hash(seed, i, j, 701) - 0.5)) * PACE, (j + 0.3 * (hash(seed, i, j, 702) - 0.5)) * PACE * 0.9];

const D = Math.SQRT1_2;
/** Everything that lies in one tile. */
export function pave(seed: number, segs: readonly Seg[], tile: number): Paving | null {
  if (!segs.length) return null;
  const x0 = Math.floor(tile / NT) * TILE - GRID_HALF, z0 = (tile % NT) * TILE - GRID_HALF, here = (x: number, z: number) => x >= x0 && x < x0 + TILE && z >= z0 && z < z0 + TILE;
  const bricks: number[] = [], stones: number[] = [], roads = segs.some((s) => s.kind === 'brick');
  if (roads) {
    // Herringbone, turned by 45 degrees: u and v run along the diagonals, in widths of a brick.
    const cu = (x0 + z0 + TILE) * D / BRICK, cv = (z0 - x0) * D / BRICK, n = Math.ceil((TILE * D) / BRICK) + 2;
    for (let i = Math.floor(cu) - n; i <= cu + n; i++) for (let j = Math.floor(cv) - n; j <= cv + n; j++) {
      const c = (((i - j) % 4) + 4) % 4;
      if (c === 1 || c === 3) continue;
      const u = (c ? i + 0.5 : i + 1) * BRICK, v = (c ? j : j + 0.5) * BRICK, x = (u - v) * D, z = (u + v) * D;
      if (here(x, z) && within(segs, 'brick', x, z, LANES.brick.half)) bricks.push(x, z, c ? (3 * Math.PI) / 4 : Math.PI / 4, hash(seed, i, j, 711));
    }
  }
  if (segs.some((s) => s.kind === 'path')) {
    const sj = PACE * 0.9;
    for (let j = Math.floor(z0 / sj) - 1; j * sj < z0 + TILE + sj; j++) for (let i = Math.floor(x0 / PACE) - 2; i * PACE < x0 + TILE + PACE; i++) {
      const [x, z] = spot(seed, i, j);
      if (!here(x, z) || !within(segs, 'path', x, z, LANES.path.half)) continue;
      // As big as the stones around it allow.
      let r = PACE;
      for (let b = -1; b <= 1; b++) for (let a = -2; a <= 2; a++) if (a || b) { const [p, q] = spot(seed, i + a, j + b); r = Math.min(r, len(p - x, q - z) / 2); }
      r = (r - 0.012) * (0.86 + 0.14 * hash(seed, i, j, 703));
      // Where a brick road crosses, it goes on top.
      if (roads && within(segs, 'brick', x, z, LANES.brick.half + BRICK_R + r)) continue;
      stones.push(x, z, r, hash(seed, i, j, 704) * 6.283, hash(seed, i, j, 705));
    }
  }
  return bricks.length || stones.length ? { bricks, stones } : null;
}
