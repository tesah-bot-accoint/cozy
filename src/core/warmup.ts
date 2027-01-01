import { addOpening, addWall, emptyDoc, type Doc, type Pt } from './doc.ts';
import { strokeToPath } from './stroke.ts';
import { World } from './world.ts';

/**
 * JavaScript runs slowly until the engine has seen the code work a few times. This rehearses on a
 * scratch scene nobody sees, one short step per call to next(), so that the first real edits are fast.
 */
export function* warmUp(): Generator<void> {
  const world = new World();
  let base: Doc = emptyDoc(1);
  const line = (ax: number, az: number, bx: number, bz: number): Pt[] => Array.from({ length: 30 }, (_, i) => [ax + ((bx - ax) * i) / 29, az + ((bz - az) * i) / 29]);
  const ring = (x: number, z: number, r: number): Pt[] => Array.from({ length: 50 }, (_, i) => [x + r * Math.cos(i / 7.8), z + r * Math.sin(i / 7.8)]);
  const add = (d: Doc, s: Pt[]) => { const p = strokeToPath(s, d); return p ? addWall(d, p.pts, p.closed) : d; };
  for (const x of [-6, 0]) for (const z of [-5, 1]) {
    for (const s of [line(x, z, x + 4, z), line(x + 4, z, x + 4, z + 3.5), line(x + 4, z + 3.5, x, z + 3.5), line(x, z + 3.5, x, z)]) base = add(base, s);
    world.begin(base);
    while (!world.run(4)) yield;
  }
  for (let i = 0; i < 12; i++) for (const d of [addOpening(base, 1 + i, 2, i % 2 ? 'door' : 'window'), base]) {
    world.begin(d);
    while (!world.run(4)) yield;
  }
  for (let i = 0; i < 36; i++) {
    const a = i * 0.7;
    for (const d of [add(base, i % 3 ? ring(Math.cos(a) * 2, Math.sin(a) * 2, 2 + (i % 4) * 0.5) : line(-7 * Math.cos(a), -7 * Math.sin(a), 7 * Math.cos(a), 7 * Math.sin(a))), base]) {
      world.begin(d);
      while (!world.run(4)) yield;
    }
  }
}
