// A save holds every step since the empty board, each as what changed from the one before.
import { WORLD_RADIUS } from '../core/constants.ts';
import { emptyDoc, type Doc, type Lane, type OpeningRef, type Pt, type Thing, type Wall } from '../core/doc.ts';
import { firm } from '../core/land.ts';
import { CHOICES, THINGS } from '../core/things.ts';
import { len } from '../core/geom.ts';
import { History } from './history.ts';

const APP = 'hearthdoodle', VERSION = 1;

interface Change<T> { /** Places in the old list to take out. */ drop?: number[]; /** Then: places to fill anew. */ set?: [number, T][]; /** Then: new ones at the end. */ add?: T[] }
interface Step extends Change<Wall> { next: number; openings?: Change<OpeningRef>; lanes?: Change<Lane>; things?: Change<Thing>; /** The village moved here, or back to where it began. */ place?: Pt | null }

function diff<T extends { id: number }>(a: readonly T[], b: readonly T[]): Change<T> {
  const stay = new Set(b.map((q) => q.id)), out: Change<T> = {}, drop: number[] = [], set: [number, T][] = [];
  const kept = a.filter((q, i) => stay.has(q.id) || (drop.push(i), false));
  if (kept.some((q, i) => q.id !== b[i].id)) return { drop: a.map((_, i) => i), add: [...b] };
  kept.forEach((q, i) => { if (q !== b[i]) set.push([i, b[i]]); });
  if (drop.length) out.drop = drop;
  if (set.length) out.set = set;
  if (b.length > kept.length) out.add = b.slice(kept.length);
  return out;
}

const texts = new WeakMap<Doc, { before: Doc; text: string }>();
function stepText(before: Doc, doc: Doc): string {
  let t = texts.get(doc);
  if (t?.before !== before) {
    const step: Step = { next: doc.nextId, ...diff(before.walls, doc.walls) }, o = diff(before.openings, doc.openings);
    const l = diff(before.lanes, doc.lanes);
    if (Object.keys(o).length) step.openings = o;
    if (Object.keys(l).length) step.lanes = l;
    const h = diff(before.things, doc.things);
    if (Object.keys(h).length) step.things = h;
    if (doc.place?.join() !== before.place?.join()) step.place = doc.place ?? null;
    texts.set(doc, (t = { before, text: JSON.stringify(step) }));
  }
  return t!.text;
}

/** Steps that were written before are not worked out again, so saving after every edit is cheap. */
export function pack(h: History): string {
  const steps = h.steps.slice(1).map((d, i) => stepText(h.steps[i], d));
  return `{"app":"${APP}","version":${VERSION},"seed":${h.steps[0].seed},"at":${h.at},"steps":[\n${steps.join(',\n')}\n]}`;
}

class Broken extends Error {}
function need(ok: unknown): asserts ok { if (!ok) throw new Broken(); }
const whole = (v: unknown, lo: number, hi: number): v is number => Number.isInteger(v) && (v as number) >= lo && (v as number) <= hi;
const list = (v: unknown): unknown[] => { if (v === undefined) return []; need(Array.isArray(v)); return v; };

function wall(v: any): Wall {
  need(v && whole(v.id, 1, 1e9) && typeof v.closed === 'boolean' && Array.isArray(v.pts) && v.pts.length >= (v.closed ? 3 : 2) && v.pts.length < 1e5);
  const pts: Pt[] = v.pts.map((p: unknown): Pt => { need(Array.isArray(p) && p.length === 2 && p.every(Number.isFinite) && len(p[0], p[1]) <= WORLD_RADIUS + 0.01); return [p[0], p[1]]; });
  for (let i = v.closed ? 0 : 1; i < pts.length; i++) { const a = pts[i], b = pts[(i || pts.length) - 1]; need(len(a[0] - b[0], a[1] - b[1]) > 1e-4); }
  return { id: v.id, pts, closed: v.closed };
}
function lane(v: any): Lane {
  const { id, pts, closed } = wall(v);
  need(v.kind === 'path' || v.kind === 'brick');
  return { id, kind: v.kind, pts, closed };
}
function thing(v: any): Thing {
  need(v && whole(v.id, 1, 1e9) && Object.hasOwn(THINGS, v.kind) && Number.isFinite(v.x) && Number.isFinite(v.z) && len(v.x, v.z) <= WORLD_RADIUS);
  const t: Thing = { id: v.id, kind: v.kind, x: v.x, z: v.z };
  if (v.form === undefined) return t;
  need(whole(v.form, 0, CHOICES[t.kind] - 1));
  return { ...t, form: v.form };
}
function opening(v: any): OpeningRef {
  need(v && whole(v.id, 1, 1e9) && whole(v.wall, 1, 1e9) && Number.isFinite(v.s) && (v.kind === 'door' || v.kind === 'window'));
  return { id: v.id, wall: v.wall, s: v.s, kind: v.kind };
}
function apply<T>(old: readonly T[], c: any, read: (v: any) => T): readonly T[] {
  const drop = new Set(list(c.drop)), set = list(c.set), add = list(c.add);
  for (const i of drop) need(whole(i, 0, old.length - 1));
  if (!drop.size && !set.length && !add.length) return old;
  const out = old.filter((_, i) => !drop.has(i));
  for (const q of set) { need(Array.isArray(q) && whole(q[0], 0, out.length - 1)); out[q[0]] = read(q[1]); }
  return [...out, ...add.map(read)];
}

/** Read a save. Returns null if anything about it is not right. */
export function unpack(text: string): History | null {
  try {
    const s = JSON.parse(text);
    need(s && s.app === APP && s.version === VERSION && whole(s.seed, -(2 ** 53), 2 ** 53) && Array.isArray(s.steps) && whole(s.at, 0, s.steps.length));
    const h = new History(emptyDoc(s.seed));
    for (const q of s.steps) {
      const d = h.steps[h.steps.length - 1];
      need(q && typeof q === 'object' && whole(q.next, 1, 1e9));
      const walls = apply(d.walls, q, wall), openings = apply(d.openings, q.openings ?? {}, opening), lanes = apply(d.lanes, q.lanes ?? {}, lane), things = apply(d.things, q.things ?? {}, thing);
      const ids = new Set(walls.map((w) => w.id));
      need(ids.size === walls.length && new Set(openings.map((o) => o.id)).size === openings.length);
      need(openings.every((o) => ids.has(o.wall) && o.id < q.next) && walls.every((w) => w.id < q.next));
      need(new Set(lanes.map((l) => l.id)).size === lanes.length && lanes.every((l) => l.id < q.next));
      need(new Set(things.map((t) => t.id)).size === things.length && things.every((t) => t.id < q.next));
      const next: Doc = { ...d, nextId: q.next, walls, openings, lanes, things };
      if (q.place === null) h.steps.push({ ...next, place: undefined });
      else if (q.place === undefined) h.steps.push(next);
      else { const p = q.place; need(Array.isArray(p) && p.length === 2 && p.every(Number.isFinite) && firm(p[0], p[1])); h.steps.push({ ...next, place: [p[0], p[1]] }); }
    }
    h.at = s.at;
    return h;
  } catch (e) {
    if (e instanceof Broken || e instanceof SyntaxError) return null;
    throw e;
  }
}
