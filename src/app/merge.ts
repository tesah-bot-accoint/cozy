// Two tabs changed the same scene at the same moment: put both changes together.
import { addOpening, addWall, removeOpening, removeWall, type Doc } from '../core/doc.ts';

/** Do again on `theirs` what turned `base` into `mine`. What is gone there stays gone. */
export function merge(base: Doc, mine: Doc, theirs: Doc): Doc {
  const at = <T extends { id: number }>(list: readonly T[], id: number) => list.find((q) => q.id === id);
  const names = new Map<number, number>(); // walls drawn here get a new number there
  let doc = theirs;
  for (const w of base.walls) if (!at(mine.walls, w.id)) doc = removeWall(doc, w.id);
  for (const w of mine.walls) {
    const was = at(base.walls, w.id);
    if (!was) { names.set(w.id, doc.nextId); doc = addWall(doc, [...w.pts], w.closed); }
    else if (was !== w) doc = { ...doc, walls: doc.walls.map((q) => (q.id === w.id ? w : q)) };
  }
  for (const o of base.openings) if (at(mine.openings, o.id) !== o && at(doc.openings, o.id)) doc = removeOpening(doc, o.id);
  for (const o of mine.openings) if (at(base.openings, o.id) !== o) {
    const wall = names.get(o.wall) ?? o.wall;
    if (at(doc.walls, wall)) doc = addOpening(doc, wall, o.s, o.kind);
  }
  return doc.walls.length === theirs.walls.length && doc.walls.every((w, i) => w === theirs.walls[i]) && doc.openings.length === theirs.openings.length && doc.openings.every((o, i) => o === theirs.openings[i]) ? theirs : doc;
}
