import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { addWall, emptyDoc, type Doc } from '../src/core/doc.ts';
import type { Roof } from '../src/core/roof.ts';
import { World } from '../src/core/world.ts';
import { mulberry, type P } from './helpers.ts';

/** The roof seen from above, against the outline it should fill exactly, in square metres. */
function excess({ outline: o, surface: { v, i } }: Roof): number {
  let want = 0, got = 0;
  for (let a = 0; a < o.length; a += 2) { const b = (a + 2) % o.length; want += (o[a] * o[b + 1] - o[b] * o[a + 1]) / 2; }
  for (let k = 0; k < i.length; k += 3) {
    const [a, b, c] = [3 * i[k], 3 * i[k + 1], 3 * i[k + 2]];
    got += Math.max(0, ((v[b + 2] - v[a + 2]) * (v[c] - v[a]) - (v[b] - v[a]) * (v[c + 2] - v[a + 2])) / 2);
  }
  return Math.abs(got - Math.abs(want));
}
const w = new World(), worst = (d: Doc) => { w.setDoc(d); return Math.max(0, ...w.roofs().map(excess)); };

describe('whole app, twenty-sixth review', () => {
  it('no roof spans a notch between two wings', () => {
    const docs = JSON.parse(readFileSync(new URL('./data/notches.json', import.meta.url), 'utf8')) as Doc[];
    expect(docs).toHaveLength(2);
    for (const d of docs) expect(worst(d)).toBeLessThan(0.05);
  });
  it('nor in random heaps of overlapping shapes', () => {
    const bad: string[] = [];
    for (let s = 0; s < 1500; s++) {
      const r = mulberry(s + 4000);
      let d = emptyDoc(7);
      for (let k = 0; k < 3; k++) {
        const x = (r() - 0.5) * 6, z = (r() - 0.5) * 6, a = r() * 6.28, L = 2 + r() * 3, H = 2 + r() * 3, u = r() < 0.5, g = 0.5 + r();
        const c: P[] = u ? [[-L, -H], [L, -H], [L, H], [g, H], [g, 0], [-g, 0], [-g, H], [-L, H]] : [[-L, -H], [L, -H], [L, H], [-L, H]];
        d = addWall(d, c.map(([p, q]): P => [x + p * Math.cos(a) - q * Math.sin(a), z + p * Math.sin(a) + q * Math.cos(a)]), true);
      }
      const e = worst(d);
      if (e > 0.05) bad.push(`${s}: ${e.toFixed(2)}`);
    }
    expect(bad).toEqual([]);
  }, 300_000);
});
