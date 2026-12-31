// node scripts/stages.ts : time per stage of the heaviest edits, then where that time is spent.
import { Session } from 'node:inspector';
import { addOpening, addWall, emptyDoc, type Doc } from '../src/core/doc.ts';
import { strokeToPath } from '../src/core/stroke.ts';
import { World } from '../src/core/world.ts';
import { warmUp } from '../src/core/warmup.ts';
import { arc, line, mulberry, scribble, type P } from '../tests/helpers.ts';
import { village } from '../tests/village.ts';

const add = (d: Doc, s: P[]) => { const p = strokeToPath(s, d); return p ? addWall(d, p.pts, p.closed) : d; };
for (const _ of warmUp());
let terrace = emptyDoc(4), dense = emptyDoc(4);
for (let i = 0; i < 10; i++) for (let j = 0; j < 5; j++) { const x = -25 + i * 5, z = -11.25 + j * 4.5; for (const s of [line(x, z, x + 4, z), line(x + 4, z, x + 4, z + 3.5), line(x + 4, z + 3.5, x, z + 3.5), line(x, z + 3.5, x, z)]) dense = add(dense, s); }
for (let i = 0; i <= 10; i++) for (let j = 0; j < 10; j++) for (const s of [line(-15 + i * 3, -15 + j * 3, -15 + i * 3, -12 + j * 3), line(-15 + j * 3, -15 + i * 3, -12 + j * 3, -15 + i * 3)]) if (terrace.walls.length < 200) terrace = add(terrace, s);
const rnd = mulberry(3), wild = Array.from({ length: 5 }, () => scribble(rnd, 40, 60));
let some = village();
for (const w of some.walls) if (w.id % 3 === 0) some = addOpening(some, w.id, 1.5, w.id % 2 ? 'door' : 'window');
const jobs: [string, Doc, P[]][] = [['terrace circle', terrace, arc(0, 0, 2.5, 0, 6.283)], ['dense circle', dense, arc(0, 0, 2.5, 0, 6.283)], ['village circle', village(), arc(5.4, -3, 3, 0, 6.283)], ['openings circle', some, arc(5.4, -3, 3, 0, 6.283)], ['village scribble', village(), wild[4]]];
const s = new Session(); s.connect(); s.post('Profiler.enable'); s.post('Profiler.setSamplingInterval', { interval: 200 }); s.post('Profiler.start');
for (const [name, base, stroke] of jobs) {
  const w = new World() as any, e = add(base, stroke);
  w.setDoc(base);
  const best: Record<string, number> = {}, n: Record<string, number> = {};
  let total = Infinity;
  for (let r = 0; r < 30; r++) {
    const T: Record<string, number> = {}, q = w.todo, t0 = performance.now();
    w.begin(e); T.begin = performance.now() - t0;
    for (const k in n) n[k] = 0;
    for (const job = w.work(); ;) {
      const k = q.low.size ? 'low' : q.high.size ? 'high' : q.tiles.size ? 'tiles' : q.ground.size ? 'rooms' : q.roofs ? 'roofs' : q.plants.size ? 'plants' : 'ivy', t = performance.now(), done = job.next().done;
      T[k] = (T[k] ?? 0) + performance.now() - t; n[k] = (n[k] ?? 0) + 1;
      if (done) break;
    }
    total = Math.min(total, performance.now() - t0);
    for (const k in T) best[k] = Math.min(best[k] ?? Infinity, T[k]);
    w.setDoc(base);
  }
  console.log(name, total.toFixed(1), '|', Object.entries(best).map(([k, v]) => `${k} ${v.toFixed(1)}${n[k] ? `/${n[k]}` : ''}`).join(', '));
}
s.post('Profiler.stop', (_, r) => {
  const p = r.profile, self = new Map<number, number>(), sum = new Map<string, number>();
  p.samples!.forEach((id, i) => self.set(id, (self.get(id) ?? 0) + p.timeDeltas![i]));
  for (const n of p.nodes) { const k = `${n.callFrame.functionName} ${n.callFrame.url.split('/').pop()}:${n.callFrame.lineNumber + 1}`; sum.set(k, (sum.get(k) ?? 0) + (self.get(n.id) ?? 0)); }
  const all = [...sum.values()].reduce((a, b) => a + b, 0);
  console.log([...sum].sort((a, b) => b[1] - a[1]).slice(0, 22).map(([k, v]) => `${((100 * v) / all).toFixed(1)}% ${k}`).join('\n'));
});
