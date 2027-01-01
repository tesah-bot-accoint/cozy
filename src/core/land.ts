// The land a village can stand in: one made-up country, as a pure function of where you are.
// It follows the rules of real ones. The south is warm, the north and the heights are cold; the wind
// brings rain from the western sea, which falls before and on the mountains, so it is dry behind them.
import type { Doc, Pt } from './doc.ts';
import { hash } from './rng.ts';

export type RegionKind = 'meadow' | 'forest' | 'pines' | 'snow' | 'mountains' | 'coast' | 'savanna' | 'desert' | 'jungle';
export interface Region {
  name: string; /** As in "Your village is now ..." */ where: string;
  /** The ground around, the felt of the board, and the map. */
  ground: string; felt: string;
  /** How much grass and how many flowers come up, next to the meadows, and their tint. */
  grass: number; flowers: number; blade: string;
}
export const REGIONS: Record<RegionKind, Region> = {
  meadow: { name: 'Meadows', where: 'in the meadows', ground: '#8fae74', felt: '#7fa07c', grass: 1, flowers: 1, blade: '#ffffff' },
  forest: { name: 'Leafy forest', where: 'in the leafy forest', ground: '#6b9160', felt: '#73966c', grass: 0.8, flowers: 0.5, blade: '#dcefd0' },
  pines: { name: 'Pine forest', where: 'in the pine forest', ground: '#5c8069', felt: '#6b8d78', grass: 0.5, flowers: 0.25, blade: '#bcd8d0' },
  snow: { name: 'Snow land', where: 'in the snow land', ground: '#e6ebf3', felt: '#dfe5ee', grass: 0.06, flowers: 0, blade: '#d8e4e0' },
  mountains: { name: 'Mountains', where: 'up in the mountains', ground: '#9a948f', felt: '#8f9a84', grass: 0.35, flowers: 0.6, blade: '#dcdcc4' },
  coast: { name: 'Seaside', where: 'by the sea', ground: '#e6d3a3', felt: '#dcc89a', grass: 0.14, flowers: 0.2, blade: '#eee8b8' },
  savanna: { name: 'Savanna', where: 'in the savanna', ground: '#cdb56a', felt: '#c2ac68', grass: 0.9, flowers: 0.08, blade: '#ffe08a' },
  desert: { name: 'Desert', where: 'in the desert', ground: '#e2b67c', felt: '#dcb07a', grass: 0.04, flowers: 0.02, blade: '#f0dc98' },
  jungle: { name: 'Jungle', where: 'in the jungle', ground: '#4f8a4a', felt: '#5f9258', grass: 1.3, flowers: 1.1, blade: '#b4e69c' },
};
export const isRegion = (k: string): k is RegionKind => k in REGIONS;

/** The map reaches this far from its middle, in metres: x to the east, z to the south. */
export const LAND_X = 1200, LAND_Z = 800;
/** The village stands here until it moves. */
export const HOME: Pt = [-330, 50];

const clamp = (t: number) => Math.max(0, Math.min(1, t)), ease = (t: number) => t * t * (3 - 2 * t), step = (a: number, b: number, v: number) => ease(clamp((v - a) / (b - a)));
function noise(x: number, z: number, salt: number): number {
  const i = Math.floor(x), j = Math.floor(z), u = ease(x - i), v = ease(z - j);
  return (hash(i, j, salt) * (1 - u) + hash(i + 1, j, salt) * u) * (1 - v) + (hash(i, j + 1, salt) * (1 - u) + hash(i + 1, j + 1, salt) * u) * v;
}
/** Rough at every scale, from -1 to 1. */
function rough(x: number, z: number, size: number, salt: number, times = 3): number {
  let sum = 0, all = 0;
  for (let k = 0, a = 1; k < times; k++, a *= 0.5, size *= 0.47) { sum += a * (noise(x / size + 17 * k, z / size - 9 * k, salt + k) * 2 - 1); all += a; }
  return sum / all;
}

/** The mountain chain runs from north to south through the middle. How far is this from its crest, to the east? */
const crest = (x: number, z: number) => x - (-40 + 130 * Math.sin(z / 290 + 0.6));
/** Rivers, from the foot of the mountains down to the sea. */
const RIVERS: Pt[][] = [[[-215, -60], [-330, -20], [-470, -70], [-640, 0], [-780, -30], [-1200, 20]], [[200, 130], [330, 60], [480, 110], [620, 30], [820, 60], [1200, 0]], [[-120, 330], [-180, 450], [-90, 560], [-130, 800]]];
function toRiver(x: number, z: number): number {
  const a = x + 26 * rough(x, z, 90, 70, 2), b = z + 26 * rough(x, z, 90, 80, 2);
  let d = Infinity;
  for (const r of RIVERS) for (let i = 1; i < r.length; i++) {
    const [px, pz] = r[i - 1], dx = r[i][0] - px, dz = r[i][1] - pz, t = clamp(((a - px) * dx + (b - pz) * dz) / (dx * dx + dz * dz));
    d = Math.min(d, Math.hypot(a - px - t * dx, b - pz - t * dz) + (i === 1 ? 26 * (1 - Math.min(1, t * 2)) : 0));
  }
  return d;
}

/** Height above the sea, and how far inland this is (0 at the shore). */
function shape(x: number, z: number): [number, number] {
  const edge = 1 - Math.hypot(x / 1090, z / 720) ** 2.2, inland = edge - 0.03 + 0.95 * rough(x, z, 300, 1, 5) * step(-0.1, 0.35, edge) * step(1.1, 0.45, edge);
  if (inland <= 0) return [Math.max(-14, inland * 60) , inland];
  const d = Math.abs(crest(x, z)), ends = step(660, 330, Math.abs(z - 10)), wide = 105 * (1 + 0.75 * rough(x, z, 200, 60, 3)), range = ends * Math.exp(-((d / wide) ** 2)) * step(0, 0.25, inland);
  const ridge = 1 - Math.abs(rough(x, z, 150, 30, 3)) * 1.9;
  const hills = 7 + 5 * rough(x, z, 170, 10) + 2.2 * rough(x, z, 48, 20, 2);
  const h = inland * 30 * step(0.3, 0, inland) + hills * step(0.02, 0.32, inland) + range * (38 + 52 * Math.max(0, ridge));
  // A river has a valley, and its bed lies just under the level of the sea.
  const w = toRiver(x, z), deep = step(58, 3, w);
  return [h + (-2 - h) * deep, inland];
}
export interface Spot { h: number; kind: RegionKind | 'water' }
export function heightAt(x: number, z: number): number { return shape(x, z)[0]; }
/** Is there sea within a short walk? */
const shore = (x: number, z: number) => { for (let i = 0; i < 8; i++) for (const r of [20, 45, 80]) if (heightAt(x + r * Math.cos(i * 0.7854), z + r * Math.sin(i * 0.7854)) <= 0) return true; return false; };
export function landAt(x: number, z: number): Spot {
  const [h, inland] = shape(x, z);
  if (h <= 0) return { h, kind: 'water' };
  if (inland < 0.075 && h < 6 && shore(x, z)) return { h, kind: 'coast' };
  if (h > 34) return { h, kind: 'mountains' };
  const warm = 0.5 + (z / LAND_Z) * 0.62 + 0.2 * rough(x, z, 260, 40), c = crest(x, z);
  const wet = 0.66 - 0.44 * step(-40, 160, c) + 0.3 * rough(x, z, 230, 50);
  if (warm < 0.19) return { h, kind: 'snow' };
  if (warm < 0.36) return { h, kind: 'pines' };
  if (warm > 0.66) return { h, kind: wet > 0.6 ? 'jungle' : wet > 0.31 ? 'savanna' : 'desert' };
  return { h, kind: wet > 0.66 || (wet > 0.2 && warm < 0.44) ? 'forest' : warm > 0.56 && wet < 0.34 ? 'savanna' : 'meadow' };
}

/** Can a board stand here? */
export const firm = (x: number, z: number) => Math.abs(x) <= LAND_X && Math.abs(z) <= LAND_Z && heightAt(x, z) > 1;
/** The nearest place to this one where a village can stand. */
export function settle(x: number, z: number): Pt {
  const a = Math.round(Math.max(-LAND_X, Math.min(LAND_X, x))), b = Math.round(Math.max(-LAND_Z, Math.min(LAND_Z, z)));
  if (firm(a, b)) return [a, b];
  for (let r = 6; r < 3000; r += 6) {
    const n = Math.max(8, Math.round(r / 4)); let best: Pt | null = null;
    for (let i = 0; i < n && !best; i++) { const p: Pt = [Math.round(a + r * Math.cos((i / n) * 6.2832)), Math.round(b + r * Math.sin((i / n) * 6.2832))]; if (firm(...p)) best = p; }
    if (best) return best;
  }
  return HOME;
}
const best = new Map<RegionKind, Pt>();
/** The spot that is deepest inside a region of this kind. */
export function spotIn(kind: RegionKind): Pt {
  if (kind === 'meadow') return HOME;
  let p = best.get(kind);
  if (p) return p;
  let most = -1e9; p = HOME;
  for (let x = -LAND_X; x <= LAND_X; x += 30) for (let z = -LAND_Z; z <= LAND_Z; z += 30) {
    if (landAt(x, z).kind !== kind || !firm(x, z)) continue;
    // In the mountains, a valley between high peaks.
    let n = kind === 'mountains' ? -heightAt(x, z) : 0;
    for (const r of [30, 60, 100, 150]) for (let i = 0; i < 12; i++) { const q = landAt(x + r * Math.cos(i * 0.5236), z + r * Math.sin(i * 0.5236)); n += kind === 'mountains' ? q.h / 12 : +(q.kind === kind); }
    if (n > most) { most = n; p = [x, z]; }
  }
  best.set(kind, p);
  return p;
}
export const placeOf = (doc: Doc): Pt => doc.place ?? HOME;
const regions = new WeakMap<Doc, RegionKind>();
export function regionOf(doc: Doc): RegionKind {
  if (!doc.place) return 'meadow';
  let k = regions.get(doc);
  if (!k) { const q = landAt(...placeOf(doc)).kind; regions.set(doc, (k = q === 'water' ? 'meadow' : q)); }
  return k;
}
