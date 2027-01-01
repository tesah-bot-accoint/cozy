// Problems found in the thirty-sixth review.
import { describe, expect, it } from 'vitest';
import { HALF } from '../src/core/constants.ts';
import { addWall, emptyDoc } from '../src/core/doc.ts';
import { addThing, THINGS, WALKERS } from '../src/core/things.ts';
import { pose } from '../src/core/walkers.ts';
import { World } from '../src/core/world.ts';
import { distToWalls } from './helpers.ts';

describe('whole app, thirty-sixth review', () => {
  it('one shut into a corner looks along a wall and out of the corner, whichever way the walls were drawn', () => {
    let seen = 0;
    for (const kind of WALKERS) for (let turn = 0; turn < 8; turn++) for (const back of [false, true]) {
      const a = (turn * Math.PI) / 4, r = HALF + THINGS[kind].slim + 0.02, rot = ([x, z]: number[]): [number, number] => [x * Math.cos(a) - z * Math.sin(a), x * Math.sin(a) + z * Math.cos(a)];
      const pts = [[-r, -3], [-r, r], [3, r]].map(rot), d = addWall(addThing(emptyDoc(7), kind, 0, 0), back ? pts.reverse() : pts, false);
      const w = new World(); w.setDoc(d);
      const t = w.things()[0], route = w.route(t);
      if (route.spots.length) continue;
      seen++;
      const p = pose(t, route, 0), nose = THINGS[kind].r * 0.95;
      expect(distToWalls(d, p.x + Math.sin(p.turn) * nose, p.z + Math.cos(p.turn) * nose), `${kind} ${turn} ${back}`).toBeGreaterThan(HALF + 0.1);
    }
    expect(seen).toBeGreaterThan(40);
  });
});
