import { describe, expect, it } from 'vitest';
import { GRID_HALF, TILE, WORLD_RADIUS } from '../src/core/constants.ts';
import { addLane, addOpening, addWall, emptyDoc } from '../src/core/doc.ts';
import { meadow } from '../src/core/plants.ts';
import { addThing } from '../src/core/things.ts';
import { World } from '../src/core/world.ts';
import { scenery } from '../src/core/scenery.ts';
import { HOME, REGIONS, spotIn, type RegionKind } from '../src/core/land.ts';
import { Ground, natural } from '../src/core/ground.ts';
import type { Pt } from '../src/core/doc.ts';
import { dragWall } from '../src/core/move.ts';
import { strokeToPath } from '../src/core/stroke.ts';

const box = (x: number, z: number, w = 7, d = 6): Pt[] => [[x, z], [x + w, z], [x + w, z + d], [x, z + d]];
/** Corners of the land, far outside what it used to be. */
const FAR: Pt[] = [[85, 0], [-92, 0], [0, 84], [0, -92], [60, 60], [-66, -66], [-68, 62], [60, -66]];

describe('a much larger area', () => {
  it('reaches 100 metres each way, and the grid covers it', () => { expect(WORLD_RADIUS).toBeGreaterThanOrEqual(100); expect(GRID_HALF).toBeGreaterThan(WORLD_RADIUS + TILE); expect(GRID_HALF % TILE).toBe(0); expect(GRID_HALF % 2).toBe(0); });
  it('houses, doors, roads and things work the same in every corner of it', () => {
    let d = emptyDoc(7);
    for (const [x, z] of FAR) { d = addWall(d, box(x, z), true); d = addOpening(d, d.walls[d.walls.length - 1].id, 3.5, 'door'); d = addLane(d, 'brick', [[x - 1, z - 2], [x + 5, z - 2]], false); d = addThing(d, 'lamp', x - 2, z + 2); }
    const w = new World(); w.setDoc(d);
    expect(d.walls).toHaveLength(8); expect(d.openings).toHaveLength(8); expect(d.lanes).toHaveLength(8); expect(d.things).toHaveLength(8);
    expect(w.roofs()).toHaveLength(8);
    for (const [x, z] of FAR) { expect(w.enclosed(x + 3, z + 3)).toBe(true); expect(w.enclosed(x - 1, z + 3)).toBe(false); }
    const inside = (k: 'grass' | 'flowers') => { const f = w.meadow[k]; let n = 0; for (let i = 0; i < f.x.length; i++) if (w.up[k][i] && w.enclosed(f.x[i], f.z[i])) n++; return n; };
    expect(inside('grass') + inside('flowers')).toBe(0);
  });
  it('grass grows all over it, and old meadows look the same', () => {
    const f = meadow(7).grass; for (const [x, z] of FAR) { let n = 0; for (let i = 0; i < f.x.length; i++) if (Math.hypot(f.x[i] - x, f.z[i] - z) < 6) n++; expect(n, `${x},${z}`).toBeGreaterThan(20); }
    // Counted before the land grew.
    let n = 0, sum = 0;
    for (const [seed, k] of [[7, 'meadow'], [12345, 'jungle']] as const) for (const f of Object.values(meadow(seed, k))) for (let i = 0; i < f.x.length; i++) if (Math.hypot(f.x[i], f.z[i]) < 38) { n++; sum += Math.round(f.x[i] * 1000) * 3 + Math.round(f.z[i] * 1000) * 7 + Math.round(f.size[i] * 1000) * 11 + Math.round(f.tone[i] * 1000); }
    expect([n, sum]).toEqual([60940, 197209981]);
  });
  it('a place is ready soon enough, and an edit does not wait for the size of the land', () => {
    const time = (f: () => void) => { const t = performance.now(); f(); return performance.now() - t; }, best = (f: () => void) => Math.min(...[0, 1, 2].map(() => time(f)));
    console.log('scenery', time(() => scenery(HOME)).toFixed(0), 'meadow', time(() => meadow(99)).toFixed(0), 'ground', best(() => new Ground().show(HOME, [])).toFixed(0));
    const w = new World(), d = addWall(emptyDoc(7), box(60, 60), true); console.log('first', time(() => w.setDoc(emptyDoc(7))).toFixed(0));
    expect(time(() => { w.setDoc(d); w.roofs(); })).toBeLessThan(60);
    expect(best(() => { w.setDoc(emptyDoc(7)); w.setDoc(addWall(emptyDoc(7), box(50, 60), true)); w.roofs(); })).toBeLessThan(32);
  });
  // The same as two older tests whose numbers are those of the small board: see "Tests made for the small board" in PROGRESS.md.
  it('a stroke far off the land ends at its edge, and a wall on the edge cannot be pulled over it', () => {
    const far = strokeToPath(Array.from({ length: 51 }, (_, i): Pt => [i * 100, 0]), emptyDoc(1))!;
    for (const [x, z] of far.pts) expect(Math.hypot(x, z)).toBeLessThanOrEqual(WORLD_RADIUS + 1e-6);
    const rim = addWall(emptyDoc(7), [[WORLD_RADIUS, 0], [WORLD_RADIUS - 8, 0]], false); expect(dragWall(rim, 1, 0, 3, 0)).toBe(rim);
  });
  // Problem found in the fifty-first review.
  it('no hill outside stands between the village and someone who looks at its edge from far outside', () => {
    for (const k of Object.keys(REGIONS) as RegionKind[]) {
      const p = spotIn(k), s = scenery(p), high = natural(p); let most = -Infinity;
      for (let i = 0; i < 90; i++) {
        const c = Math.cos(i / 14.324), q = Math.sin(i / 14.324), from = high(c * 100, q * 100) + 0.8;
        // Zoomed right out, 130 m away and low.
        for (let d = 12; d <= 130; d += 4) most = Math.max(most, s.at(c * (100 + d), q * (100 + d)) - (from + d / Math.tan(1.4)));
      }
      expect(most, k).toBeLessThan(0);
    }
  });
});
