// Where the time of an edit goes, for the first few (cold) runs.
import { addWall } from '../src/core/doc.ts';
import { strokeToPath } from '../src/core/stroke.ts';
import { World } from '../src/core/world.ts';
import { arc, line } from '../tests/helpers.ts';
import { village } from '../tests/village.ts';
const base = village(), w: any = new World(); w.setDoc(base);
const p0 = strokeToPath(line(-20, 0, -12, 5), base)!, p = strokeToPath(arc(0, 0, 3, 0, 6.28), base)!;
const d0 = addWall(base, p0.pts, p0.closed), d = addWall(base, p.pts, p.closed);
const time = (doc: any) => {
  const out: string[] = []; let t = performance.now();
  const lap = (n: string) => { const q = performance.now(); out.push(n + ' ' + (q - t).toFixed(1)); t = q; };
  w.begin(doc); lap('begin');
  const { low, high, tiles, ground } = w.todo; const nl = low.size, nh = high.size;
  for (const s of low) { low.delete(s); if (w.shape(s)) tiles.add(s.tile); } lap('low' + nl);
  for (const s of high) { high.delete(s); if (w.shape(s)) tiles.add(s.tile); } lap('high' + nh);
  const nt = tiles.size; for (const s of tiles) { w.mergeTile(s); tiles.delete(s); } lap('merge' + nt);
  const g = w.work(), upd = w.roofer.update; let rt = 0;
  w.roofer.update = function* (l: any) { const q = performance.now(); const r = yield* upd.call(this, l); rt = performance.now() - q; return r; };
  while (!g.next().done); w.roofer.update = upd; lap('rooms+roofs'); out.push('roofs ' + rt.toFixed(1)); void ground;
  return out.join('  ');
};
for (let i = 0; i < 4; i++) { time(d0); time(base); }
for (let i = 0; i < 5; i++) { console.log(time(d)); time(base); }
