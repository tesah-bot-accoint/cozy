// Two tabs changed the same scene at the same moment: put both changes together.
import { addLane, addOpening, addWall, removeLane, removeOpening, removeWall, type Doc } from '../core/doc.ts';
import { addThing, removeThing } from '../core/things.ts';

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
  for (const l of base.lanes) if (!at(mine.lanes, l.id)) doc = removeLane(doc, l.id);
  for (const l of mine.lanes) {
    const was = at(base.lanes, l.id);
    if (!was) doc = addLane(doc, l.kind, l.pts, l.closed);
    else if (was !== l) doc = { ...doc, lanes: doc.lanes.map((q) => (q.id === l.id ? l : q)) };
  }
  for (const t of base.things) if (!at(mine.things, t.id)) doc = removeThing(doc, t.id);
  for (const t of mine.things) {
    const was = at(base.things, t.id);
    if (!was) doc = addThing(doc, t.kind, t.x, t.z, t.form);
    else if (was !== t) doc = { ...doc, things: doc.things.map((q) => (q.id === t.id ? t : q)) };
  }
  if (mine.place?.join() !== base.place?.join()) doc = { ...doc, place: mine.place };
  const same = (a: readonly unknown[], b: readonly unknown[]) => a.length === b.length && a.every((q, i) => q === b[i]);
  return same(doc.walls, theirs.walls) && same(doc.openings, theirs.openings) && same(doc.lanes, theirs.lanes) && same(doc.things, theirs.things) && doc.place?.join() === theirs.place?.join() ? theirs : doc;
}
