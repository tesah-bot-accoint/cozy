import { describe, expect, it } from 'vitest';
import { addWall, emptyDoc, type Doc } from '../src/core/doc.ts';
import { wallLength } from '../src/core/openings.ts';
import { dragWall } from '../src/core/move.ts';
import { strokeToPath } from '../src/core/stroke.ts';
import { line, mulberry } from './helpers.ts';

describe('whole app, twenty-first review', () => {
  it('a pull that moves nothing is no change', () => {
    const rim = addWall(emptyDoc(7), [[38, 0], [30, 0]], false);
    expect(dragWall(rim, 1, 0, 3, 0)).toBe(rim);
    const rnd = mulberry(21), bad: string[] = [];
    for (let k = 0; k < 1500; k++) {
      let d: Doc = emptyDoc(1);
      for (let i = 0; i < 3; i++) { const p = strokeToPath(line(...[0, 0, 0, 0].map(() => (rnd() - 0.5) * 80) as [number, number, number, number]), d); if (p) d = addWall(d, p.pts, p.closed); }
      for (const w of d.walls) for (const s of [0, rnd() * wallLength(w), wallLength(w)]) {
        const e = dragWall(d, w.id, s, (rnd() - 0.5) * 3, (rnd() - 0.5) * 3);
        if (e !== d && JSON.stringify(e) === JSON.stringify(d)) bad.push(`${k}/${w.id}`);
      }
    }
    expect(bad).toEqual([]);
  }, 60_000);
});
