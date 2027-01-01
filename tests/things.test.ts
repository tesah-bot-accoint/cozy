// Single objects that stand on the board: lamps first, trees, animals and people later use the same rules.
import { describe, expect, it } from 'vitest';
import { merge } from '../src/app/merge.ts';
import { History } from '../src/app/history.ts';
import { pack, unpack } from '../src/app/save.ts';
import { HALF, WORLD_RADIUS } from '../src/core/constants.ts';
import { addLane, addWall, emptyDoc, removeWall, type Doc, type Pt, type ThingKind } from '../src/core/doc.ts';
import { LANES, laneAt } from '../src/core/lanes.ts';
import { addRow, addThing, KINDS, moveThing, pickThing, removeThing, standing, THINGS } from '../src/core/things.ts';
import { World } from '../src/core/world.ts';
import { distToWalls, line, mulberry } from './helpers.ts';
import { village } from './village.ts';

const HOUSE: Pt[] = [[-3, -3], [3, -3], [3, 3], [-3, 3]];
const build = (d: Doc) => { const w = new World(); w.setDoc(d); return w; };
const scene = (w: World) => JSON.stringify([w.things(), w.plants().map((q) => JSON.stringify(q)).sort()]);
const randomDoc = (r: () => number, kinds: readonly ThingKind[]): Doc => {
  let d = addWall(emptyDoc(Math.floor(r() * 99) + 1), HOUSE, true);
  d = addWall(d, [[r() * 9 - 4, 5], [r() * 9 - 4, 9]], false);
  d = addLane(d, 'brick', [[-8, r() * 8 - 4], [8, r() * 8 - 4]], false);
  for (let k = 0; k < 40; k++) d = addThing(d, kinds[Math.floor(r() * kinds.length)], r() * 18 - 9, r() * 18 - 9);
  return d;
};

describe.each(KINDS.map((k) => [k]))('%s', (kind) => {
  const { r } = THINGS[kind];
  it('stands where you click, if there is room', () => {
    const d = addThing(emptyDoc(7), kind, 2, 3);
    expect(d.things).toHaveLength(1); expect(d.things[0]).toMatchObject({ kind, x: 2, z: 3 });
    expect(build(d).things()).toHaveLength(1);
  });
  it('never stands in a wall, on a road or in another one; near one it steps aside', () => {
    let d = addLane(addWall(emptyDoc(7), HOUSE, true), 'brick', [[-8, 5], [8, 5]], false);
    for (const [x, z] of [[3, 0], [2.9, 1], [0, 5], [2.5, 4.9], [3, 3]]) {
      const e = addThing(d, kind, x, z);
      expect(e.things.length, `${x} ${z}`).toBe(d.things.length + 1);
      const t = e.things[e.things.length - 1];
      expect(Math.hypot(t.x - x, t.z - z)).toBeLessThan(2);
      d = e;
    }
    for (const t of d.things) {
      expect(distToWalls(d, t.x, t.z)).toBeGreaterThanOrEqual(HALF + r);
      expect(laneAt(d, t.x, t.z)).toBeNull();
      for (const o of d.things) if (o !== t) expect(Math.hypot(o.x - t.x, o.z - t.z)).toBeGreaterThanOrEqual(r + THINGS[o.kind].r - 1e-9);
    }
  });
  it('says no where there is no room at all, and off the board', () => {
    let d = emptyDoc(7);
    for (let i = 0; i < 12; i++) d = addWall(d, [[i * 0.4, 0], [i * 0.4, 5]], false);
    expect(addThing(d, kind, 2.2, 2.5)).toBe(d);
    const far = addThing(emptyDoc(7), kind, WORLD_RADIUS + 5, 0);
    for (const t of far.things) expect(Math.hypot(t.x, t.z)).toBeLessThanOrEqual(WORLD_RADIUS);
  });
  it('a drag sets a row of them, evenly spaced', () => {
    const d = addRow(emptyDoc(7), kind, line(-8, 0, 8, 2));
    expect(d.things.length).toBe(Math.floor(Math.hypot(16, 2) / THINGS[kind].gap) + 1);
    const gaps = d.things.slice(1).map((t, i) => Math.hypot(t.x - d.things[i].x, t.z - d.things[i].z));
    for (const g of gaps) expect(g).toBeCloseTo(THINGS[kind].gap, 1);
  });
  it('a wall drawn over it takes its place, and it comes back when that wall goes', () => {
    const d = addThing(emptyDoc(7), kind, 0, 0), e = addWall(d, [[-3, 0], [3, 0]], false);
    expect(standing(e)).toEqual([]); expect(build(e).things()).toEqual([]);
    expect(build(removeWall(e, 2)).things()).toHaveLength(1);
  });
  it('can be picked along a line of sight, moved and taken away', () => {
    const d = addThing(addThing(emptyDoc(7), kind, 0, 0), kind, 4, 0), h = THINGS[kind].h;
    const ray = (x: number, y: number, z: number): [P3, P3] => { const o: P3 = [x + 8, y + 6, z + 8], l = Math.hypot(8, 6, 8); return [o, [-8 / l, -6 / l, -8 / l]]; };
    expect(pickThing(d, ...ray(0, h * 0.8, 0))?.thing.id).toBe(1); expect(pickThing(d, ...ray(4, h * 0.3, 0))?.thing.id).toBe(2);
    expect(pickThing(d, ...ray(2, 0, 0))).toBeNull();
    const m = moveThing(d, 1, 0, 3); expect(m.things.map((t) => [t.id, t.x, t.z])).toEqual([[1, 0, 3], [2, 4, 0]]);
    // Not into the other one.
    const n = moveThing(d, 1, 4, 0).things; expect(Math.hypot(n[0].x - n[1].x, n[0].z - n[1].z)).toBeGreaterThanOrEqual(2 * r - 1e-9);
    expect(removeThing(d, 1).things.map((t) => t.id)).toEqual([2]);
  });
  it('no grass or flower grows through it', () => {
    const rnd = mulberry(4);
    for (let k = 0; k < 6; k++) { const d = randomDoc(rnd, [kind]), w = build(d); let least = Infinity; for (const t of w.things()) for (const p of w.plants()) if (p.kind !== 'ivy') least = Math.min(least, Math.hypot(p.x - t.x, p.z - t.z)); expect(least).toBeGreaterThan(THINGS[kind].foot); expect(least).toBeLessThan(5); }
  });
});
type P3 = [number, number, number];

describe('all kinds together', () => {
  it('step by step equals all at once, and the same seed gives the same scene', () => {
    const r = mulberry(9), w = new World();
    let d = randomDoc(r, KINDS);
    for (let k = 0; k < 60; k++) {
      const u = r(), x = r() * 16 - 8, z = r() * 16 - 8, t = d.things[Math.floor(r() * d.things.length)];
      d = u < 0.4 || !t ? addThing(d, KINDS[Math.floor(r() * KINDS.length)], x, z) : u < 0.6 ? moveThing(d, t.id, x, z) : u < 0.75 ? removeThing(d, t.id) : u < 0.9 ? addWall(d, [[x, z], [x + 3, z + 1]], false) : removeWall(d, d.walls[d.walls.length - 1]?.id ?? 0);
      w.setDoc(d);
      if (k % 4 === 3) expect(scene(w) === scene(build(d)), `step ${k}`).toBe(true);
    }
  });
  it('is saved, undone and merged; saves from before still open; nonsense is refused', () => {
    const r = mulberry(21), h = new History(emptyDoc(7));
    for (let k = 0; k < 12; k++) h.push(addThing(h.doc, KINDS[k % KINDS.length], r() * 20 - 10, r() * 20 - 10));
    h.push(removeThing(h.doc, 3)); h.push(moveThing(h.doc, 2, 1, 1));
    const g = unpack(pack(h))!;
    expect(g.steps).toEqual(h.steps); expect(scene(build(g.doc))).toBe(scene(build(h.doc)));
    while (h.canUndo) h.undo();
    expect(h.doc).toEqual(emptyDoc(7));
    expect(unpack('{"app":"hearthdoodle","version":1,"seed":7,"at":1,"steps":[{"next":2,"add":[{"id":1,"pts":[[0,0],[3,0]],"closed":false}]}]}')!.doc.things).toEqual([]);
    expect(unpack(pack(g).replace(`"kind":"${KINDS[0]}"`, '"kind":"volcano"'))).toBeNull();
    expect(unpack(pack(g).replace(/"x":-?[\d.]+/, '"x":1000'))).toBeNull();
    const base = addThing(emptyDoc(7), KINDS[0], 0, 0), mine = addThing(base, KINDS[0], 5, 0), theirs = removeThing(addThing(base, KINDS[0], 0, 5), 1);
    expect(merge(base, mine, theirs).things.map((t) => [t.x, t.z])).toEqual([[0, 5], [5, 0]]);
    expect(merge(base, base, theirs)).toBe(theirs);
  });
  it('among 200 walls and 100 things, every edit takes under 16 ms', () => {
    const r = mulberry(2);
    let d = village();
    for (let k = 0; k < 100; k++) d = addThing(d, KINDS[k % KINDS.length], r() * 50 - 25, r() * 30 - 15);
    const w = build(d), slow: string[] = [];
    for (let k = 0; k < 12; k++) {
      const x = r() * 40 - 20, z = r() * 24 - 12, id = d.things[k * 3].id;
      for (const [name, make] of [['add', () => addThing(d, KINDS[k % KINDS.length], x, z)], ['row', () => addRow(d, KINDS[k % KINDS.length], line(x, z, x + 8, z + 2))], ['move', () => moveThing(d, id, x, z)], ['remove', () => removeThing(d, id)]] as const) {
        let best = Infinity;
        for (let i = 0; i < 5; i++) { w.setDoc(d); const t = performance.now(); w.setDoc(make()); best = Math.min(best, performance.now() - t); }
        if (best >= 16) slow.push(`${name} ${k}: ${best.toFixed(1)}`);
      }
    }
    expect(slow).toEqual([]);
  });
  it('a road drawn later passes around nothing: what stands there stays', () => {
    const d = addThing(emptyDoc(7), 'lamp', 0, 0), e = addLane(d, 'brick', [[-4, 0], [4, 0]], false);
    expect(standing(e)).toHaveLength(1); expect(LANES.brick.half).toBeGreaterThan(0);
  });
});
