// Problems found by the separate reviewer in the whole app (eleventh review), kept as tests.
import { describe, expect, it } from 'vitest';
import { addWall, emptyDoc, type Doc, type Pt } from '../src/core/doc.ts';
import { inRing } from '../src/core/geom.ts';
import { warmUp } from '../src/core/warmup.ts';
import { World } from '../src/core/world.ts';
import { distToWalls, mulberry } from './helpers.ts';

for (const _ of warmUp());
const build = (d: Doc) => { const w = new World(); w.setDoc(d); return w; };
const covered = (w: World, x: number, z: number) => w.roofs().some((r) => inRing(r.outline, x, z));
const turn = (l: Pt[], t: number): Pt[] => l.map(([p, q]) => [p * Math.cos(t) - q * Math.sin(t), p * Math.sin(t) + q * Math.cos(t)]);
const best = (d: Doc, e: Doc) => { const w = new World(); let b = Infinity; for (let i = 0; i < 10; i++) { w.setDoc(d); const t = performance.now(); w.setDoc(e); b = Math.min(b, performance.now() - t); } return b; };

describe('whole app, eleventh review', () => {
  it('a town wall with a slit does not slow down small edits', () => {
    for (const s of [12, 16, 20]) for (const g of [0.5, 0.61, 0.63, 0.65, 0.67, 0.8]) {
      let d = addWall(emptyDoc(1), [[g, -s], [s, -s], [s, s], [-s, s], [-s, -s], [0, -s]], false);
      const p = (2 * s - 2) / 14;
      for (let i = 0; i < 14; i++) for (let j = 0; j < 14; j++) { const x = -s + 1 + (i + 0.5) * p, z = -s + 1 + (j + 0.5) * p; d = addWall(d, (i + j) % 2 ? [[x - 0.4, z], [x + 0.4, z]] : [[x, z - 0.4], [x, z + 0.4]], false); }
      const out = best(d, addWall(d, [[-s - 3, 0], [-s - 3, 1.2]], false)), inside = best(d, addWall(d, [[0.3, 0.2], [0.3, 1.4]], false));
      console.log(`town ${s} slit ${g} (ms): outside ${out.toFixed(1)}, inside ${inside.toFixed(1)}`);
      expect(Math.max(out, inside), `${s} ${g}`).toBeLessThan(16);
    }
  });
  it('small edits on random boards of simple walls stay fast', () => {
    const rnd = mulberry(17), slow: string[] = [];
    let worst = 0;
    for (let k = 0; k < 14; k++) {
      const R = 40 + rnd() * 14, at = () => (rnd() - 0.5) * R * 0.95;
      let d = emptyDoc(1);
      while (d.walls.length < 199) {
        const x = at(), z = at(), t = rnd() * 6.283, l = 1 + rnd() * 4, m = 1 + rnd() * 4, put = (q: Pt[]) => turn(q, t).map(([a, b]): Pt => [a + x, b + z]);
        if (Math.hypot(x, z) > 30) continue;
        const kind = rnd();
        d = kind < 0.5 ? addWall(d, put([[0, 0], [l, 0]]), false) : kind < 0.8 ? addWall(d, put([[0, 0], [l, 0], [l, m]]), false) : addWall(d, put([[0, 0], [l, 0], [l, m], [0, m]]), true);
      }
      for (let e = 0; e < 8; e++) { const x = at() * 0.8, z = at() * 0.8, b = best(d, addWall(d, [[x, z], [x + 1.2, z]], false)); worst = Math.max(worst, b); if (b > 16) slow.push(`${k}.${e}: ${b.toFixed(1)}`); }
    }
    console.log('random boards, slowest small edit (ms):', worst.toFixed(1));
    expect(slow).toEqual([]);
  });
  it('a loop with a slit is either a house or an open yard, never bare', () => {
    const bad: string[] = [];
    for (const t of [0, 0.2, 0.5, 0.785, 1.1]) for (let g = 0.5; g < 0.9; g += 0.02) {
      const d = addWall(emptyDoc(1), turn([[0.2 + g, -4], [4, -4], [4, 4], [-4, 4], [-4, -4], [0.2, -4]], t), false), w = build(d);
      const plants = w.plants().filter((p) => p.kind !== 'ivy' && Math.hypot(p.x, p.z) < 3.4).length, roof = covered(w, 0, 0) && covered(w, ...turn([[3, 3]], t)[0]);
      if (roof === plants > 0) bad.push(`${t} ${g.toFixed(2)}: roof ${roof}, ${plants} plants`);
    }
    expect(bad).toEqual([]);
  });
  it('a yard stays open in a large building too', () => {
    for (const g of [0.74, 0.78, 0.82, 0.86, 0.9, 1]) for (const n of [2, 5, 6, 7, 9]) for (const side of [1, -1]) {
      let d = addWall(emptyDoc(1), ([[0, 0], [6, 0], [6, 6], [2.4 + g, 6], [2.4 + g, 4.5], [4.5, 4.5], [4.5, 1.5], [1.5, 1.5], [1.5, 4.5], [2.4, 4.5], [2.4, 6], [0, 6]] as Pt[]).map(([x, z]): Pt => [side * x, z]), true);
      for (let i = 0; i < n; i++) d = addWall(d, ([[6 + 2 * i, 0], [8 + 2 * i, 0], [8 + 2 * i, 2.5], [6 + 2 * i, 2.5]] as Pt[]).map(([x, z]): Pt => [side * x, z]), true);
      const w = build(d);
      expect(covered(w, side * 3, 3), `${g} ${n} ${side}`).toBe(w.enclosed(side * 3, 3));
      for (const [x, z] of [[0.75, 0.75], [5.2, 5.2], [7, 1.2], [5 + 2 * n, 1.2]]) expect(covered(w, side * x, z), `${g} ${n} ${side} room at ${x},${z}`).toBe(true);
    }
  });
  it('every place the grid calls closed has a roof', () => {
    const rnd = mulberry(4), bad: string[] = [];
    for (let k = 0; k < 500; k++) {
      let d = emptyDoc(1);
      for (let i = 0; i < 9; i++) { const x = rnd() * 9, z = rnd() * 9, t = k % 3 ? rnd() * 6.283 : 0, l = 2 + rnd() * 5; d = addWall(d, [[x, z], [x + l * Math.cos(t), z + l * Math.sin(t)]], false); }
      const w = build(d); let n = 0;
      for (let x = -4; x < 13; x += 0.1) for (let z = -4; z < 13; z += 0.1) if (w.enclosed(x, z) && !covered(w, x, z) && distToWalls(d, x, z) > 0.33) n++;
      if (n > 2) bad.push(`${k}: ${(n * 0.01).toFixed(2)}`);
    }
    expect(bad).toEqual([]);
  });
  it('boards full of slits are the same built step by step, interrupted or all at once', () => {
    const rnd = mulberry(31), w = new World(), key = (q: World) => [q.roofs().map((r) => [...r.outline].join() + '|' + [...r.tiles].join() + '|' + [...r.surface.v].join()).sort(), q.plants()];
    for (let k = 0; k < 30; k++) {
      let d = emptyDoc(k);
      for (let i = 0; i < 16; i++) {
        const x = rnd() * 12 - 7, z = rnd() * 12 - 7, t = k % 3 ? rnd() * 6.283 : 0, l = 2 + rnd() * 6, g = 0.55 + rnd() * 0.25, put = (q: Pt[]) => turn(q, t).map(([a, b]): Pt => [a + x, b + z]);
        if (i % 5 === 4) d = { ...d, walls: d.walls.filter((_, j) => j !== Math.floor(rnd() * d.walls.length)) };
        else if (i % 3 === 0) d = addWall(d, put([[1 + g, 0], [l, 0], [l, l], [0, l], [0, 0], [1, 0]]), false);
        else d = addWall(d, put([[0, 0], [l, 0]]), false);
        w.begin(d);
        if (rnd() < 0.4 && i < 15) { for (let n = rnd() * 60; n > 0; n--) if (w.run(0)) break; continue; }
        while (!w.run(4));
        expect(key(w), `${k} ${i}`).toEqual(key(build(d)));
      }
    }
  });
});
