import { describe, expect, it } from 'vitest';
import { WORLD_RADIUS } from '../src/core/constants.ts';
import { addWall, emptyDoc, type Doc, type Pt } from '../src/core/doc.ts';
import { Ground } from '../src/core/ground.ts';
import { heightAt, HOME, REGIONS, spotIn, type RegionKind } from '../src/core/land.ts';
import { World } from '../src/core/world.ts';

const places = (Object.keys(REGIONS) as RegionKind[]).map(spotIn);
const box = (x: number, z: number, w: number, d: number): Pt[] => [[x, z], [x + w, z], [x + w, z + d], [x, z + d]];
const show = (d: Doc, place: Pt = HOME) => { const w = new World(); w.setDoc(d); const g = new Ground(); g.show(place, w.roofs()); return { g, w }; };
const spots = function* (r = WORLD_RADIUS, step = 1.3): Generator<Pt> { for (let x = -r; x <= r; x += step) for (let z = -r; z <= r; z += step) if (Math.hypot(x, z) <= r) yield [x, z]; };

describe('the ground to build on', () => {
  it('has hills and hollows in every region, gentle enough to build on, and the middle is level with the land', () => {
    for (const p of places) {
      const { g } = show(emptyDoc(7), p); let low = 1e9, high = -1e9, steep = 0;
      for (const [x, z] of spots()) { const h = g.at(x, z); low = Math.min(low, h); high = Math.max(high, h); steep = Math.max(steep, Math.hypot(g.at(x + 0.5, z) - h, g.at(x, z + 0.5) - h) / 0.5); }
      expect(high - low, p.join()).toBeGreaterThan(1.2); expect(high - low, p.join()).toBeLessThan(16); expect(steep, p.join()).toBeLessThan(0.62); expect(Math.abs(g.at(0, 0))).toBeLessThan(0.05);
      // Nobody builds in the water.
      expect(low + heightAt(...p), p.join()).toBeGreaterThan(0.2);
    }
  });
  it('is level under a house and its eaves, wherever that stands', () => {
    for (const p of places) for (const [x, z] of [[-4, -3], [14, 8], [-28, 4], [3, 24]] as Pt[]) {
      const { g, w } = show(addWall(emptyDoc(7), box(x, z, 8, 6), true), p); expect(w.roofs()).toHaveLength(1);
      const h = g.at(x + 4, z + 3); for (let a = -0.8; a <= 8.8; a += 0.4) for (let b = -0.8; b <= 6.8; b += 0.4) expect(Math.abs(g.at(x + a, z + b) - h)).toBeLessThan(1e-4);
      // And as it was further away.
      const bare = show(emptyDoc(7), p).g; for (const [u, v] of spots()) if (Math.hypot(Math.max(x - u, 0, u - x - 8), Math.max(z - v, 0, v - z - 6)) > 8) expect(g.at(u, v)).toBeCloseTo(bare.at(u, v), 3);
    }
  });
  it('houses side by side each stand straight, and the ground between them has no step', () => {
    let d = emptyDoc(7); for (const [x, z] of [[-30, -4], [-19.5, -4], [-8, -5], [2.6, -2], [14, 3], [14, 12.5]] as Pt[]) d = addWall(d, box(x, z, 8, 7), true);
    for (const p of places) {
      const { g, w } = show(d, p); let steep = 0;
      for (const r of w.roofs()) { const o = r.outline; for (let i = 0; i < o.length; i += 2) expect(Math.abs(g.at(o[i], o[i + 1]) - g.at(o[0], o[1]))).toBeLessThan(1e-4); }
      for (const [x, z] of spots(36, 0.45)) steep = Math.max(steep, Math.hypot(g.at(x + 0.5, z) - g.at(x, z), g.at(x, z + 0.5) - g.at(x, z)) / 0.5); expect(steep, p.join()).toBeLessThan(2.2);
    }
  });
  it('depends on the scene alone, not on what was built before', () => {
    const one = addWall(emptyDoc(7), box(-4, -3, 8, 6), true), two = addWall(one, box(8, 2, 6, 6), true), g = new Ground(), w = new World();
    const grid = (q: Ground) => [...spots(38, 2.1)].map(([x, z]) => q.at(x, z)), fresh = (d: Doc) => grid(show(d).g);
    for (const d of [one, two, emptyDoc(7), two, one, emptyDoc(7)]) { w.setDoc(d); g.show(HOME, w.roofs()); expect(grid(g)).toEqual(fresh(d)); }
  });
  it('a line of sight meets the ground where it is', () => {
    const { g } = show(addWall(emptyDoc(7), box(-4, -3, 8, 6), true), places[4]);
    for (const [x, z] of spots(36, 3.7)) for (const o of [[20, 25, 30], [-50, 9, 4], [3, 60, 2]]) {
      const y = g.at(x, z) - 0.01, l = Math.hypot(x - o[0], y - o[1], z - o[2]), d = [(x - o[0]) / l, (y - o[1]) / l, (z - o[2]) / l], t = g.meet(o as never, d as never)!;
      // Something in front may hide the spot: then it is met earlier, and there too on the ground.
      expect(t).toBeLessThan(l + 0.02); const q = [0, 1, 2].map((k) => o[k] + d[k] * t); expect(Math.abs(q[1] - g.at(q[0], q[2]))).toBeLessThan(0.01);
    }
    expect(g.meet([0, 10, 0], [0, 1, 0])).toBeNull();
  });
  it('keeps up with the mouse', () => {
    let d = emptyDoc(7); for (let i = 0; i < 5; i++) for (let j = 0; j < 5; j++) d = addWall(d, box(-25 + i * 10.5, -25 + j * 10.5, 7, 6), true);
    const w = new World(), g = new Ground(); w.setDoc(d); g.show(HOME, w.roofs()); let best = 1e9;
    for (let i = 0; i < 12; i++) { w.setDoc({ ...d, walls: d.walls.map((q, k) => (k === 12 ? { ...q, pts: q.pts.map(([x, z]): Pt => [x + 0.05 * i, z]) } : q)) }); const r = w.roofs(), t = performance.now(); g.show(HOME, r); if (i) best = Math.min(best, performance.now() - t); }
    expect(best).toBeLessThan(3);
  });
});
