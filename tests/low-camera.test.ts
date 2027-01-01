// The real editor, driven with pointer events, with a camera but no browser.
import { PerspectiveCamera, Raycaster, Vector2, Vector3 } from 'three';
import { describe, expect, it, vi } from 'vitest';
import { Ground } from '../src/core/ground.ts';
import type { View } from '../src/render/view.ts';
import { mulberry, type P } from './helpers.ts';

let frames: (() => void)[] = [];
vi.stubGlobal('addEventListener', () => {});
vi.stubGlobal('requestAnimationFrame', (f: () => void) => frames.push(f));
const { Editor } = await import('../src/app/editor.ts');

type Spot = [number, number, number];
function app(from: Spot) {
  const on: Record<string, (e: unknown) => void> = {}, cam = new PerspectiveCamera(34, 1000 / 700, 0.5, 260), ray = new Raycaster();
  cam.position.set(...from); cam.lookAt(0, 0.8, 0); cam.updateMatrixWorld(); cam.updateProjectionMatrix();
  const rayAt = (x: number, y: number) => { ray.setFromCamera(new Vector2(x / 500 - 1, 1 - y / 350), cam); return ray.ray; };
  const view = {
    canvas: { addEventListener: (n: string, f: (e: unknown) => void) => { on[n] = f; }, setPointerCapture() {}, hasPointerCapture: () => false, releasePointerCapture() {} },
    sync(w: { takeNews(): unknown }) { w.takeNews(); }, rayAt, ground: new Ground(), settle() {}, onPlane: () => null, forward: () => cam.getWorldDirection(new Vector3()),
  } as unknown as View;
  const editor = new Editor(view, 7), at = ([x, z]: P): P => { const v = new Vector3(x, 0, z).project(cam); return [(v.x + 1) * 500, (1 - v.y) * 350]; };
  const ev = ([x, y]: P) => ({ pointerId: 1, clientX: Math.round(x), clientY: Math.round(y), button: 0, pointerType: 'mouse', isPrimary: true });
  /** Through these screen points, in steps of 7 pixels, with a slightly shaky hand. */
  const drag = (way: P[], r: () => number) => {
    const h = r() * 6, pts = way.slice(1).flatMap((b, i) => { const a = way[i], n = Math.max(1, Math.round(Math.hypot(b[0] - a[0], b[1] - a[1]) / 7)); return Array.from({ length: n + 1 }, (_, k): P => { const e = k && k < n ? 1.2 : 0; return [a[0] + ((b[0] - a[0]) * k) / n + e * Math.sin(k * 0.5 + h), a[1] + ((b[1] - a[1]) * k) / n + e * Math.cos(k * 0.4 + h)]; }); });
    on.pointerdown(ev(pts[0])); for (const p of pts.slice(1)) on.pointermove(ev(p)); on.pointerup(ev(pts.at(-1)!));
    for (const f of frames.splice(0)) f(); editor.finish();
  };
  return { editor, at, drag };
}
const LOW: Spot[] = [[-14, 5, 14], [0, 4, 20], [16, 5, 12]], USUAL: Spot[] = [[11, 13, 19]];
const near = (p: P, r: () => number, by = 7): P => [p[0] + (2 * r() - 1) * by, p[1] + (2 * r() - 1) * by];

describe('drawing with the camera low', () => {
  it('four strokes that look joined on the screen close a house', () => {
    const open: string[] = [];
    let n = 0;
    for (const cam of [...LOW, ...USUAL]) for (let s = 0; s < 75; s++) {
      const r = mulberry(s * 77 + 5), a = app(cam), w = 2.5 + 1.5 * r(), d = 2 + 1.5 * r(), K: P[] = [[-w, -d], [w, -d], [w, d], [-w, d]];
      let hidden = false;
      for (let i = 0; i < 4; i++) {
        const way = [near(a.at(K[i]), r), near(a.at(K[(i + 1) % 4]), r)];
        // Where another wall stands in front of a corner, nobody can aim at it.
        way.forEach((q, k) => { const h = a.editor.pick(...q), c = K[(i + k) % 4]; if (h && Math.hypot(h.x - c[0], h.z - c[1]) > 1) hidden = true; });
        a.drag(way, r);
      }
      if (hidden) continue;
      n++;
      if (!a.editor.world.roofs().length) open.push(`${cam} ${s}`);
    }
    expect(n).toBeGreaterThan(120);
    expect(open).toEqual([]);
  }, 60_000);
  it('a loop in one stroke closes when it looks closed', () => {
    const open: string[] = [];
    for (const cam of LOW) for (let s = 0; s < 60; s++) {
      const r = mulberry(s * 31 + 9), a = app(cam), w = 2 + 2 * r(), d = 2 + 2 * r(), K = ([[-w, -d], [w, -d], [w, d], [-w, d], [-w, -d]] as P[]).map(a.at);
      K[4] = near(K[0], r, 9); a.drag(K, r);
      if (!a.editor.world.roofs().length) open.push(`${cam} ${s}`);
    }
    expect(open).toEqual([]);
  }, 60_000);
  it('a wall drawn just behind another one stays there', () => {
    for (const cam of LOW) for (const gap of [1.1, 1.5, 2]) for (let s = 0; s < 10; s++) {
      const r = mulberry(s + 3), a = app(cam), away = cam[2] > 0 ? -gap : gap;
      a.drag([a.at([-3, 0]), a.at([3, 0])], r);
      // In front of it, where the ground can be seen.
      a.drag([a.at([-3, -away]), a.at([3, -away])], r);
      const [, b] = a.editor.doc.walls;
      for (const [, z] of b.pts) expect(Math.abs(z + away), `${cam} ${gap} ${s}`).toBeLessThan(0.45);
    }
  });
  it('a stroke that ends well away from a wall end is left alone', () => {
    const r = mulberry(1), a = app(LOW[1]);
    a.drag([a.at([-3, 0]), a.at([0, 0])], r); a.drag([a.at([1.5, 4]), a.at([1.5, 0])], r);
    expect(a.editor.doc.walls[1].pts.at(-1)![0]).toBeGreaterThan(1.3);
  });
});
