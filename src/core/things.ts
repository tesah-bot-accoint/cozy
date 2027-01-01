// Single objects on the board: lamps, and later trees, animals and people.
import { HALF, WORLD_RADIUS } from './constants.ts';
import type { Doc, Pt, Thing, ThingKind } from './doc.ts';
import { distSeg2, len } from './geom.ts';
import { LANES } from './lanes.ts';
import { hash } from './rng.ts';

/** r: room it needs. foot: where no grass grows. h: height. wide: how far from its middle a click still hits it. gap: distance in a row.
 * crown: how far it spreads. slim: a wall that leaves it less than this takes its place. */
export const THINGS: Record<ThingKind, { r: number; foot: number; h: number; wide: number; gap: number; crown: number; slim: number }> = {
  lamp: { r: 0.18, foot: 0.2, h: 2, wide: 0.24, gap: 4, crown: 0.18, slim: 0.1 },
  tree: { r: 1.15, foot: 0.25, h: 3.6, wide: 0.6, gap: 2.8, crown: 1.1, slim: 0.45 },
  bush: { r: 0.55, foot: 0.45, h: 0.95, wide: 0.5, gap: 1.25, crown: 0.58, slim: 0.25 },
  flowers: { r: 0.45, foot: 0.45, h: 0.45, wide: 0.45, gap: 1, crown: 0.48, slim: 0.2 },
  cat: { r: 0.38, foot: 0, h: 0.5, wide: 0.3, gap: 1.6, crown: 0.3, slim: 0.2 },
  dog: { r: 0.6, foot: 0, h: 0.65, wide: 0.36, gap: 1.8, crown: 0.36, slim: 0.25 },
  hen: { r: 0.34, foot: 0, h: 0.45, wide: 0.27, gap: 1.4, crown: 0.25, slim: 0.17 },
  sheep: { r: 0.56, foot: 0, h: 0.9, wide: 0.45, gap: 2.2, crown: 0.48, slim: 0.33 },
  rabbit: { r: 0.3, foot: 0, h: 0.45, wide: 0.27, gap: 1.4, crown: 0.25, slim: 0.17 },
  person: { r: 0.34, foot: 0, h: 1.5, wide: 0.34, gap: 1.8, crown: 0.34, slim: 0.24 },
};
export const KINDS = Object.keys(THINGS) as ThingKind[];
/** Things that grow. Indoors they stand in a pot, this much smaller. */
export const GREENS: readonly ThingKind[] = ['tree', 'bush', 'flowers'];
export const POTTED = 0.5;
export const ANIMALS: readonly ThingKind[] = ['cat', 'dog', 'hen', 'sheep', 'rabbit'];
/** Those that stroll around the place where they were put. */
export const WALKERS: readonly ThingKind[] = [...ANIMALS, 'person'];
/** How far the figure of an animal or a person reaches from its middle, nose and tail included. */
export const FIGURE: Partial<Record<ThingKind, number>> = Object.fromEntries(WALKERS.map((k) => [k, THINGS[k].r]));
/** Trees, bushes and flower beds come in several shapes. */
const FORMS: Partial<Record<ThingKind, number>> = { tree: 4, bush: 3, flowers: 3 };
export const FIR = 3, SNOW_FIR = 11;
/** How many there are to choose from. People come in six looks, each grown-up and then as a child. */
export const CHOICES: Record<ThingKind, number> = { lamp: 1, tree: 12, bush: 3, flowers: 3, cat: 3, dog: 3, hen: 3, sheep: 3, rabbit: 3, person: 12 };
export const LOOKS = 6;
/** Which of its kind this is. */
export const shapeOf = (t: Thing): number => t.form ?? (t.kind === 'person' ? Math.floor(hash(t.id, 94) * LOOKS) + (hash(t.id, 95) < 0.35 ? LOOKS : 0) : WALKERS.includes(t.kind) ? Math.floor(hash(t.id, 94) * CHOICES[t.kind]) : Math.floor(hash(t.id, 93) * (FORMS[t.kind] ?? 1)));
/** How wide it is at the height of a person, full grown. A fir has branches down to the ground. */
export const spread = (kind: ThingKind, shape: number): number => (kind === 'tree' ? (shape === FIR || shape === SNOW_FIR ? 1 : 0.3) : kind === 'bush' ? 0.64 : kind === 'flowers' ? 0.53 : THINGS[kind].foot);
/** How far a thing may step aside to find room. */
const ASIDE = 1.9;
const EDGE = WORLD_RADIUS - 0.5;

type Line = readonly [ax: number, az: number, bx: number, bz: number];
function* lines(list: readonly { pts: readonly Pt[]; closed: boolean }[], x: number, z: number, d: number): Generator<Line> {
  for (const { pts, closed } of list) for (let i = closed ? 0 : 1; i < pts.length; i++) {
    const [ax, az] = pts[(i || pts.length) - 1], [bx, bz] = pts[i];
    if (Math.min(ax, bx) < x + d && Math.max(ax, bx) > x - d && Math.min(az, bz) < z + d && Math.max(az, bz) > z - d) yield [ax, az, bx, bz];
  }
}
const round = (v: number) => Math.round(v * 1000) / 1000 + 0;

/** Would stepping from a to p mean going through this wall? */
const through = (ax: number, az: number, px: number, pz: number, [cx, cz, dx, dz]: Line) => {
  const side = (ux: number, uz: number, vx: number, vz: number, wx: number, wz: number) => (vx - ux) * (wz - uz) - (vz - uz) * (wx - ux);
  return side(ax, az, px, pz, cx, cz) * side(ax, az, px, pz, dx, dz) <= 0 && side(cx, cz, dx, dz, ax, az) * side(cx, cz, dx, dz, px, pz) < 0;
};
/** The free spot closest to (x, z) on the same side of every wall, or null if there is none nearby. `self` is the thing that moves there, if it is not new. */
export function room(doc: Doc, kind: ThingKind, x: number, z: number, self = 0): Pt | null {
  const { r } = THINGS[kind], far = len(x, z), k = far > EDGE ? EDGE / far : 1;
  x *= k; z *= k;
  const keep: { line: Line; d: number }[] = [], walls = [...lines(doc.walls, x, z, ASIDE + HALF + r)];
  for (const line of walls) keep.push({ line, d: HALF + r + 0.002 });
  for (const kind of ['path', 'brick'] as const) { const d = LANES[kind].bed + r * 0.5 + 0.002; for (const line of lines(doc.lanes.filter((l) => l.kind === kind), x, z, ASIDE + d)) keep.push({ line, d }); }
  for (const t of doc.things) if (t.id !== self && len(t.x - x, t.z - z) < ASIDE + 3) keep.push({ line: [t.x, t.z, t.x, t.z], d: r + THINGS[t.kind].r + 0.002 });
  for (let a = 0; a <= ASIDE; a += 0.1) for (let i = 0, n = a ? Math.ceil(6 + a * 20) : 1; i < n; i++) {
    const p = round(x + a * Math.cos((i / n) * 2 * Math.PI)), q = round(z + a * Math.sin((i / n) * 2 * Math.PI));
    if (len(p, q) <= EDGE + 0.01 && keep.every(({ line: [ax, az, bx, bz], d }) => distSeg2(p, q, ax, az, bx, bz) >= d * d) && !walls.some((w) => through(x, z, p, q, w))) return [p, q];
  }
  return null;
}
/** Put one down as close to the spot as there is room. Returns the same doc if there is none. */
export function addThing(doc: Doc, kind: ThingKind, x: number, z: number, form?: number): Doc {
  const p = room(doc, kind, x, z);
  return p ? { ...doc, nextId: doc.nextId + 1, things: [...doc.things, { id: doc.nextId, kind, x: p[0], z: p[1], ...(form === undefined ? {} : { form }) }] } : doc;
}
/** A row of them along a stroke. Nothing is set beyond the edge of the board, where `ok` says no, or beside one of the same kind: that is the same row, drawn again. */
export function addRow(doc: Doc, kind: ThingKind, stroke: readonly Pt[], ok: (x: number, z: number) => boolean = () => true, form?: number): Doc {
  const { gap } = THINGS[kind], far = (x: number, z: number) => doc.things.every((t) => t.kind !== kind || len(t.x - x, t.z - z) > 0.6 * gap);
  const set = (x: number, z: number) => {
    if (len(x, z) > EDGE || !far(x, z) || !ok(x, z)) return;
    const next = addThing(doc, kind, x, z, form), t = next.things[next.things.length - 1];
    if (next !== doc && far(t.x, t.z) && ok(t.x, t.z)) doc = next;
  };
  let left = 0;
  for (let i = 0; i < stroke.length; i++) {
    const [x, z] = stroke[i];
    if (!i) { set(x, z); left = gap; continue; }
    const [a, b] = stroke[i - 1], l = len(x - a, z - b);
    let s = left;
    for (; s <= l + 1e-6; s += gap) set(a + ((x - a) * s) / l, b + ((z - b) * s) / l);
    left = s - l;
  }
  return doc;
}
export function moveThing(doc: Doc, id: number, x: number, z: number): Doc {
  const t = doc.things.find((q) => q.id === id), p = t && room(doc, t.kind, x, z, id);
  return p && (p[0] !== t.x || p[1] !== t.z) ? { ...doc, things: doc.things.map((q) => (q === t ? { ...q, x: p[0], z: p[1] } : q)) } : doc;
}
export const removeThing = (doc: Doc, id: number): Doc => ({ ...doc, things: doc.things.filter((t) => t.id !== id) });

/** Those that no wall has taken the place of. `near` lists the stretches of wall around a spot, if that is known already. */
export function standing(doc: Doc, near?: (x: number, z: number, r: number) => readonly { ax: number; az: number; bx: number; bz: number }[]): readonly Thing[] {
  return (doc.things ?? []).filter(({ x, z, kind }) => {
    const d = HALF + THINGS[kind].slim;
    if (near) return near(x, z, d).every((s) => distSeg2(x, z, s.ax, s.az, s.bx, s.bz) >= d * d);
    for (const [ax, az, bx, bz] of lines(doc.walls, x, z, d)) if (distSeg2(x, z, ax, az, bx, bz) < d * d) return false;
    return true;
  });
}

/** How big a thing is, 1 being full size, and whether it has a roof over it. Trees and bushes next to a wall stay small enough not to touch it. */
export interface Stature { readonly size: number; readonly indoors: boolean }
/** Walls further from a tree than this do not matter to it. */
export const SPREAD = HALF + 2.4;
/** Trees keep this far from the middle of a wall, so that there is room for the eaves, also at corners. Smaller ones fit under them. */
const CLEAR = HALF + 0.6, UNDER = 0.68;
export function stature({ id, kind, x, z }: Thing, walls: readonly { ax: number; az: number; bx: number; bz: number }[], indoors: boolean): Stature {
  if (!GREENS.includes(kind)) return { size: 1, indoors };
  let d = SPREAD;
  for (const s of walls) d = Math.min(d, Math.sqrt(distSeg2(x, z, s.ax, s.az, s.bx, s.bz)));
  const { crown } = THINGS[kind], beside = (d - HALF + 0.02) / crown;
  return { size: Math.min(0.85 + 0.25 * hash(id, 92), kind === 'tree' ? Math.max(Math.min(beside, UNDER), (d - CLEAR) / crown) : beside), indoors };
}

/** The first thing on a line of sight from o in direction d, and how far along it is. */
export function pickThing(doc: Doc, o: readonly [number, number, number], d: readonly [number, number, number], where: (t: Thing) => { x: number; z: number; /** Height of the ground there. */ y?: number } = (t) => t): { thing: Thing; t: number } | null {
  let best: { thing: Thing; t: number } | null = null;
  const flat = d[0] * d[0] + d[2] * d[2];
  for (const thing of standing(doc)) {
    const { h, wide } = THINGS[thing.kind], at = where(thing), X = at.x - o[0], Z = at.z - o[2], eye = o[1] - (at.y ?? 0);
    // Closest to its middle line, but no higher than its top and not under the ground.
    let t = flat > 1e-9 ? (X * d[0] + Z * d[2]) / flat : 0;
    if (Math.abs(d[1]) > 1e-9) { const a = (h - eye) / d[1], b = -eye / d[1]; t = Math.max(Math.min(a, b), Math.min(Math.max(a, b), t)); } else if (eye < 0 || eye > h) continue;
    if (t > 0 && len(d[0] * t - X, d[2] * t - Z) <= wide && (!best || t < best.t)) best = { thing, t };
  }
  return best;
}
