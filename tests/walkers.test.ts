// Animals and people: they stroll around the place where they were put.
import { describe, expect, it } from 'vitest';
import { HALF, WORLD_RADIUS } from '../src/core/constants.ts';
import { addLane, addWall, emptyDoc, type Doc, type Pt, type Thing } from '../src/core/doc.ts';
import { addThing, ANIMALS, GREENS, moveThing, removeThing, THINGS, WALKERS } from '../src/core/things.ts';
import { PACE, pose } from '../src/core/walkers.ts';
import { World } from '../src/core/world.ts';
import { distToWalls, mulberry } from './helpers.ts';
import { village } from './village.ts';

const HOUSE: Pt[] = [[-3, -3], [3, -3], [3, 3], [-3, 3]];
const build = (d: Doc) => { const w = new World(); w.setDoc(d); return w; };
const walkers = (w: World) => w.things().filter((t) => WALKERS.includes(t.kind));
const crowd = (seed: number): Doc => {
  const r = mulberry(seed);
  let d = addWall(emptyDoc(seed), HOUSE, true);
  for (let i = 0; i < 3; i++) { const x = r() * 14 - 7, z = r() * 14 - 7, a = r() * 6.28; d = addWall(d, [[x, z], [x + 4 * Math.cos(a), z + 4 * Math.sin(a)]], false); }
  d = addLane(d, 'path', [[-8, 5], [8, 6]], false);
  for (let i = 0; i < 8; i++) d = addThing(d, i % 2 ? 'lamp' : GREENS[i % 3], r() * 16 - 8, r() * 16 - 8);
  for (let i = 0; i < 14; i++) d = addThing(d, WALKERS[i % WALKERS.length], r() * 16 - 8, r() * 16 - 8);
  return d;
};

describe('animals and people', () => {
  it('there are several animals, and people', () => { expect(ANIMALS.length).toBeGreaterThanOrEqual(4); expect(WALKERS).toContain('person'); });
  it('on open ground each of them walks about, and comes back home', () => {
    for (const kind of WALKERS) {
      const d = addThing(emptyDoc(7), kind, 1, 2), w = build(d), t = w.things()[0], r = w.route(t);
      let far = 0, home = 0;
      for (let s = 0; s < 240; s += 0.5) { const p = pose(t, r, s), q = Math.hypot(p.x - 1, p.z - 2); far = Math.max(far, q); if (q < 0.01) home++; }
      expect(far, kind).toBeGreaterThan(1); expect(far).toBeLessThan(4); expect(home, kind).toBeGreaterThan(3);
      expect(pose(t, r, 0)).toMatchObject({ x: 1, z: 2 });
    }
  });
  it('nobody ever walks into a wall, a tree, a lamp, off the board or into another one', () => {
    for (let k = 1; k <= 12; k++) {
      const d = crowd(k), w = build(d), all = walkers(w), still = w.things().filter((t) => !all.includes(t));
      expect(all.length).toBeGreaterThan(8);
      for (let s = 0; s < 90; s += 0.35) {
        const at = all.map((t) => pose(t, w.route(t), s));
        at.forEach((p, i) => {
          const r = THINGS[all[i].kind].r, say = `scene ${k}, ${all[i].kind} at ${s}`;
          expect(distToWalls(d, p.x, p.z), say).toBeGreaterThan(HALF + 0.6 * r);
          expect(Math.hypot(p.x, p.z)).toBeLessThan(WORLD_RADIUS);
          for (const t of still) expect(Math.hypot(t.x - p.x, t.z - p.z), say).toBeGreaterThan(THINGS[t.kind].foot + 0.8 * r);
          for (let j = 0; j < i; j++) expect(Math.hypot(at[j].x - p.x, at[j].z - p.z), say).toBeGreaterThan(0.95 * (r + THINGS[all[j].kind].r));
        });
      }
    }
  });
  it('they move smoothly: no jumps, no sudden turns while walking', () => {
    for (const kind of WALKERS) {
      const w = build(addThing(emptyDoc(3), kind, 0, 0)), t = w.things()[0], r = w.route(t);
      let last = pose(t, r, 0);
      for (let s = 0.02; s < 120; s += 0.02) {
        const p = pose(t, r, s);
        expect(Math.hypot(p.x - last.x, p.z - last.z)).toBeLessThan(PACE[kind] * 0.02 * 1.7);
        expect(Math.abs(Math.atan2(Math.sin(p.turn - last.turn), Math.cos(p.turn - last.turn)))).toBeLessThan(0.25);
        last = p;
      }
    }
  });
  it('the same scene gives the same walks, whichever way it was made', () => {
    const r = mulberry(5), live = new World(), all = (w: World) => JSON.stringify(walkers(w).map((t) => [t, [3, 20, 77].map((s) => pose(t, w.route(t), s))]));
    let d = crowd(2);
    for (let k = 0; k < 40; k++) {
      const t: Thing | undefined = d.things[Math.floor(r() * d.things.length)], x = r() * 14 - 7, z = r() * 14 - 7;
      d = k % 4 === 0 ? addThing(d, WALKERS[k % WALKERS.length], x, z) : k % 4 === 1 && t ? moveThing(d, t.id, x, z) : k % 4 === 2 && t ? removeThing(d, t.id) : addWall(d, [[x, z], [x + 2, z + 1]], false);
      live.setDoc(d); all(live);
      if (k % 3 === 0) expect(all(live) === all(build(d)), `step ${k}`).toBe(true);
    }
  });
  it('someone in a tight spot just stands there', () => {
    const d = addThing(addWall(emptyDoc(7), [[-0.9, -0.9], [0.9, -0.9], [0.9, 0.9], [-0.9, 0.9]], true), 'person', 0, 0), w = build(d), t = w.things()[0];
    for (let s = 0; s < 60; s += 1) { const p = pose(t, w.route(t), s); expect(distToWalls(d, p.x, p.z)).toBeGreaterThan(HALF + 0.2); }
  });
  it('the walks of 60 of them in a village of 200 walls are worked out in under 16 ms', () => {
    const r = mulberry(3);
    let d = village();
    for (let k = 0; k < 60; k++) d = addThing(d, WALKERS[k % WALKERS.length], r() * 50 - 25, r() * 30 - 15);
    const w = build(d);
    let best = Infinity;
    for (let i = 0; i < 8; i++) { w.setDoc({ ...d, things: [...d.things] }); const t = performance.now(); for (const q of walkers(w)) w.route(q); best = Math.min(best, performance.now() - t); }
    expect(best).toBeLessThan(16);
  });
});
