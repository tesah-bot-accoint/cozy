// The ground to build on: hills and hollows, made level under every house.
// Walls, roofs, roads and plants are all worked out on flat ground. What is drawn is lifted straight up by the height of
// the ground below it, which opens no gap between stones and makes none overlap.
import { WORLD_RADIUS } from './constants.ts';
import type { Pt } from './doc.ts';
import { distSeg2 } from './geom.ts';
import { heightAt, landAt, type RegionKind } from './land.ts';
import { hash } from './rng.ts';

/** Heights are known every half metre, and lie on flat triangles in between, here as on the graphics card. */
export const STEP = 0.5;
export const REACHES = Math.ceil(WORLD_RADIUS + 4);
export const SIZE = (2 * REACHES) / STEP + 1;
/** The ground is drawn this far from the middle. */
export const BOARD = WORLD_RADIUS + 1.6;
/** Level this far around the outline of a house, and as if it was not there from this far. */
/** Houses whose ground overlaps by this much share one level: else there would be a steep bank between them. */
const TOGETHER = 0.72;
const LEVEL = 0.3 + STEP * 1.5, FREE = 6.8;

const ease = (t: number) => { t = Math.max(0, Math.min(1, t)); return t * t * (3 - 2 * t); };
function noise(x: number, z: number, salt: number): number {
  const i = Math.floor(x), j = Math.floor(z), u = ease(x - i), v = ease(z - j);
  return ((hash(i, j, salt) * (1 - u) + hash(i + 1, j, salt) * u) * (1 - v) + (hash(i, j + 1, salt) * (1 - u) + hash(i + 1, j + 1, salt) * u) * v) * 2 - 1;
}
/** How high the knolls are in each region. */
const KNOLLS: Record<RegionKind, number> = { meadow: 1.7, forest: 1.9, pines: 2, snow: 1.9, mountains: 2.2, coast: 3, savanna: 1.5, desert: 2.1, jungle: 1.9 };
const knoll = (x: number, z: number) => noise(x / 21, z / 21, 901) + 0.3 * noise(x / 10 + 5, z / 10, 902);

/** A gentle green in the middle to start on. The hills rise around it. */
const green = (r: number) => 0.4 + 0.6 * ease(Math.max(0, Math.min(1, (r - 8) / 14)));

/** The ground around a place as nature made it, measured from its middle. */
export function natural([px, pz]: Pt): (x: number, z: number) => number {
  const level = heightAt(px, pz), kind = landAt(px, pz).kind, high = KNOLLS[kind === 'water' ? 'meadow' : kind], mid = knoll(px, pz), A = 5;
  // Mountainsides are made gentler, so that one can build on them. And it stays above the water.
  return (x, z) => { const h = (A * Math.tanh((heightAt(px + x, pz + z) - level) / (A * 3.5)) + high * (knoll(px + x, pz + z) - mid)) * green(Math.hypot(x, z)), low = 0.5 - level; return h > low + 0.5 ? h : low + 0.5 * Math.exp((h - low - 0.5) / 0.5); };
}

interface House { outline: readonly number[] }
interface Plot { box: [number, number, number, number]; /** Spots of the grid near the house and how much they belong to it, from 0 to 1. */ at: Int32Array; share: Float32Array; sum: number; n: number }

const near = (o: readonly number[], x: number, z: number): number => {
  let d = Infinity, inside = false;
  for (let i = 0, n = o.length, j = n - 2; i < n; j = i, i += 2) {
    d = Math.min(d, distSeg2(x, z, o[j], o[j + 1], o[i], o[i + 1]));
    if (o[i + 1] > z !== o[j + 1] > z && x < ((o[j] - o[i]) * (z - o[i + 1])) / (o[j + 1] - o[i + 1]) + o[i]) inside = !inside;
  }
  return inside ? 0 : Math.sqrt(d);
};
const cell = (v: number) => Math.max(0, Math.min(SIZE - 1, Math.round((v + REACHES) / STEP)));

export class Ground {
  /** Heights, row by row: z first, then x. */
  readonly h = new Float32Array(SIZE * SIZE);
  private bare = new Float32Array(SIZE * SIZE);
  private place = '';
  private houses: readonly House[] = [];
  private plots = new Map<House, Plot>();
  /** Goes up whenever anything changes. */
  version = 0;

  /** The ground of this place with these houses on it. Returns whether it changed. */
  show(place: Pt, houses: readonly House[]): boolean {
    const moved = place.join() !== this.place;
    if (!moved && houses.length === this.houses.length && houses.every((h, i) => h === this.houses[i])) return false;
    if (moved) {
      const f = natural(place); this.place = place.join(); this.plots.clear();
      for (let j = 0, k = 0; j < SIZE; j++) for (let i = 0; i < SIZE; i++, k++) this.bare[k] = f(i * STEP - REACHES, j * STEP - REACHES);
    }
    const plots = new Map<House, Plot>();
    for (const h of houses) plots.set(h, this.plots.get(h) ?? this.plot(h));
    this.plots = plots; this.houses = houses;
    // Only where there were houses is anything to be undone.
    if (moved) this.h.set(this.bare); else for (const at of this.levelled) for (const k of at) this.h[k] = this.bare[k];
    const { top, all } = this.scratch; const used: Int32Array[] = [];
    for (const [list, level] of this.levels([...plots.values()])) for (const p of list) {
      for (let q = 0; q < p.at.length; q++) { const k = p.at[q], s = p.share[q], w = s > 0.9999 ? 1e7 : s / (1 - s); top[k] += w * level; all[k] += w; }
      used.push(p.at);
    }
    for (const at of used) for (const k of at) if (all[k]) { this.h[k] = all[k] > 1e6 ? top[k] / all[k] : (this.bare[k] + top[k]) / (1 + all[k]); top[k] = all[k] = 0; }
    this.version++;
    this.levelled = used;
    // No house stands higher than the highest ground.
    if (moved) { this.top = -Infinity; for (const v of this.h) if (v > this.top) this.top = v; }
    return true;
  }
  private scratch = { top: new Float64Array(SIZE * SIZE), all: new Float64Array(SIZE * SIZE), owner: new Int32Array(SIZE * SIZE) };

  private plot({ outline: o }: House): Plot {
    let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
    for (let i = 0; i < o.length; i += 2) { x0 = Math.min(x0, o[i]); x1 = Math.max(x1, o[i]); z0 = Math.min(z0, o[i + 1]); z1 = Math.max(z1, o[i + 1]); }
    const at: number[] = [], share: number[] = []; let sum = 0, n = 0;
    for (let j = cell(z0 - FREE); j <= cell(z1 + FREE); j++) for (let i = cell(x0 - FREE); i <= cell(x1 + FREE); i++) {
      const d = near(o, i * STEP - REACHES, j * STEP - REACHES); if (d >= FREE) continue;
      const k = j * SIZE + i; at.push(k); share.push(d <= LEVEL ? 1 : ease((FREE - d) / (FREE - LEVEL)));
      if (!d) { sum += this.bare[k]; n++; }
    }
    return { box: [x0, x1, z0, z1], at: new Int32Array(at), share: new Float32Array(share), sum, n };
  }
  /** Houses so close that the level ground around them meets stand at one height. */
  private levels(all: Plot[]): [Plot[], number][] {
    const out: [Plot[], number][] = [], left = new Set(all), { owner } = this.scratch, next = new Map<Plot, Set<Plot>>(all.map((p) => [p, new Set()]));
    // Each spot remembers the last house that claimed it: whoever comes next is its neighbour.
    all.forEach((p, i) => { for (let q = 0; q < p.at.length; q++) if (p.share[q] > TOGETHER) { const k = p.at[q], was = owner[k] - 1; if (was >= 0 && was !== i) { next.get(all[was])!.add(p); next.get(p)!.add(all[was]); } owner[k] = i + 1; } });
    for (const p of all) for (const k of p.at) owner[k] = 0;
    for (const p of all) {
      if (!left.delete(p)) continue;
      const list = [p]; for (const a of list) for (const b of next.get(a)!) if (left.delete(b)) list.push(b);
      const n = list.reduce((s, q) => s + q.n, 0);
      out.push([list, n ? list.reduce((s, q) => s + q.sum, 0) / n : this.bare[cell((p.box[2] + p.box[3]) / 2) * SIZE + cell((p.box[0] + p.box[1]) / 2)]]);
    }
    return out;
  }

  at(x: number, z: number): number { return this.between(this.h, x, z); }
  /** How much higher the ground is here than without any houses. */
  raised(x: number, z: number): number { return this.between(this.h, x, z) - this.between(this.bare, x, z); }
  private between(h: Float32Array, x: number, z: number): number {
    const a = Math.max(0, Math.min(SIZE - 1.001, (x + REACHES) / STEP)), b = Math.max(0, Math.min(SIZE - 1.001, (z + REACHES) / STEP)), i = Math.floor(a), j = Math.floor(b), u = a - i, v = b - j, k = j * SIZE + i;
    return u + v <= 1 ? h[k] + (h[k + 1] - h[k]) * u + (h[k + SIZE] - h[k]) * v : h[k + SIZE + 1] + (h[k + SIZE] - h[k + SIZE + 1]) * (1 - u) + (h[k + 1] - h[k + SIZE + 1]) * (1 - v);
  }
  /** The ground as it is now, which stays like this whatever is built: to draw on. */
  still(): Ground { return Object.create(this, { h: { value: this.h.slice() }, top: { value: this.top } }) as Ground; }
  private top = 0;
  private levelled: Int32Array[] = [];
  /** How far along a line of sight is the ground, or what is y above it? `d` has length 1. */
  meet(o: readonly [number, number, number], d: readonly [number, number, number], y = 0): number | null {
    const over = (t: number) => o[1] + d[1] * t - y - this.at(o[0] + d[0] * t, o[2] + d[2] * t);
    // Nothing is higher than this.
    const TOP = this.top + 0.01 + y; let t0 = o[1] > TOP ? (d[1] < 0 ? (TOP - o[1]) / d[1] : -1) : 0;
    if (t0 < 0) return null;
    const flat = Math.hypot(d[0], d[2]), far = Math.hypot(o[0], o[2]);
    // Someone who stands outside sees nothing of this ground before its edge.
    if (far > BOARD) { const m = (o[0] * d[0] + o[2] * d[2]) / (flat || 1), q = m * m - far * far + BOARD * BOARD; const edge = q > 0 && m < 0 ? Math.max(t0, (-m - Math.sqrt(q)) / flat) : null; if (edge !== null && (over(edge) > 0 || over(t0) <= 0)) t0 = edge; else if (over(t0) <= 0) return null; }
    let t = t0, was = over(t);
    if (was <= 0) return t;
    while (t < t0 + 600) {
      const next = t + Math.min(Math.max(0.03, was * 0.3), flat > 1e-6 ? 1.2 / flat : 1e9), now = over(next);
      if (now <= 0) { let a = t, b = next; for (let i = 0; i < 24; i++) { const m = (a + b) / 2; if (over(m) > 0) a = m; else b = m; } return b; }
      if (now > 60 + TOP && d[1] >= 0) return null;
      t = next; was = now;
    }
    return null;
  }
}
