/** The document is the whole truth: a scene is a pure function of it. Docs are never mutated. */
import { findRoom, tooClose } from './openings.ts';

export type Pt = [number, number];
export interface Wall { readonly id: number; readonly pts: readonly Pt[]; readonly closed: boolean }
export type OpeningKind = 'door' | 'window';
/** s is the distance along the wall to the middle of the opening. */
export interface OpeningRef { readonly id: number; readonly wall: number; readonly s: number; readonly kind: OpeningKind }
/** Stepping stones, or a road of brick. */
export type LaneKind = 'path' | 'brick';
export interface Lane { readonly id: number; readonly kind: LaneKind; readonly pts: readonly Pt[]; readonly closed: boolean }
/** Something that stands on the board by itself. */
export type ThingKind = 'lamp' | 'tree' | 'bush' | 'flowers' | 'cat' | 'dog' | 'hen' | 'sheep' | 'rabbit' | 'person';
export interface Thing { readonly id: number; readonly kind: ThingKind; readonly x: number; readonly z: number; /** Which of its kind it is. Left out in older scenes, where chance decided. */ readonly form?: number }
export interface Doc {
  readonly seed: number;
  readonly nextId: number;
  readonly walls: readonly Wall[];
  readonly openings: readonly OpeningRef[];
  readonly lanes: readonly Lane[];
  readonly things: readonly Thing[];
  /** Where in the land the village stands. Left out: where every village begins. */
  readonly place?: Pt;
}

export const emptyDoc = (seed: number): Doc => ({ seed, nextId: 1, walls: [], openings: [], lanes: [], things: [] });

export function addWall(doc: Doc, pts: Pt[], closed: boolean): Doc {
  return { ...doc, nextId: doc.nextId + 1, walls: [...doc.walls, { id: doc.nextId, pts, closed }] };
}
export function removeWall(doc: Doc, id: number): Doc {
  return { ...doc, walls: doc.walls.filter((w) => w.id !== id), openings: doc.openings.filter((o) => o.wall !== id) };
}
/** Cut a window or door as close to s as there is room. Returns the same doc if there is none. */
export function addOpening(doc: Doc, wall: number, s: number, kind: OpeningKind): Doc {
  const o = findRoom(doc, wall, s, kind);
  if (!o) return doc;
  // Whatever is still in its place must be bricked up, or there would have been no room. The new one replaces it.
  const w = doc.walls.find((q) => q.id === wall)!, openings = doc.openings.filter((q) => q.wall !== wall || !tooClose(w, q, o));
  return { ...doc, nextId: doc.nextId + 1, openings: [...openings, o] };
}
export function removeOpening(doc: Doc, id: number): Doc {
  return { ...doc, openings: doc.openings.filter((o) => o.id !== id) };
}
export function addLane(doc: Doc, kind: LaneKind, pts: readonly Pt[], closed: boolean): Doc {
  return { ...doc, nextId: doc.nextId + 1, lanes: [...doc.lanes, { id: doc.nextId, kind, pts, closed }] };
}
export function removeLane(doc: Doc, id: number): Doc {
  return { ...doc, lanes: doc.lanes.filter((l) => l.id !== id) };
}
