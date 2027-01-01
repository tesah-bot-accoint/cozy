import { describe, expect, it } from 'vitest';
import { merge } from '../src/app/merge.ts';
import { addOpening, addWall, emptyDoc, removeOpening, removeWall, type Doc, type Pt } from '../src/core/doc.ts';
import { dragWall } from '../src/core/move.ts';

const wall = (d: Doc, z: number) => addWall(d, [[-5, z], [5, z]], false);
/** The same doc as another tab would have it: equal, but nothing shared. */
const copy = (d: Doc): Doc => JSON.parse(JSON.stringify(d));
const zs = (d: Doc) => d.walls.map((w) => (w.pts[0] as Pt)[1]).sort((a, b) => a - b);
const sound = (d: Doc) => {
  expect(new Set(d.walls.map((w) => w.id)).size).toBe(d.walls.length);
  expect(new Set(d.openings.map((o) => o.id)).size).toBe(d.openings.length);
  for (const q of [...d.walls, ...d.openings]) expect(q.id).toBeLessThan(d.nextId);
  for (const o of d.openings) expect(d.walls.some((w) => w.id === o.wall)).toBe(true);
};

describe('two tabs changing the same scene at the same moment', () => {
  const base = addOpening(wall(wall(emptyDoc(7), -4), 4), 1, 5, 'door'), theirs = wall(copy(base), 8);
  it.each<[string, (d: Doc) => Doc, number[], number]>([
    ['nothing', (d) => d, [-4, 4, 8], 1],
    ['a wall', (d) => wall(d, 0), [-4, 0, 4, 8], 1],
    ['a window', (d) => addOpening(d, 2, 5, 'window'), [-4, 4, 8], 2],
    ['a wall with a door in it', (d) => addOpening(wall(d, 0), d.nextId, 5, 'door'), [-4, 0, 4, 8], 2],
    ['a healed door', (d) => removeOpening(d, d.openings[0].id), [-4, 4, 8], 0],
    ['an erased wall', (d) => removeWall(d, 1), [4, 8], 0],
    ['a moved wall', (d) => dragWall(d, 2, 5, 0, 1), [-4, 5, 8], 1],
    ['an undone wall, and another in its place', (d) => ({ ...wall({ ...d, nextId: 2, walls: [d.walls[0]] }, 0), nextId: d.nextId, openings: d.openings }), [-4, 0, 8], 1],
    ['everything cleared', (d) => ({ ...d, walls: [], openings: [] }), [8], 0],
  ])('%s here and a wall there: both are kept', (_, edit, walls, openings) => {
    const both = merge(base, edit(base), theirs);
    expect(zs(both)).toEqual(walls); expect(both.openings).toHaveLength(openings); sound(both);
  });
  it('what is gone there stays gone, whatever was done to it here', () => {
    const gone = removeWall(copy(base), 2);
    for (const mine of [addOpening(base, 2, 5, 'window'), dragWall(base, 2, 5, 0, 1), removeWall(base, 2)]) {
      const both = merge(base, mine, gone);
      expect(zs(both)).toEqual([-4]); expect(both.openings).toHaveLength(1); sound(both);
    }
  });
  it('gives back their doc itself if there is nothing to add', () => { expect(merge(base, base, theirs)).toBe(theirs); });
});
