// What can be seen around the board: the same land as on the map, from the place of the village.
import { WORLD_RADIUS } from './constants.ts';
import type { Pt } from './doc.ts';
import { heightAt, LAND_Z, landAt, REGIONS, type RegionKind } from './land.ts';
import { natural } from './ground.ts';
import { hash } from './rng.ts';

/** How far the land can be seen, in metres. */
export const SIGHT = 460;
export const RINGS = 46, SPOKES = 120;
export type GrowthKind = 'leafy' | 'fir' | 'palm' | 'cactus' | 'acacia' | 'rock' | 'bush';
export interface Growth { kind: GrowthKind; x: number; y: number; z: number; size: number; turn: number; tone: number; /** Covered with snow? */ snowy: boolean }
export interface Scenery {
  /** Rings of points around the board, from the inside out; colours are r, g, b from 0 to 1, as on a screen. */
  ground: { x: Float32Array; y: Float32Array; z: Float32Array; color: Float32Array };
  growth: Growth[];
  /** Height of the sea and the rivers, seen from the board, and of the board above the sea. */
  water: number; level: number;
  /** Height of the ground as it is drawn. */
  at(x: number, z: number): number;
}

const clamp = (t: number) => Math.max(0, Math.min(1, t)), step = (a: number, b: number, v: number) => { const t = clamp((v - a) / (b - a)); return t * t * (3 - 2 * t); };
const EDGE = WORLD_RADIUS + 2;
/** Land near the board stays below the line along which someone looks at it from outside, as far away as the camera gets (130 m from the edge). Soon after that it is as high as on the map. */
const cap = (r: number) => { const d = r - EDGE; return d < 86 ? 0.07 * Math.max(0, d - 6) : d < 130 ? 5.6 + (d - 86) * 0.2 : 14.4 + (d - 130) * 2.9; };
const FLAT = -0.3;

const rgb = (s: string) => [1, 3, 5].map((i) => parseInt(s.slice(i, i + 2), 16) / 255);
const GROUND = Object.fromEntries(Object.entries(REGIONS).map(([k, r]) => [k, rgb(r.ground)])) as Record<RegionKind, number[]>;
const WHITE = rgb('#eef2f8'), SAND = rgb('#d9c695'), ROCK = rgb('#857f80');
/** Colour of the ground at a spot. Steep ground is bare, high peaks are white. Used by the map as well. */
export function colorAt(x: number, z: number, steep: number): [number, number, number] {
  const { h, kind } = landAt(x, z), c = [...(kind === 'water' ? SAND : GROUND[kind])];
  const mix = (to: number[], t: number) => { for (let k = 0; k < 3; k++) c[k] += (to[k] - c[k]) * t; };
  if (kind !== 'snow' && kind !== 'water') mix(ROCK, 0.7 * step(0.55, 1.1, steep));
  // Snow lies lower on mountains in the north.
  if (kind === 'mountains') mix(WHITE, step(0, 10, h - (62 + (z / LAND_Z) * 30)));
  return c as [number, number, number];
}

/** What grows wild: how likely in each spot of a grid, in this order. */
const WILD: Record<RegionKind, [GrowthKind, number][]> = {
  meadow: [['leafy', 0.07], ['bush', 0.07], ['rock', 0.01]], forest: [['leafy', 0.72], ['bush', 0.1]], pines: [['fir', 0.72], ['rock', 0.03]], snow: [['fir', 0.16], ['rock', 0.02]],
  mountains: [['rock', 0.16], ['fir', 0.14]], coast: [['palm', 0.06], ['rock', 0.05]], savanna: [['acacia', 0.11], ['bush', 0.06], ['rock', 0.02]], desert: [['cactus', 0.12], ['rock', 0.07]], jungle: [['palm', 0.45], ['leafy', 0.3], ['bush', 0.12]],
};

/** The triangles between the points of the ground, three at a time. Every other ring is turned by half a step. */
export function triangles(): number[] {
  const out: number[] = [];
  for (let i = 0; i + 1 < RINGS; i++) for (let j = 0; j < SPOKES; j++) out.push(...quad(i, j));
  return out;
}
function quad(i: number, j: number): number[] {
  const a = i * SPOKES + j, b = i * SPOKES + ((j + 1) % SPOKES), p = a + SPOKES, q = b + SPOKES;
  return i % 2 ? [a, b, q, a, q, p] : [a, b, p, b, q, p];
}
const ringAt = (i: number) => { const t = i / (RINGS - 1); return WORLD_RADIUS + (SIGHT - WORLD_RADIUS) * (0.35 * t + 0.65 * t * t); };

const known = new Map<string, Scenery>();
export function scenery(place: Pt): Scenery {
  const key = place.join();
  let s = known.get(key);
  if (!s) { if (known.size > 5) known.delete(known.keys().next().value!); known.set(key, (s = make(place))); }
  return s;
}
function make([px, pz]: Pt): Scenery {
  const level = heightAt(px, pz), here = landAt(px, pz).kind, felt = rgb(REGIONS[here === 'water' ? 'meadow' : here].felt);
  const close = natural([px, pz]), height = (x: number, z: number) => {
    // The land to build on is dry. From its edge on, water is where it is on the map.
    const r = Math.hypot(x, z), h = heightAt(px + x, pz + z), s = step(2.5, 0, h) * step(EDGE - 5, EDGE - 2, r), y = dry(x, z);
    return y + Math.min(0, h - level - y) * s;
  }, dry = (x: number, z: number) => {
    const r = Math.hypot(x, z), h = heightAt(px + x, pz + z), slow = step(EDGE + 5, EDGE + 90, r);
    // Hills rise slowly from the board, but water begins where it is on the map.
    const t = slow + (step(EDGE + 2, EDGE + 22, r) - slow) * step(2.5, 0, h);
    const far = Math.min(cap(r) + FLAT, FLAT + (h - level - FLAT) * t), away = step(EDGE + 1, EDGE + 24, r), edge = Math.min(1, EDGE / r);
    // The hills of the board run on into the land around it, but rise no further: they must not hide the village. Just below its edge, so that nothing of this shows through.
    return away < 1 ? far * away + (close(x * edge, z * edge) - 0.35 * step(EDGE + 9, EDGE + 1, r)) * (1 - away) : far;
  };
  const n = RINGS * SPOKES, ground = { x: new Float32Array(n), y: new Float32Array(n), z: new Float32Array(n), color: new Float32Array(n * 3) };
  for (let i = 0, k = 0; i < RINGS; i++) for (let j = 0; j < SPOKES; j++, k++) {
    const r = ringAt(i), a = ((j + (i % 2) / 2) / SPOKES) * 2 * Math.PI, x = Math.cos(a) * r, z = Math.sin(a) * r, y = height(x, z);
    ground.x[k] = x; ground.y[k] = y; ground.z[k] = z;
    const e = 4 + r * 0.012, steep = Math.hypot(height(x + e, z) - y, height(x, z + e) - y) / e;
    // Borders between regions are soft.
    const c = [0, 0, 0]; for (let q = 0; q < 3; q++) { const b = q * 2.1 + hash(i, j, 7) * 6, v = colorAt(px + x + Math.cos(b) * (3 + r * 0.04), pz + z + Math.sin(b) * (3 + r * 0.04), steep); for (let m = 0; m < 3; m++) c[m] += v[m] / 3; }
    const near = step(EDGE + 4, EDGE + 22, r); for (let m = 0; m < 3; m++) c[m] = felt[m] + (c[m] - felt[m]) * near;
    const shade = near < 0.5 ? 1 : 0.95 + 0.1 * hash(i, j, 3); for (let m = 0; m < 3; m++) ground.color[k * 3 + m] = Math.min(1, c[m] * shade);
  }
  /** Height of the ground as it is drawn, between its points. */
  const standOn = (x: number, z: number): number => {
    const r = Math.hypot(x, z), turn = ((Math.atan2(z, x) / (2 * Math.PI)) * SPOKES + SPOKES) % SPOKES, { x: X, y: Y, z: Z } = ground;
    let i = 0; while (i + 2 < RINGS && ringAt(i + 1) < r) i++;
    for (const m of [i, i + 1, i - 1]) if (m >= 0 && m + 1 < RINGS) for (const n of [0, -1, 1]) {
      const q = quad(m, (Math.floor(turn) + n + SPOKES) % SPOKES);
      for (const k of [0, 3]) {
        const a = q[k], b = q[k + 1], c = q[k + 2], d = (Z[b] - Z[c]) * (X[a] - X[c]) + (X[c] - X[b]) * (Z[a] - Z[c]), u = ((Z[b] - Z[c]) * (x - X[c]) + (X[c] - X[b]) * (z - Z[c])) / d, v = ((Z[c] - Z[a]) * (x - X[c]) + (X[a] - X[c]) * (z - Z[c])) / d;
        if (u >= -1e-6 && v >= -1e-6 && u + v <= 1 + 1e-6) return u * Y[a] + v * Y[b] + (1 - u - v) * Y[c];
      }
    }
    return height(x, z);
  };
  // Wild plants stand where they stand, wherever you look from: their spots belong to the land. Far away there are fewer and larger ones.
  const growth: Growth[] = [];
  for (const [cell, from, to, big, salt] of [[9, WORLD_RADIUS + 10, EDGE + 90, 1, 500], [15, EDGE + 90, EDGE + 260, 1.5, 600]]) {
    for (let i = Math.floor((px - to) / cell); i <= (px + to) / cell; i++) for (let j = Math.floor((pz - to) / cell); j <= (pz + to) / cell; j++) {
      const h = (k: number) => hash(i, j, salt + k), wx = (i + 0.1 + 0.8 * h(0)) * cell, wz = (j + 0.1 + 0.8 * h(1)) * cell, x = wx - px, z = wz - pz, r = Math.hypot(x, z);
      if (r < from || r >= to) continue;
      const q = landAt(wx, wz);
      if (q.kind === 'water' || q.h < 0.8) continue;
      let u = h(2);
      for (let [kind, chance] of WILD[q.kind]) {
        if ((u -= chance) >= 0) continue;
        const cold = wz < -LAND_Z * 0.3;
        if (kind === 'palm' && q.kind === 'coast' && wz < 0) kind = 'fir';
        if (kind === 'fir' && q.h > 62) kind = 'rock';
        const y = standOn(x, z);
        if (y > -level + 0.4) growth.push({ kind, x, y: y - 0.1, z, size: big * (0.75 + 0.6 * h(3)) * (kind === 'rock' && q.kind === 'mountains' ? 1.5 : 1), turn: h(4) * 6.2832, tone: h(5), snowy: q.kind === 'snow' || (cold && q.kind === 'mountains') });
        break;
      }
    }
  }
  return { ground, growth, water: -level, level, at: standOn };
}
