import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { HALF } from '../src/core/constants.ts';
import { addWall, emptyDoc, type Doc, type Pt } from '../src/core/doc.ts';
import { dragWall } from '../src/core/move.ts';
import { strokeToPath } from '../src/core/stroke.ts';
import { World } from '../src/core/world.ts';
import { distToWalls, inRing, mulberry, type P } from './helpers.ts';

const w = new World(), show = (d: Doc) => { w.setDoc(d); return w.roofs(); };
const house = () => addWall(emptyDoc(7), [[-4, -3], [4, -3], [4, 1], [-4, 1]], true);
const draw = (d: Doc, p: P[]) => { const q = strokeToPath(p, d)!; return addWall(d, q.pts, q.closed); };
const shaky = (c: P[], rnd: () => number): P[] => { const h = rnd() * 6, f = 0.6 + rnd(); return c.slice(1).flatMap((b, i) => Array.from({ length: 26 }, (_, k): P => [c[i][0] + ((b[0] - c[i][0]) * k) / 25, c[i][1] + ((b[1] - c[i][1]) * k) / 25])).map(([x, z], i, a) => { const e = i && i < a.length - 1 ? 0.03 : 0; return [x + e * Math.sin(i * 0.3 * f + h), z + e * Math.cos(i * 0.26 * f + h)]; }); };
const rooms = (d: Doc) => { show(d); return w.rooms.list.length; };

describe('whole app, twenty-ninth review', () => {
  it('a shallow lean-to comes along when the house wall it stands against moves', () => {
    const bad: string[] = [];
    for (const deg of [10, 15, 20, 25, 30, 45]) for (let s = 0; s < 25; s++) {
      const d = draw(house(), shaky([[-2.6, 1.25], [0, 1.25 + 2.6 * Math.tan((deg * Math.PI) / 180)], [2.6, 1.25]], mulberry(s + deg)));
      // The flattest ones taper off so slowly that slivers at their ends count as rooms as well.
      if (deg > 10 ? rooms(d) !== 2 : rooms(d) < 2) { bad.push(`${deg} ${s}: not closed to begin with`); continue; }
      // The front side runs from (4, 1) to (-4, 1), 12 to 20 metres round.
      for (const by of [-1, -0.3, 0.8]) {
        // How much open ground is left between the house wall and the tip of the lean-to?
        const n = rooms(dragWall(d, 1, 16, 0, by)), from = 1 + by + HALF, to = 1.25 + 2.6 * Math.tan((deg * Math.PI) / 180) - HALF, left = to - from;
        // Pushed out, the wall pinches a shallow lean-to into pockets, or passes over it. With room to spare there are two rooms and no more.
        if (by < 0 || left > 1 ? n !== 2 : n < (left > 0.2 ? 2 : 1)) bad.push(`${deg} ${s} ${by}: ${n} rooms`);
        if (left > 0.2 && !w.enclosed(0, (from + to) / 2)) bad.push(`${deg} ${s} ${by}: open`);
      }
    }
    expect(bad).toEqual([]);
  }, 60_000);
  // The test above looks at the rooms, this one at the walls and the roof.
  it('the ends of a shallow lean-to stay on the wall that moves, and the ground between stays covered', () => {
    const bad: string[] = [];
    for (const deg of [10, 15, 20, 25, 30, 45]) for (let s = 0; s < 25; s++) {
      const d = draw(house(), shaky([[-2.6, 1.25], [0, 1.25 + 2.6 * Math.tan((deg * Math.PI) / 180)], [2.6, 1.25]], mulberry(s + deg)));
      for (const by of [-1, -0.3, 0.3, 0.8]) {
        const e = dragWall(d, 1, 16, 0, by), a = d.walls[1].pts, b = e.walls[1].pts, roofs = show(e);
        for (const k of [0, -1]) if (Math.abs(b.at(k)![1] - a.at(k)![1] - by) > 0.01) bad.push(`${deg} ${s} ${by}: an end stayed behind`);
        for (let x = -2; x <= 2; x += 0.25) for (let z = 1 + by; z < 4; z += 0.1) {
          // Up to the lean-to, straight out from the house.
          const i = b.findIndex((q, j) => j > 0 && b[j - 1][0] <= x && q[0] >= x), t = (x - b[i - 1][0]) / (b[i][0] - b[i - 1][0]);
          if (z < b[i - 1][1] + (b[i][1] - b[i - 1][1]) * t && !roofs.some((r) => inRing(r.outline, x, z))) { bad.push(`${deg} ${s} ${by}: bare at ${x}, ${z.toFixed(1)}`); z = 9; }
        }
      }
    }
    expect(bad).toEqual([]);
  }, 60_000);
  it('so does a curved bay', () => {
    const bad: string[] = [];
    for (const deep of [0.5, 0.6, 0.8]) for (let s = 0; s < 25; s++) {
      const d = draw(house(), shaky(Array.from({ length: 13 }, (_, i): P => [-2.5 + (5 * i) / 12, 1.25 + deep * Math.sin((i / 12) * Math.PI)]), mulberry(s + 70)));
      if (rooms(d) !== 2) continue;
      if (rooms(dragWall(d, 1, 16, 0, -1)) !== 2) bad.push(`${deep} ${s}`);
    }
    expect(bad).toEqual([]);
  }, 60_000);
  it('the roof stops where a wall runs on past a round tower', () => {
    const far: string[] = [];
    for (const r of [2.4, 3.5, 5]) for (let g = 0; g <= 0.15; g += 0.01) {
      const z = r + 2 * HALF + g, ring = Array.from({ length: 48 }, (_, i): Pt => [+(r * Math.cos((i / 48) * 2 * Math.PI)).toFixed(3), +(r * Math.sin((i / 48) * 2 * Math.PI)).toFixed(3)]);
      const d = addWall(addWall(addWall(emptyDoc(7), ring, true), [[-r - 4, 0], [-r - 4, z], [r + 7, z]], false), [[-r - 4, 0], [-r, 0]], false);
      const end = Math.max(...show(d).flatMap((q) => q.outline.filter((_, i) => !(i % 2) && q.outline[i + 1] > r + 0.35)));
      if (end > r * 0.5 + 1.6) far.push(`tower ${r}, slit ${g.toFixed(2)}: roof to ${end.toFixed(1)}`);
    }
    expect(far).toEqual([]);
  }, 60_000);
  it('where walls cross at a sharp angle the roof still covers them to the crossing', () => {
    const bad: string[] = [];
    for (let deg = 8; deg <= 40; deg += 2) {
      const a = (deg * Math.PI) / 180, L = 5;
      const d = addWall(addWall(addWall(emptyDoc(7), [[-1, 0], [L + 1, 0]], false), [[-Math.cos(a), -Math.sin(a)], [(L + 1) * Math.cos(a), (L + 1) * Math.sin(a)]], false), [[L, -1], [L, L * Math.tan(a) + 1]], false), all = show(d);
      if (!all.length) { bad.push(`${deg}: no roof`); continue; }
      let n = 0;
      for (let x = 0; x < L; x += 0.05) for (let z = 0; z < x * Math.tan(a); z += 0.05) if (!all.some((r) => inRing(r.outline, x, z))) n++;
      if (n) bad.push(`${deg}: ${(n * 0.0025).toFixed(2)} m2 bare, ${distToWalls(d, 0, 0).toFixed(1)}`);
    }
    expect(bad).toEqual([]);
  });
  it('a room with a sharp corner is the same whether built live or loaded', () => {
    const { before, after } = JSON.parse(readFileSync(new URL('./data/sharp.json', import.meta.url), 'utf8')) as { before: Doc; after: Doc };
    const live = new World(), loaded = new World(), all = (q: World) => JSON.stringify(q.roofs().map((r) => [r.outline, [...r.surface.v], [...r.tiles]]));
    live.setDoc(before); live.setDoc(after); loaded.setDoc(after);
    expect(all(live)).toBe(all(loaded));
  });
});
