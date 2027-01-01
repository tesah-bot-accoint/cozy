// Where animals and people stroll. Each has a home, the spot where it was put, and a few places around
// it that it can reach in a straight line. Where it is at any moment follows from that and the time.
import { HALF, WORLD_RADIUS } from './constants.ts';
import type { Pt, Thing, ThingKind } from './doc.ts';
import { distSeg2, len } from './geom.ts';
import { hash } from './rng.ts';
import { shapeOf, spread, THINGS, WALKERS } from './things.ts';

/** Metres per second. */
export const PACE: Record<string, number> = { cat: 0.75, dog: 0.95, hen: 0.5, sheep: 0.4, rabbit: 0.9, person: 0.7 };
/** Furthest that one goes from home. */
export const ROAM = 3.4;
const PLACES = 4, TRIES = 20;

export interface Route { readonly home: Pt; /** Places it visits in turn, coming home after each. */ readonly spots: readonly Pt[]; /** Seconds it stays at home before, and at, each place. */ readonly rests: readonly number[]; /** Where it looks if it has nowhere to go. */ readonly face: number }
interface Line { ax: number; az: number; bx: number; bz: number }

/** Squared distance between two straight lines from a to b and from c to d. */
function apart2(ax: number, az: number, bx: number, bz: number, s: Line): number {
  const side = (px: number, pz: number, qx: number, qz: number, rx: number, rz: number) => (qx - px) * (rz - pz) - (qz - pz) * (rx - px);
  if (side(ax, az, bx, bz, s.ax, s.az) * side(ax, az, bx, bz, s.bx, s.bz) < 0 && side(s.ax, s.az, s.bx, s.bz, ax, az) * side(s.ax, s.az, s.bx, s.bz, bx, bz) < 0) return 0;
  return Math.min(distSeg2(ax, az, s.ax, s.az, s.bx, s.bz), distSeg2(bx, bz, s.ax, s.az, s.bx, s.bz), distSeg2(s.ax, s.az, ax, az, bx, bz), distSeg2(s.bx, s.bz, ax, az, bx, bz));
}

type Sizes = (t: Thing) => number;
/** Can it go straight from (ax, az) to (bx, bz) without touching a wall or anything that stands there? Room to a wall is a share of its own length. */
function free(t: Thing, ax: number, az: number, bx: number, bz: number, near: readonly Thing[], size: Sizes, walls: readonly Line[], room: number): boolean {
  const { r } = THINGS[t.kind];
  for (const o of near) {
    if (o === t || WALKERS.includes(o.kind)) continue;
    // One that lives right beside a bush may leave, but comes no closer.
    const d = Math.min(spread(o.kind, shapeOf(o)) * size(o) + 0.9 * r, len(o.x - t.x, o.z - t.z) - 1e-3);
    if (distSeg2(o.x, o.z, ax, az, bx, bz) < d * d) return false;
  }
  return walls.every((s) => apart2(ax, az, bx, bz, s) >= (HALF + room * r) ** 2);
}
/** Everyone keeps to their own side of the line half way between two homes, so nobody ever meets. */
function ownSide(t: Thing, x: number, z: number, all: readonly Thing[]): boolean {
  for (const o of all) if (o !== t && WALKERS.includes(o.kind)) {
    const dx = o.x - t.x, dz = o.z - t.z, d = len(dx, dz);
    if (d < 4 * ROAM && ((x - t.x) * dx + (z - t.z) * dz) / d > (d - THINGS[t.kind].r - THINGS[o.kind].r) / 2 + 1e-6) return false;
  }
  return true;
}
/** Can it walk straight home from here? */
export const homeward = (t: Thing, x: number, z: number, all: readonly Thing[], size: Sizes, walls: readonly Line[]): boolean => ownSide(t, x, z, all) && free(t, x, z, t.x, t.z, all, size, walls, 0.4);

export function plan(seed: number, t: Thing, all: readonly Thing[], size: Sizes, walls: readonly Line[]): Route {
  const { r } = THINGS[t.kind], { x, z } = t, h = (n: number) => hash(seed, t.id, n, 801), spots: Pt[] = [], rests: number[] = [];
  const near = all.filter((q) => q !== t && len(q.x - x, q.z - z) < 2 * ROAM + 2);
  const ok = (p: number, q: number): boolean => {
    if (len(p, q) > WORLD_RADIUS - 0.6) return false;
    if (!ownSide(t, p, q, near)) return false;
    return free(t, p, q, x, z, near, size, walls, 1);
  };
  for (let i = 0; i < TRIES && spots.length < PLACES; i++) {
    const a = h(i * 4) * 2 * Math.PI, d = (0.35 + 0.65 * h(i * 4 + 1)) * ROAM * (i < TRIES / 2 ? 1 : 0.5), p = x + d * Math.cos(a), q = z + d * Math.sin(a);
    if (ok(p, q)) { spots.push([p, q]); rests.push(2.2 + 5 * h(i * 4 + 2), 1.8 + 4 * h(i * 4 + 3)); }
  }
  // With no room to walk it stands along the nearest wall, if there is one: its nose would be in it otherwise.
  let face = hash(t.id, 802) * 2 * Math.PI, most = -1;
  const close = spots.length ? [] : walls.filter((s) => distSeg2(x, z, s.ax, s.az, s.bx, s.bz) < (HALF + r) ** 2);
  // In a corner it looks out of it: whichever way along one of the walls leaves its nose the most room.
  for (const { ax, az, bx, bz } of close) for (const way of [1, -1]) {
    const l = (len(bx - ax, bz - az) || 1) * way, ux = (bx - ax) / l, uz = (bz - az) / l, space = Math.min(...close.map((s) => apart2(x, z, x + ux * r, z + uz * r, s)));
    if (space > most + 1e-6) { most = space; face = Math.atan2(ux, uz); }
  }
  return { home: [x, z], spots, rests, face };
}

export interface Pose { x: number; z: number; /** It looks towards (sin turn, cos turn). */ turn: number; /** 0 when it stands, 1 at full pace. */ going: number; /** Metres walked on this leg. */ way: number }
const ease = (t: number) => t * t * (3 - 2 * t);
/** Seconds it takes to turn round before it sets off. */
const TURNING = 1;

export function pose(t: Thing, { home, spots, rests, face: fixed }: Route, time: number): Pose {
  const pace = PACE[t.kind as ThingKind] ?? 0.5;
  if (!spots.length) return { x: home[0], z: home[1], turn: fixed, going: 0, way: 0 };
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

/** Someone on the move: the walk, when it began, and how they get back to it if it changed while they were out. */
export interface Stroll { readonly route: Route; readonly since: number; readonly back: { readonly from: Pose; readonly at: number; readonly angle: number; readonly dist: number; /** No way home: it vanishes here and turns up there. */ readonly puff: boolean } | null }
const PUFF = 0.3, ABOUT = 0.5;
const swing = (a: number, b: number, k: number) => a + Math.atan2(Math.sin(b - a), Math.cos(b - a)) * ease(Math.max(0, Math.min(1, k)));

export function strolling(t: Thing, { route, since, back }: Stroll, now: number): Pose & { size: number } {
  const on = () => pose(t, route, Math.max(0, now - since));
  if (!back) return { ...on(), size: 1 };
  const e = now - back.at, { from, angle, dist } = back;
  if (back.puff) return e < PUFF ? { ...from, going: 0, size: 1 - e / PUFF } : { ...on(), size: Math.min(1, (e - PUFF) / PUFF) };
  if (now >= since) { const p = on(); return { ...p, turn: swing(dist ? angle : from.turn, p.turn, (now - since) / ABOUT), size: 1 }; }
  if (e < ABOUT) return { ...from, going: 0, way: 0, turn: swing(from.turn, angle, e / ABOUT), size: 1 };
  const u = (e - ABOUT) / (since - back.at - ABOUT), k = ease(u), [x, z] = route.home;
  return { x: from.x + (x - from.x) * k, z: from.z + (z - from.z) * k, turn: angle, going: 4 * u * (1 - u), way: k * dist, size: 1 };
}
/** The scene changed, and with it the walk. Whoever is out goes home first, if the way is `clear`. */
export function reroute(t: Thing, s: Stroll, route: Route, now: number, clear: boolean): Stroll {
  const { back } = s, same = JSON.stringify(route) === JSON.stringify(s.route);
  if (back?.puff && now - back.at < 2 * PUFF) return { ...s, route };
  if (same && (clear || !back || now >= s.since)) return s;
  const { size: _, ...from } = strolling(t, s, now), dx = route.home[0] - from.x, dz = route.home[1] - from.z, dist = len(dx, dz);
  if (dist < 0.02) return { route, since: now, back: { from, at: now, angle: from.turn, dist: 0, puff: false } };
  if (!clear) return { route, since: now + PUFF, back: { from, at: now, angle: 0, dist, puff: true } };
  return { route, since: now + ABOUT + (dist / PACE[t.kind]), back: { from, at: now, angle: Math.atan2(dx, dz), dist, puff: false } };
}
