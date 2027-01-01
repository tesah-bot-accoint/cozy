// Trees, bushes and flower beds: what the rules for all things do not cover.
import { describe, expect, it } from 'vitest';
import { HALF, WALL_HEIGHT } from '../src/core/constants.ts';
import { addWall, emptyDoc, removeWall, type Doc, type Pt } from '../src/core/doc.ts';
import { addThing, POTTED, removeThing, THINGS } from '../src/core/things.ts';
import { World } from '../src/core/world.ts';
import { distToWalls, mulberry } from './helpers.ts';

const HOUSE: Pt[] = [[-3, -3], [3, -3], [3, 3], [-3, 3]];
const build = (d: Doc) => { const w = new World(); w.setDoc(d); return w; };
const GREEN = ['tree', 'bush', 'flowers'] as const;

describe('trees, bushes and flower beds', () => {
  it('in the open they are fully grown, each a little different', () => {
    let d = emptyDoc(7);
    for (let i = 0; i < 12; i++) d = addThing(d, 'tree', (i % 4) * 4 - 6, Math.floor(i / 4) * 4 - 4);
    const w = build(d), sizes = w.things().map((t) => w.stature(t).size);
    expect(Math.min(...sizes)).toBeGreaterThanOrEqual(0.8); expect(Math.max(...sizes)).toBeLessThanOrEqual(1.1); expect(new Set(sizes).size).toBeGreaterThan(8);
  });
  it('under a roof they stand in a pot and stay below the ceiling, also when the house is built around them', () => {
    for (const kind of GREEN) {
      const first = addWall(addThing(emptyDoc(7), kind, 0, 0), HOUSE, true), then = addThing(addWall(emptyDoc(7), HOUSE, true), kind, 0, 0), live = new World();
      live.setDoc(removeWall(first, 2)); expect(live.stature(live.things()[0]).indoors).toBe(false);
      live.setDoc(first);
      for (const w of [build(first), build(then), live]) { const t = w.things()[0], s = w.stature(t); expect(s.indoors).toBe(true); expect(s.size * THINGS[kind].h * POTTED).toBeLessThan(WALL_HEIGHT - 0.2); }
      live.setDoc(removeWall(first, 2)); expect(live.stature(live.things()[0]).indoors).toBe(false);
    }
  });
  it('no crown reaches into a wall, whatever is built next to it', () => {
    const r = mulberry(6);
    let seen = 0;
    for (let k = 0; k < 40; k++) {
      let d = emptyDoc(k + 1);
      for (let i = 0; i < 8; i++) d = addThing(d, GREEN[i % 3], r() * 12 - 6, r() * 12 - 6);
      for (let i = 0; i < 4; i++) { const x = r() * 12 - 6, z = r() * 12 - 6, a = r() * 6.28; d = addWall(d, [[x, z], [x + 4 * Math.cos(a), z + 4 * Math.sin(a)]], false); }
      const w = build(d);
      for (const t of w.things()) { seen++; expect(THINGS[t.kind].crown * w.stature(t).size).toBeLessThanOrEqual(distToWalls(d, t.x, t.z) - HALF + 0.03); }
    }
    expect(seen).toBeGreaterThan(200);
  });
  it('sizes are the same step by step and all at once', () => {
    const r = mulberry(12), w = new World(), all = (q: World) => JSON.stringify(q.things().map((t) => [t, q.stature(t)]));
    let d = emptyDoc(3);
    for (let k = 0; k < 80; k++) {
      const u = r(), x = r() * 12 - 6, z = r() * 12 - 6;
      d = u < 0.45 ? addThing(d, GREEN[k % 3], x, z) : u < 0.6 ? addWall(d, [[x, z], [x + 4, z], [x + 4, z + 4], [x, z + 4]], true) : u < 0.75 ? addWall(d, [[x, z], [x + 3, z + 2]], false) : u < 0.9 ? removeWall(d, d.walls[Math.floor(r() * d.walls.length)]?.id ?? 0) : removeThing(d, d.things[0]?.id ?? 0);
      w.setDoc(d); expect(all(w) === all(build(d)), `step ${k}`).toBe(true);
    }
  });
});
