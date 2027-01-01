// How wide the emptiest spot between the stones of a scene is, as a share of an average stone.
import { COURSE_Y } from '../src/core/constants.ts';
import type { Doc } from '../src/core/doc.ts';
import { World } from '../src/core/world.ts';
import { averageStoneSize, bbox, distStone, distToWalls } from './helpers.ts';

export function gapShare(d: Doc): number {
  const w = new World(); w.setDoc(d);
  const stones = w.stones();
  let worst = 0;
  for (let c = 0; c < 6; c++) {
    // The emptiest spot low in the course (some stones are split further up), climbing from every stone corner.
    const row = stones.filter((s) => s.y0 < COURSE_Y[c] + 0.04 && s.y1 > COURSE_Y[c] + 0.04).map((s) => ({ s, b: bbox(s.outer) }));
    for (const { s } of row) for (let i = 0; i < s.outer.length; i += 2) {
      let x = s.outer[i], z = s.outer[i + 1], m = 0;
      const near = row.filter(({ b }) => x > b.x0 - 0.08 && x < b.x1 + 0.08 && z > b.z0 - 0.08 && z < b.z1 + 0.08).map((q) => q.s);
      for (let h = 0.01; h > 0.0002;) {
        let better = false;
        for (let k = 0; k < 8; k++) {
          const a = x + h * Math.cos(k * 0.7854), b = z + h * Math.sin(k * 0.7854), r = Math.min(0.1, ...near.map((q) => distStone(q, a, b)));
          if (Math.hypot(a - s.outer[i], b - s.outer[i + 1]) < 0.04 && r > m + 1e-6 && distToWalls(d, a, b) < 0.2475) { m = r; x = a; z = b; better = true; break; }
        }
        if (!better) h /= 2;
      }
      worst = Math.max(worst, 2 * m);
    }
  }
  return worst / averageStoneSize(stones);
}
