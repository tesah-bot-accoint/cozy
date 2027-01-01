import { describe, expect, it } from 'vitest';
import { emptyDoc } from '../src/core/doc.ts';
import { REGIONS, spotIn, type RegionKind } from '../src/core/land.ts';
import { addRow, addThing, CHOICES, KINDS, moveThing, shapeOf, spread, THINGS } from '../src/core/things.ts';
import { World } from '../src/core/world.ts';
import { History } from '../src/app/history.ts';
import { merge } from '../src/app/merge.ts';
import { pack, unpack } from '../src/app/save.ts';
import { SHAPES } from '../src/render/greens.ts';
import { MODELS } from '../src/render/figures.ts';

const some = KINDS.filter((k) => CHOICES[k] > 1);
describe('the one who builds chooses what it looks like', () => {
  it('there is a shape for every choice, of trees from every region', () => {
    expect(some).toEqual(expect.arrayContaining(['tree', 'bush', 'flowers', 'cat', 'dog', 'hen', 'sheep', 'rabbit', 'person'])); expect(CHOICES.tree).toBeGreaterThanOrEqual(10);
    for (const k of ['tree', 'bush', 'flowers'] as const) expect(new Set(SHAPES[k]).size).toBe(CHOICES[k]);
    for (const k of some) if (k in MODELS) expect(MODELS[k].length * (k === 'person' ? 2 : 1)).toBe(CHOICES[k]);
  });
  it('what was chosen is what comes, each time, in rows too, and it stays when it is moved', () => {
    for (const k of some) {
      let d = emptyDoc(7); for (let i = 0; i < 6; i++) d = addThing(d, k, i * 4 - 10, 0, 2);
      d = addRow(d, k, [[-10, 8], [10, 8]], undefined, 2); expect(d.things.length).toBeGreaterThan(8); for (const t of d.things) expect(shapeOf(t), k).toBe(2);
      expect(shapeOf(moveThing(d, d.things[0].id, 0, -9).things[0])).toBe(2);
    }
  });
  it('nothing on the board changes its look when the village moves', () => {
    let d = emptyDoc(7); for (const [i, k] of some.entries()) d = addThing(addThing(d, k, i * 3 - 12, 0, 1), k, i * 3 - 12, 6);
    const w = new World(); w.setDoc(d); const was = w.things().map((t) => [t, shapeOf(t), w.stature(t)]);
    for (const r of Object.keys(REGIONS) as RegionKind[]) { w.setDoc({ ...d, place: spotIn(r) }); expect(w.things().map((t) => [t, shapeOf(t), w.stature(t)])).toEqual(was); }
  });
  it('is kept in a save, and when two windows meet; scenes from before look as they did', () => {
    const h = new History(emptyDoc(7)); h.push(addThing(h.doc, 'tree', 0, 0, 7)); h.push(addThing(h.doc, 'person', 5, 0, 9)); h.push(addThing(h.doc, 'cat', 9, 0));
    expect(unpack(pack(h))!.steps).toEqual(h.steps); expect(pack(h)).toContain('"form":7'); expect(h.doc.things[2]).not.toHaveProperty('form');
    const m = merge(emptyDoc(7), addThing(emptyDoc(7), 'tree', 0, 0, 7), addThing(emptyDoc(7), 'bush', 6, 0, 1)); expect(m.things.map((t) => t.form).sort()).toEqual([1, 7]);
    for (let i = 0; i < 40; i++) { let d = { ...emptyDoc(7), nextId: i + 1 }; d = addThing(d, 'tree', 0, 0); expect(shapeOf(d.things[0])).toBeLessThan(4); }
    for (const form of [-1, 99, 1.5, 'x', null]) expect(unpack(JSON.stringify({ app: 'hearthdoodle', version: 1, seed: 7, at: 1, steps: [{ next: 2, things: { add: [{ id: 1, kind: 'tree', x: 0, z: 0, form }] } }] }))).toBeNull();
  });
  it('no tree takes more room than trees do: nobody walks through one, and none grows through a roof', () => {
    SHAPES.tree.forEach((g, i) => {
      const p = g.getAttribute('position'); let low = Infinity;
      for (let j = 0; j < p.count; j++) {
        const r = Math.hypot(p.getX(j), p.getZ(j)), y = p.getY(j); low = Math.min(low, y);
        expect(r, `${i}`).toBeLessThanOrEqual(THINGS.tree.crown + 0.01); expect(y, `${i}`).toBeLessThanOrEqual(THINGS.tree.h + 0.01);
        if (y < 1.3) expect(r, `${i} at ${y}`).toBeLessThanOrEqual(spread('tree', i) + 0.01);
      }
      expect(low).toBeLessThan(0.05); expect(low).toBeGreaterThan(-0.3);
    });
  });
});
