// Problems found by the separate agent in its seventeenth review.
import { describe, expect, it } from 'vitest';
import { addWall, emptyDoc, type Pt } from '../src/core/doc.ts';
import { inRing } from '../src/core/geom.ts';
import { bare, box, build } from './bare.ts';

const round = (r: number): Pt[] => Array.from({ length: 48 }, (_, i) => [r * Math.cos((i * Math.PI) / 24), r * Math.sin((i * Math.PI) / 24)]);
const ell = (g: number): Pt[] => [[g, g], [6 - g, g], [6 - g, 3 - g], [3 - g, 3 - g], [3 - g, 6 - g], [g, 6 - g]];

describe('whole app, seventeenth review', () => {
  it('a loop close inside another leaves the outer wall its roof', () => {
    const bad: string[] = [], shapes: [string, (g: number) => Pt[]][] = [['square', (g) => box(g, g, 5 - g, 5 - g)], ['L', ell], ['round', (g) => round(2.5 - g)]];
    for (const [name, at] of shapes) for (let g = 0.26; g < 0.9; g += 0.02) for (const inner of [false, true]) {
      const [a, b] = inner ? [at(g), at(0)] : [at(0), at(g)], n = bare(addWall(addWall(emptyDoc(1), a, true), b, true), at(0)).length;
      if (n) bad.push(`${name} ${g.toFixed(2)} ${inner}: ${n}`);
    }
    expect(bad).toEqual([]);
  });
  it('three loops inside each other, and the same built step by step', () => {
    const roofs = (w: ReturnType<typeof build>) => JSON.stringify(w.roofs().map((r) => r.key).sort());
    for (const g of [0.4, 0.45, 0.5, 0.55]) {
      const w = build(emptyDoc(1));
      let d = emptyDoc(1);
      for (const k of [1, 0, 2]) { d = addWall(d, box(g * k, g * k, 5 - g * k, 5 - g * k), true); w.setDoc(d); expect(roofs(w), `${g} ${k}`).toBe(roofs(build(d))); }
      expect(bare(d, box(0, 0, 5, 5)), `${g}`).toEqual([]);
    }
  });
  it('a slot of floor between a house and a wall covers that wall too', () => {
    let d = addWall(emptyDoc(1), [[-2.315, 2.479], [4.045, 2.479], [4.101, 3.622], [0.899, 3.659], [0.879, 4.84], [-2.315, 4.794]], true);
    d = addWall(d, [[-3.154, 1.934], [2.411, 1.97], [2.405, 4.967]], false);
    d = addWall(d, [[-1.576, 3.278], [-6.335, 0.376]], false);
    const roofs = build(d).roofs().map((r) => r.outline), out: string[] = [];
    // All of the long wall in front of the house, except where its end sticks out.
    for (let x = -2.6; x < 2.6; x += 0.1) for (const z of [1.75, 1.85, 1.95, 2.05, 2.15]) if (!roofs.some((r) => inRing(r, x, z))) out.push(`${x.toFixed(1)},${z}`);
    expect(out).toEqual([]);
  });
});
