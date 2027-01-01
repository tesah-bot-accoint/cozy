import { describe, expect, it } from 'vitest';
import { emptyDoc } from '../src/core/doc.ts';
import { REGIONS, spotIn, type RegionKind } from '../src/core/land.ts';
import { addThing, FIR, spread, THINGS } from '../src/core/things.ts';
import { World } from '../src/core/world.ts';
import { SHAPES, treesOf } from '../src/render/greens.ts';

const KINDS = Object.keys(REGIONS) as RegionKind[];
describe('trees of the region', () => {
  it('are the old ones at home and in the leafy forest', () => { expect(treesOf('meadow')).toBe(SHAPES.tree); expect(treesOf('forest')).toBe(SHAPES.tree); });
  it('are others in the desert, the savanna, the jungle, by the sea and where it is cold', () => {
    const seen = new Set(SHAPES.tree);
    for (const k of ['desert', 'savanna', 'jungle', 'snow', 'pines'] as const) { const l = treesOf(k); expect(l).toHaveLength(4); expect(l.some((g) => !seen.has(g)), k).toBe(true); for (const g of l) seen.add(g); }
    expect(treesOf('coast').some((g) => !SHAPES.tree.includes(g))).toBe(true); expect(treesOf('mountains').some((g) => !SHAPES.tree.includes(g))).toBe(true);
  });
  it('take no more room than any tree does: nobody walks through them, and none grows through a roof', () => {
    for (const k of KINDS) treesOf(k).forEach((g, i) => {
      const p = g.getAttribute('position'); let low = Infinity;
      for (let j = 0; j < p.count; j++) {
        const r = Math.hypot(p.getX(j), p.getZ(j)), y = p.getY(j); low = Math.min(low, y);
        expect(r, `${k} ${i}`).toBeLessThanOrEqual(THINGS.tree.crown + 0.01); expect(y, `${k} ${i}`).toBeLessThanOrEqual(THINGS.tree.h + 0.01);
        if (i !== FIR && y < 1.3) expect(r, `${k} ${i} at ${y}`).toBeLessThanOrEqual(spread('tree', i) + 0.01);
      }
      expect(low).toBeLessThan(0.05); expect(low).toBeGreaterThan(-0.3);
    });
  });
  it('change when the village moves, and only then', () => {
    const d = addThing(emptyDoc(7), 'tree', 3, 3), w = new World(); w.setDoc(d); w.takeNews();
    w.setDoc({ ...d, place: spotIn('desert') }); expect(w.takeNews().things).toBe(true);
    w.setDoc({ ...d, place: [spotIn('desert')[0] + 5, spotIn('desert')[1]] }); expect(w.takeNews().things).toBe(false);
  });
});
