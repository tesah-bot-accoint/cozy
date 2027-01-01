// Where a loop or the walls around it have no roof.
import { HALF } from '../src/core/constants.ts';
import { emptyDoc, type Doc, type Pt } from '../src/core/doc.ts';
import { inRing } from '../src/core/geom.ts';
import { World } from '../src/core/world.ts';
import { distToWalls } from './helpers.ts';

export const build = (d: Doc) => { const w = new World(); w.setDoc(d); return w; };
export const box = (x0: number, z0: number, x1: number, z1: number): Pt[] => [[x0, z0], [x1, z0], [x1, z1], [x0, z1]];
/** Spots of this ground, or of the walls around it, without a roof. The loop is given by its centre line. */
export function bare(d: Doc, loop: Pt[], step = 0.08): string[] {
  const roofs = build(d).roofs().map((r) => r.outline), flat = loop.flat(), out: string[] = [], xs = loop.map((p) => p[0]), zs = loop.map((p) => p[1]);
  const only: Doc = { ...emptyDoc(1), walls: [{ id: 1, pts: loop, closed: true }] };
  for (let x = Math.min(...xs) - HALF; x <= Math.max(...xs) + HALF; x += step) for (let z = Math.min(...zs) - HALF; z <= Math.max(...zs) + HALF; z += step) {
    if (!inRing(flat, x, z) && distToWalls(only, x, z) > HALF - 0.01) continue;
    if (!roofs.some((r) => inRing(r, x, z))) out.push(`${x.toFixed(2)},${z.toFixed(2)}`);
  }
  return out;
}
