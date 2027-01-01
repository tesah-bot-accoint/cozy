// Where animals and people stroll. Each has a home, the spot where it was put, and a few places around
// it that it can reach in a straight line. Where it is at any moment follows from that and the time.
import { HALF, WORLD_RADIUS } from './constants.ts';
import type { Pt, Thing, ThingKind } from './doc.ts';
import { distSeg2, len } from './geom.ts';
import { hash } from './rng.ts';
import { THINGS, WALKERS } from './things.ts';

/** Metres per second. */
export const PACE: Record<string, number> = { cat: 0.75, dog: 0.95, hen: 0.5, sheep: 0.4, rabbit: 0.9, person: 0.7 };
/** Furthest that one goes from home. */
export const ROAM = 3.4;
const PLACES = 4, TRIES = 20;

export interface Route { readonly home: Pt; /** Places it visits in turn, coming home after each. */ readonly spots: readonly Pt[]; /** Seconds it stays at home before, and at, each place. */ readonly rests: readonly number[] }
interface Line { ax: number; az: number; bx: number; bz: number }

/** Squared distance between two straight lines from a to b and from c to d. */
function apart2(ax: number, az: number, bx: number, bz: number, s: Line): number {
  const side = (px: number, pz: number, qx: number, qz: number, rx: number, rz: number) => (qx - px) * (rz - pz) - (qz - pz) * (rx - px);
  if (side(ax, az, bx, bz, s.ax, s.az) * side(ax, az, bx, bz, s.bx, s.bz) < 0 && side(s.ax, s.az, s.bx, s.bz, ax, az) * side(s.ax, s.az, s.bx, s.bz, bx, bz) < 0) return 0;
  return Math.min(distSeg2(ax, az, s.ax, s.az, s.bx, s.bz), distSeg2(bx, bz, s.ax, s.az, s.bx, s.bz), distSeg2(s.ax, s.az, ax, az, bx, bz), distSeg2(s.bx, s.bz, ax, az, bx, bz));
}

export function plan(seed: number, t: Thing, all: readonly Thing[], walls: readonly Line[]): Route {
  const { r } = THINGS[t.kind], { x, z } = t, h = (n: number) => hash(seed, t.id, n, 801), spots: Pt[] = [], rests: number[] = [];
  const near = all.filter((q) => q !== t && len(q.x - x, q.z - z) < 2 * ROAM + 2);
  const ok = (p: number, q: number): boolean => {
    if (len(p, q) > WORLD_RADIUS - 0.6) return false;
    for (const o of near) {
      if (WALKERS.includes(o.kind)) {
        // Everyone keeps to their own side of the line half way between two homes, so nobody ever meets.
        const dx = o.x - x, dz = o.z - z, d = len(dx, dz);
        if (((p - x) * dx + (q - z) * dz) / d > (d - r - THINGS[o.kind].r) / 2) return false;
      } else if (distSeg2(o.x, o.z, x, z, p, q) < (THINGS[o.kind].foot + 0.85 * r) ** 2) return false;
    }
    return walls.every((s) => apart2(x, z, p, q, s) >= (HALF + 0.85 * r) ** 2);
  };
  for (let i = 0; i < TRIES && spots.length < PLACES; i++) {
    const a = h(i * 4) * 2 * Math.PI, d = (0.35 + 0.65 * h(i * 4 + 1)) * ROAM * (i < TRIES / 2 ? 1 : 0.5), p = x + d * Math.cos(a), q = z + d * Math.sin(a);
    if (ok(p, q)) { spots.push([p, q]); rests.push(2.2 + 5 * h(i * 4 + 2), 1.8 + 4 * h(i * 4 + 3)); }
  }
  return { home: [x, z], spots, rests };
}

export interface Pose { x: number; z: number; /** It looks towards (sin turn, cos turn). */ turn: number; /** 0 when it stands, 1 at full pace. */ going: number; /** Metres walked on this leg. */ way: number }
const ease = (t: number) => t * t * (3 - 2 * t);
/** Seconds it takes to turn round before it sets off. */
const TURNING = 1;

export function pose(t: Thing, { home, spots, rests }: Route, time: number): Pose {
  const pace = PACE[t.kind as ThingKind] ?? 0.5;
  if (!spots.length) return { x: home[0], z: home[1], turn: hash(t.id, 802) * 2 * Math.PI, going: 0, way: 0 };
  const far = spots.map(([x, z]) => len(x - home[0], z - home[1])), out = spots.map(([x, z]) => Math.atan2(x - home[0], z - home[1]));
  let total = 0;
  for (let i = 0; i < spots.length; i++) total += rests[2 * i] + rests[2 * i + 1] + (2 * far[i]) / pace;
  time = ((time % total) + total) % total;
  for (let i = 0; ; i++) {
    // Home: it still looks the way it came, then turns to where it goes next. Then there, and back.
    for (const back of [false, true]) {
      const rest = rests[2 * i + +back], stay = back ? spots[i] : home, to = back ? home : spots[i], face = back ? out[i] : out[(i + spots.length - 1) % spots.length] + Math.PI, next = back ? out[i] + Math.PI : out[i], walk = far[i] / pace;
      if (time < rest) {
        const k = ease(Math.max(0, Math.min(1, (time - rest + TURNING) / TURNING))), swing = Math.atan2(Math.sin(next - face), Math.cos(next - face));
        return { x: stay[0], z: stay[1], turn: face + swing * k, going: 0, way: 0 };
      }
      time -= rest;
      if (time < walk || (back && i === spots.length - 1)) {
        const u = Math.min(1, time / walk), k = ease(u);
        return { x: stay[0] + (to[0] - stay[0]) * k, z: stay[1] + (to[1] - stay[1]) * k, turn: next, going: 4 * u * (1 - u), way: k * far[i] };
      }
      time -= walk;
    }
  }
}
