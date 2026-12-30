// Take pictures of a scene for a human to look at: node scripts/shot.mjs out-prefix scene.json
// scene.json: { strokes: [[[x,z],...]], clicks: [[x,y,z]], views: [[[fx,fy,fz],[ax,ay,az]]] }. Needs `npx vite --port 4555`.
import { chromium } from '@playwright/test';
import { existsSync, readFileSync } from 'node:fs';
const [out, file] = process.argv.slice(2), scene = JSON.parse(readFileSync(file, 'utf8')), local = '/opt/pw-browsers/chromium';
const b = await chromium.launch({ executablePath: existsSync(local) ? local : undefined, args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const p = await b.newPage({ viewport: { width: 1000, height: 680 }, reducedMotion: 'reduce' });
p.on('console', (m) => m.type() === 'error' && console.log(m.text())); p.on('pageerror', (e) => console.log(String(e)));
await p.goto('http://localhost:4555/'); await p.waitForFunction(() => !!window.cozy);
await p.evaluate(async (scene) => {
  const { editor } = window.cozy, S = await import('/src/core/stroke.ts'), D = await import('/src/core/doc.ts');
  let d = editor.doc;
  for (const s of scene.strokes) {
    const dense = s.slice(1).flatMap((q, i) => Array.from({ length: 20 }, (_, k) => [s[i][0] + ((q[0] - s[i][0]) * k) / 20, s[i][1] + ((q[1] - s[i][1]) * k) / 20])).concat([s.at(-1)]);
    const w = S.strokeToPath(dense, d); if (w) d = D.addWall(d, w.pts, w.closed);
  }
  if (scene.openings) for (const [x, z, kind] of scene.openings) { editor.commit(d); editor.finish(); const n = editor.world.nearestWall(x, z, 1); d = D.addOpening(d, n.wall.id, n.s, kind) ?? d; }
  editor.commit(d); editor.finish();
}, scene);
for (const [i, [f, a]] of scene.views.entries()) {
  await p.evaluate(([f, a]) => { const v = window.cozy.view; v.camera.position.set(...f); v.controls.target.set(...a); v.controls.update(); v.redraw(); return new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))); }, [f, a]);
  await p.screenshot({ path: `${out}${i}.png` });
}
await b.close();
