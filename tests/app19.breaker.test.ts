import { describe, expect, it } from 'vitest';
import { addWall, emptyDoc, type Doc } from '../src/core/doc.ts';
import { nearestOnPath } from '../src/core/geom.ts';
import { dragWall } from '../src/core/move.ts';
import { wallLength } from '../src/core/openings.ts';
import { strokeToPath } from '../src/core/stroke.ts';
import { World } from '../src/core/world.ts';
import { mulberry, type P } from './helpers.ts';

const w = new World(), roofs = (d: Doc) => { w.setDoc(d); return w.roofs().length; };
/** These corners joined by a slightly wobbly stroke. */
const wobbly = (c: P[], rnd: () => number): P[] => {
  const out: P[] = [], f = 0.5 + rnd() * 2, h = rnd() * 6;
  for (let i = 1; i < c.length; i++) { const n = Math.ceil(Math.hypot(c[i][0] - c[i - 1][0], c[i][1] - c[i - 1][1]) / 0.12); for (let k = 0; k < n; k++) out.push([c[i - 1][0] + ((c[i][0] - c[i - 1][0]) * k) / n, c[i - 1][1] + ((c[i][1] - c[i - 1][1]) * k) / n]); }
  out.push(c[c.length - 1]);
  return out.map(([x, z], i) => [x + 0.08 * Math.sin(i * 0.15 * f + h), z + 0.08 * Math.cos(i * 0.13 * f + h)]);
};
const drawn = (s: P[]) => { const p = strokeToPath(s, emptyDoc(7))!; return addWall(emptyDoc(7), p.pts, p.closed); };

describe('whole app, twenty-fifth review', () => {
  it('a loop whose end runs past its own beginning stays shut when it is pulled', () => {
    const d = addWall(emptyDoc(7), [[-2.953, -0.02], [3.553, 0.102], [3.536, 6.49], [0.001, 6.408], [0.035, -0.292]], false);
    expect(roofs(d)).toBe(1); expect(roofs(dragWall(d, 1, 0.5736, 0.9009, -1.6469))).toBe(1);
  });
  it('a P drawn in one stroke keeps its room, however far its end sticks out', () => {
    const bad: string[] = [];
    let n = 0;
    for (const past of [-0.3, 0, 0.15, 0.3, 0.5, 0.9, 1.2, 1.8]) for (let s = 0; s < 40; s++) {
      const d = drawn(wobbly([[-3, 4], [4, 4], [4, 0], [0, 0], [0, 4 + past]], mulberry(s + 50)));
      if (!roofs(d)) continue;
      const at = nearestOnPath(d.walls[0].pts, d.walls[0].closed, 2.5, 4).s;
      for (const pull of [-1, 0.5, 1, 1.5, 2.2]) { n++; if (!roofs(dragWall(d, 1, at, 0, pull))) bad.push(`${past} ${s} ${pull}`); }
    }
    expect(n).toBeGreaterThan(1000); expect(bad).toEqual([]);
  }, 120_000);
  it('nor does a P or a square with crossing ends open when pulled anywhere, any way', () => {
    const bad: string[] = [];
    for (const [name, make] of [['P', (o: number) => [[-3, 4], [4, 4], [4, 0], [0, 0], [0, 4 + o]]], ['square', (o: number) => [[0, 4], [5, 4], [5, 0], [o, 0], [o, 4 + o]]]] as [string, (o: number) => P[]][]) for (let s = 0; s < 400; s++) {
      const rnd = mulberry(s + 900), d = drawn(wobbly(make(0.3 + rnd() * 0.9), rnd));
      if (!roofs(d)) continue;
      const a = rnd() * 2 * Math.PI, by = 0.2 + rnd() * 1.6, e = dragWall(d, 1, rnd() * wallLength(d.walls[0]), by * Math.cos(a), by * Math.sin(a));
      if (!roofs(e)) bad.push(`${name} ${s}`);
    }
    expect(bad).toEqual([]);
  }, 120_000);
  it('its tail stays as long as it was, and straight', () => {
    const d = addWall(emptyDoc(7), [[-3, 4], [4, 4], [4, 0], [0, 0], [0, 4.4]], false);
    expect(dragWall(d, 1, 3, 0, 1).walls[0].pts).toEqual([[-3, 5], [4, 5], [4, 0], [0, 0], [0, 5.4]]);
  });
});
