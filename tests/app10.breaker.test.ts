// Problems found by the separate reviewer in the whole app (twelfth review), kept as tests.
import { describe, expect, it } from 'vitest';
import { addWall, emptyDoc, removeWall, type Doc, type Pt } from '../src/core/doc.ts';
import { inRing } from '../src/core/geom.ts';
import { dragWall } from '../src/core/move.ts';
import { warmUp } from '../src/core/warmup.ts';
import { World } from '../src/core/world.ts';
import { mulberry } from './helpers.ts';

for (const _ of warmUp());
const build = (d: Doc) => { const w = new World(); w.setDoc(d); return w; };
const best = (w: World, d: Doc, e: Doc) => { let b = Infinity; for (let i = 0; i < 12; i++) { w.setDoc(d); const t = performance.now(); w.setDoc(e); b = Math.min(b, performance.now() - t); if (b < 8) break; } return b; };
const stick = (l: number, t: number, x: number, z: number): Pt[] => [[x, z], [x + l * Math.cos(t), z + l * Math.sin(t)]];

describe('whole app, twelfth review', () => {
  it('small edits between 200 loose walls stay fast', () => {
    const slow: string[] = [];
    let worst = 0;
    for (let s = 100; s < 106; s++) {
      const rnd = mulberry(s), w = new World();
      let d = emptyDoc(3);
      while (d.walls.length < 199) d = addWall(d, stick(2 + rnd() * 5, rnd() * 6.283, (rnd() - 0.5) * 32, (rnd() - 0.5) * 32), false);
      for (let e = 0; e < 10; e++) {
        const x = (rnd() - 0.5) * 26, z = (rnd() - 0.5) * 26, t = rnd() * 6, id = d.walls[Math.floor(rnd() * 199)].id;
        const b = best(w, d, e % 2 ? removeWall(d, id) : addWall(d, stick(2, t, x, z), false));
        worst = Math.max(worst, b); if (b > 16) slow.push(`${s}.${e}: ${b.toFixed(1)}`);
      }
    }
    console.log('loose walls, slowest small edit (ms):', worst.toFixed(1));
    expect(slow).toEqual([]);
  });
  it('taking away one of 200 houses side by side is fast at any distance', () => {
    const slow: string[] = [];
    for (const g of [0.3, 0.5, 0.55, 0.6, 0.65, 0.7, 1]) {
      const s = 2.4 + g, w = new World();
      let d = emptyDoc(3);
      for (let i = 0; i < 20; i++) for (let j = 0; j < 10; j++) { const x = (i - 10) * s, z = (j - 5) * s; d = addWall(d, [[x, z], [x + 2.4, z], [x + 2.4, z + 2.4], [x, z + 2.4]], true); }
      const b = best(w, d, removeWall(d, d.walls[105].id));
      console.log(`houses ${g} apart (ms): ${b.toFixed(1)}`);
      if (b > 16) slow.push(`${g}: ${b.toFixed(1)}`);
    }
    expect(slow).toEqual([]);
  });
  it('rows of 100 walls side by side do not slow down an edit far away', () => {
    for (const s of [0.5, 0.6, 0.7]) {
      let d = emptyDoc(3);
      for (let i = 0; i < 199; i++) { const x = ((i % 100) - 50) * s, z = i < 100 ? -6 : 2; d = addWall(d, [[x, z], [x, z + 4]], false); }
      const b = best(new World(), d, addWall(d, [[0, 15], [3, 15]], false));
      console.log(`rows ${s} apart (ms): ${b.toFixed(1)}`);
      expect(b, `${s}`).toBeLessThan(16);
    }
  });
  it('pulling one of several walls side by side moves only that one', () => {
    for (const g of [0.35, 0.5, 0.55, 0.6, 0.63, 0.65, 0.7]) for (const flip of [0, 1]) {
      let d = emptyDoc(1);
      for (let i = 0; i < 6; i++) { const p: Pt[] = [[i * g, 0], [i * g, 4]]; d = addWall(d, flip && i % 2 ? p.reverse() : p, false); }
      const e = dragWall(d, d.walls[1].id, 2, -1, 0);
      expect(e.walls.filter((w, i) => JSON.stringify(w.pts) !== JSON.stringify(d.walls[i].pts)).length, `${g}`).toBe(1);
    }
  });
  it('no bare sheet of roof hangs over open ground', () => {
    let d = emptyDoc(1);
    for (const p of [[[-4, -4], [4, -4], [4, 4], [-4, 4]], [[4.348, 7.722], [6.297, 7.722], [6.297, 11.378], [4.348, 11.378]], [[4.269, 5.073], [3.807, 7.511], [2.714, 7.304], [3.176, 4.866]]] as Pt[][]) d = addWall(d, p, true);
    for (const { outline, surface: { v, i } } of build(d).roofs()) for (let k = 0; k < i.length; k += 3) {
      const t = [i[k], i[k + 1], i[k + 2]].map((q) => [v[3 * q], v[3 * q + 2]]), a = Math.abs((t[1][0] - t[0][0]) * (t[2][1] - t[0][1]) - (t[1][1] - t[0][1]) * (t[2][0] - t[0][0])) / 2;
      if (a > 0.05) expect(inRing(outline, (t[0][0] + t[1][0] + t[2][0]) / 3, (t[0][1] + t[1][1] + t[2][1]) / 3), `${a} m2 at ${t}`).toBe(true);
    }
  });
});
