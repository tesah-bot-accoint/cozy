// node --cpu-prof friendly: repeats a few heavy edits on the 200-section village.
import { addWall } from '../src/core/doc.ts';
import { strokeToPath } from '../src/core/stroke.ts';
import { World } from '../src/core/world.ts';
import { arc, line } from '../tests/helpers.ts';
import { village } from '../tests/village.ts';
const base = village(), w = new World();
let t = performance.now(); w.setDoc(base); console.log('full build', (performance.now() - t).toFixed(0), 'ms', w.stones().length, 'stones');
for (const s of [arc(0, 0, 3, 0, 6.28), line(-3, -12, 4, 10)]) {
  const p = strokeToPath(s, base)!, d = addWall(base, p.pts, p.closed), ts: string[] = [];
  for (let i = 0; i < 60; i++) { t = performance.now(); w.setDoc(d); ts.push((performance.now() - t).toFixed(1)); w.setDoc(base); }
  console.log(ts.join(' '));
}
