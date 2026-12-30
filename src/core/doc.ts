/** The document is the whole truth: a scene is a pure function of it. Docs are never mutated. */
export type Pt = [number, number];
export interface Wall { readonly id: number; readonly pts: readonly Pt[]; readonly closed: boolean }
export interface Doc {
  readonly seed: number;
  readonly nextId: number;
  readonly walls: readonly Wall[];
}

export const emptyDoc = (seed: number): Doc => ({ seed, nextId: 1, walls: [] });

export function addWall(doc: Doc, pts: Pt[], closed: boolean): Doc {
  return { ...doc, nextId: doc.nextId + 1, walls: [...doc.walls, { id: doc.nextId, pts, closed }] };
}
export function removeWall(doc: Doc, id: number): Doc {
  return { ...doc, walls: doc.walls.filter((w) => w.id !== id) };
}
