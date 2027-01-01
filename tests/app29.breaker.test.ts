// Problems found in the thirty-fifth review.
import { describe, expect, it } from 'vitest';
import { addLane, addWall, emptyDoc, type Doc, type Pt } from '../src/core/doc.ts';
import { addThing, KINDS, moveThing } from '../src/core/things.ts';

const HOUSE: Pt[] = [[-3, -4], [3, -4], [3, 0], [-3, 0]], inside = (x: number, z: number) => Math.abs(x) < 3 && z > -4 && z < 0;
const house = addWall(emptyDoc(7), HOUSE, true);
const scenes: [string, Doc][] = [
  ['road', addLane(house, 'brick', [[-4, 1.2], [4, 1.2]], false)],
  ['path', addLane(house, 'path', [[-4, 0.9], [4, 0.9]], false)],
  ['trees', [-2.8, 0, 2.8].reduce((d, x) => addThing(d, 'tree', x, 1.7), house)],
];

describe('whole app, thirty-fifth review', () => {
  it('nothing steps aside through a wall, in or out', () => {
    const bad: string[] = [];
    let put = 0;
    for (const kind of KINDS) for (const [name, d] of scenes) for (let x = -2.5; x <= 2.5; x += 0.5) for (const z of [-0.9, -0.6, -0.3, 0.3, 0.5, 0.8, 1.1]) {
      const was = inside(x, z);
      for (const e of [addThing(d, kind, x, z), moveThing(addThing(d, kind, 0, was ? -2 : 6), d.nextId, x, z)]) {
        const t = e.things.find((q) => q.id === d.nextId);
        if (!t) continue;
        put++; if (inside(t.x, t.z) !== was) bad.push(`${kind} ${name} ${x}, ${z}`);
      }
    }
    expect(put).toBeGreaterThan(2000); expect(bad).toEqual([]);
  });
});
