import { addWall, emptyDoc, type Doc } from '../src/core/doc.ts';
import { strokeToPath } from '../src/core/stroke.ts';
import { arc, line, mulberry, type P } from './helpers.ts';

/** 200 wall sections, many of them crossing or joining: a street grid, curves and houses. */
export function village(): Doc {
  let d = emptyDoc(42);
  const rnd = mulberry(1);
  const add = (s: P[]) => { const p = strokeToPath(s, d); if (p) d = addWall(d, p.pts, p.closed); };
  for (let i = 0; i < 10; i++) for (let j = 0; j < 5; j++) {
    const x = -25 + i * 5.4, z = -14 + j * 6;
    add(line(x, z, x + 4, z)); add(line(x + 4, z, x + 4, z + 3.5));
    if ((i + j) % 3 === 0) add(arc(x + 2, z + 3.5, 2, 0, Math.PI)); else add(line(x + 4, z + 3.5, x, z + 3.5));
    if (rnd() < 0.8) add(line(x, z + 3.5, x, z)); else add(line(x + 1, z - 1, x + 3, z + 4.5));
  }
  return d;
}
