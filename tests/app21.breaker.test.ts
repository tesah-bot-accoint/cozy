import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { emptyDoc, type Doc, type Pt } from '../src/core/doc.ts';
import { nearestOnPath } from '../src/core/geom.ts';
import { dragWall } from '../src/core/move.ts';
import { World } from '../src/core/world.ts';
import { fingerprint, mulberry } from './helpers.ts';

const roofs = (d: Doc) => { const w = new World(); w.setDoc(d); return w.roofs().length; };
const outlines = (w: World) => JSON.stringify(w.roofs().map((r) => [r.outline, [...r.surface.v], [...r.tiles]]));
/** A long wall, a room on its far side, and a garden wall on the near side, `off` metres from where the room's wall ends. */
const garden = (off: number, slant = 0): Doc => ({
  ...emptyDoc(7), nextId: 4, walls: ([[[-6, 0], [6, 0]], [[-3, 0], [-3, -3], [0, -3], [0, 0]], [[off, 0], [off + 4 * Math.sin(slant), 4 * Math.cos(slant)]]] as Pt[][]).map((pts, i) => ({ id: i + 1, pts, closed: false })),
});

describe('whole app, twenty-seventh review', () => {
  it('moving a garden wall leaves the house wall on the other side alone', () => {
    const d = garden(0);
    for (const [s, dx, dz] of [[2, 0, -1], [2, 0, 1], [3.8, 0.5, 0.8], [2, -0.5, 0.6]]) {
      const e = dragWall(d, 3, s, dx, dz);
      expect(e.walls[0]).toBe(d.walls[0]); expect(e.walls[1]).toBe(d.walls[1]); expect(roofs(e)).toBe(1);
      expect(e.walls[2]).not.toBe(d.walls[2]);
    }
  });
  it('wherever it stands and however it is pulled, the room stays shut', () => {
    const rnd = mulberry(3), bad: string[] = [];
    for (const off of [0, 0.03, 0.2, 0.4, 0.6, 0.8, 1, 1.3]) for (const slant of [0, -0.9, 0.9]) for (let i = 0; i < 40; i++) {
      const a = rnd() * 2 * Math.PI, l = 0.3 + rnd() * 1.2, e = dragWall(garden(off, slant), 3, rnd() * 4, l * Math.cos(a), l * Math.sin(a)), p = e.walls[1].pts.at(-1)!;
      const q = nearestOnPath(e.walls[0].pts, false, p[0], p[1]);
      if (q.d > 0.06 || !roofs(e)) bad.push(`${off} ${slant} ${i}: ${q.d.toFixed(2)} m off`);
    }
    expect(bad).toEqual([]);
  }, 60_000);
  it('two walls that share only each other still move together', () => {
    const d: Doc = { ...emptyDoc(7), nextId: 3, walls: [{ id: 1, pts: [[0, 0], [4, 0]], closed: false }, { id: 2, pts: [[4, 0], [4, 4]], closed: false }] };
    const e = dragWall(d, 1, 2, 0, 1);
    expect(e.walls[0].pts).toEqual([[0, 1], [4, 1]]); expect(e.walls[1].pts[0]).toEqual([4, 1]);
  });
  it('a scene built step by step has exactly the roofs it has when loaded', () => {
    const { before, after } = JSON.parse(readFileSync(new URL('./data/order.json', import.meta.url), 'utf8')) as { before: Doc; after: Doc };
    const live = new World(), loaded = new World();
    live.setDoc(before); live.setDoc(after); loaded.setDoc(after);
    expect(outlines(live)).toBe(outlines(loaded)); expect(fingerprint(live)).toBe(fingerprint(loaded));
  });
});
