// Animals and people as painted wooden figures. They have no joints: they hop and waddle along, as if a child moved them.
import * as THREE from 'three';
import type { Thing } from '../core/doc.ts';
import { hash } from '../core/rng.ts';
import { WALKERS } from '../core/things.ts';
import { pose, type Pose, type Route } from '../core/walkers.ts';
import type { World } from '../core/world.ts';
import { spotTexture } from './evening.ts';
import { parts, type Part } from './shapes.ts';

const ball = (x: number, y = x, z = x, n = 12) => new THREE.SphereGeometry(1, n, Math.ceil(n * 0.7)).scale(x, y, z);
const peg = (top: number, foot: number, h: number, n = 12) => new THREE.CylinderGeometry(top, foot, h, n);
const cone = (r: number, h: number, n = 10) => new THREE.ConeGeometry(r, h, n);
const INK = '#2e2a38';
const both = (f: (s: number) => Part): Part[] => [f(-1), f(1)];
const eyes = (x: number, y: number, z: number, r = 0.018): Part[] => both((s) => [ball(r, r, r, 6), INK, s * x, y, z]);
const legs = (x: number, z: number, h: number, r: number, color: string): Part[] => [-1, 1].flatMap((a) => both((s) => [peg(r, r * 0.9, h, 8), color, s * x, h / 2, a * z]));

const cat = (fur: string, mark: string) => parts([
  ...legs(0.07, 0.13, 0.14, 0.032, mark), [ball(0.115, 0.12, 0.22), fur, 0, 0.22, 0], [ball(0.07, 0.085, 0.06), mark, 0, 0.21, 0.17],
  [ball(0.115, 0.1, 0.1), fur, 0, 0.37, 0.2], ...both((s): Part => [cone(0.042, 0.09, 6), fur, s * 0.065, 0.465, 0.19, [0, 0, -s * 0.2]]), [ball(0.045, 0.03, 0.03), mark, 0, 0.345, 0.285], [ball(0.013, 0.01, 0.01, 6), '#d98a8f', 0, 0.36, 0.315], ...eyes(0.045, 0.39, 0.288),
  [peg(0.022, 0.03, 0.3, 8), fur, 0, 0.36, -0.25, [-0.45, 0, 0]], [ball(0.032), mark, 0, 0.5, -0.32]]);
const dog = (fur: string, mark: string, collar: string) => parts([
  ...legs(0.09, 0.17, 0.2, 0.04, mark), [ball(0.14, 0.14, 0.28), fur, 0, 0.3, 0], [peg(0.085, 0.1, 0.16), fur, 0, 0.42, 0.22, [0.5, 0, 0]], [peg(0.097, 0.1, 0.035), collar, 0, 0.44, 0.235, [0.5, 0, 0]],
  [ball(0.125, 0.12, 0.13), fur, 0, 0.55, 0.28], [ball(0.07, 0.058, 0.1), mark, 0, 0.515, 0.4], [ball(0.028, 0.022, 0.02, 8), INK, 0, 0.535, 0.492], ...eyes(0.055, 0.585, 0.385, 0.019),
  ...both((s): Part => [ball(0.035, 0.1, 0.06), mark, s * 0.125, 0.53, 0.25, [0, 0, s * 0.25]]), [peg(0.02, 0.035, 0.22, 8), mark, 0, 0.44, -0.3, [-0.6, 0, 0]]]);
const hen = (fur: string, mark: string) => parts([
  ...both((s): Part => [peg(0.012, 0.012, 0.12, 6), '#dd9a3f', s * 0.045, 0.06, 0]), ...both((s): Part => [ball(0.035, 0.01, 0.05, 6), '#dd9a3f', s * 0.045, 0.01, 0.02]),
  [ball(0.13, 0.125, 0.17), fur, 0, 0.22, 0], ...both((s): Part => [ball(0.035, 0.075, 0.11), mark, s * 0.115, 0.23, -0.01, [0.2, 0, 0]]), [cone(0.09, 0.2, 8), mark, 0, 0.32, -0.16, [-0.75, 0, 0]],
  [ball(0.07, 0.1, 0.07), fur, 0, 0.35, 0.12], [ball(0.066), fur, 0, 0.42, 0.13], [cone(0.022, 0.06, 6), '#e9a944', 0, 0.41, 0.215, [Math.PI / 2, 0, 0]], ...[0, 1, 2].map((i): Part => [ball(0.018, 0.028, 0.02, 6), '#cf4a42', 0, 0.488 - i * i * 0.006, 0.155 - i * 0.03]), [ball(0.014, 0.028, 0.014, 6), '#cf4a42', 0, 0.365, 0.2], ...eyes(0.05, 0.435, 0.165, 0.012)]);
const sheep = (wool: string, face: string) => parts([
  ...legs(0.13, 0.17, 0.24, 0.04, face), [ball(0.24, 0.22, 0.31), wool, 0, 0.44, 0],
  ...Array.from({ length: 16 }, (_, i): Part => { const v = 1 - (1.7 * (i + 0.5)) / 16, a = i * 2.4, s = Math.sqrt(1 - v * v); return [ball(0.1, 0.095, 0.1, 8), wool, Math.cos(a) * s * 0.2, 0.45 + v * 0.19, Math.sin(a) * s * 0.27]; }),
  [ball(0.1, 0.13, 0.1), face, 0, 0.6, 0.34, [0.5, 0, 0]], [ball(0.115, 0.075, 0.09), wool, 0, 0.71, 0.3], ...both((s): Part => [ball(0.065, 0.025, 0.035), face, s * 0.13, 0.64, 0.3, [0, 0, -s * 0.35]]), ...both((s): Part => [ball(0.022, 0.022, 0.016, 6), '#f4ece2', s * 0.055, 0.63, 0.415]), ...eyes(0.055, 0.63, 0.43, 0.011)]);
const rabbit = (fur: string, mark: string) => parts([
  [ball(0.12, 0.12, 0.16), fur, 0, 0.14, -0.02], ...both((s): Part => [ball(0.05, 0.07, 0.09), fur, s * 0.09, 0.08, -0.07]), ...both((s): Part => [ball(0.03, 0.025, 0.06), mark, s * 0.05, 0.025, 0.12]), [ball(0.055), mark, 0, 0.14, -0.18],
  [ball(0.085, 0.08, 0.085), fur, 0, 0.27, 0.1], ...both((s): Part => [ball(0.024, 0.1, 0.016), fur, s * 0.038, 0.4, 0.07, [-0.15, 0, -s * 0.16]]), ...both((s): Part => [ball(0.013, 0.075, 0.01), '#e5aaa8', s * 0.039, 0.4, 0.083, [-0.15, 0, -s * 0.16]]), [ball(0.012, 0.01, 0.01, 6), '#d98a8f', 0, 0.275, 0.187], ...eyes(0.05, 0.3, 0.163, 0.015)]);

interface Look { skin: string; hair: string; coat: string; trim: string; top: 'short' | 'bun' | 'hat' | 'long' | 'curls' | 'scarf'; skirt: boolean }
const person = ({ skin, hair, coat, trim, top, skirt }: Look) => {
  const head = 1.13, list: Part[] = [
    ...both((s): Part => [ball(0.07, 0.05, 0.11, 8), '#4a3b3d', s * 0.085, 0.05, 0.03]), ...both((s): Part => [peg(0.055, 0.055, 0.3, 8), skirt ? skin : '#55607c', s * 0.08, 0.2, 0]),
    [peg(0.135, skirt ? 0.26 : 0.185, 0.66), coat, 0, 0.62, 0], [ball(0.137, 0.08, 0.137), coat, 0, 0.94, 0], [peg(skirt ? 0.263 : 0.19, skirt ? 0.268 : 0.192, 0.05), trim, 0, 0.31, 0],
    ...both((s): Part => [new THREE.CapsuleGeometry(0.048, 0.34, 3, 8), coat, s * 0.195, 0.72, 0.01, [0, 0, s * 0.22]]), ...both((s): Part => [ball(0.045), skin, s * 0.245, 0.51, 0.01]),
    [peg(0.1, 0.11, 0.06), trim, 0, 0.99, 0], [ball(0.165, 0.17, 0.16, 16), skin, 0, head, 0], ...eyes(0.06, head + 0.015, 0.149, 0.02), [ball(0.02, 0.017, 0.02, 6), skin, 0, head - 0.03, 0.163], ...both((s): Part => [ball(0.026, 0.015, 0.008, 6), '#e39a8c', s * 0.095, head - 0.04, 0.128]),
  ];
  const cap = (y: number): Part => [new THREE.SphereGeometry(0.182, 14, 8, 0, 2 * Math.PI, 0, 1.7), hair, 0, y, -0.02, [-0.35, 0, 0]];
  list.push(cap(head + 0.02));
  if (top === 'bun') list.push([ball(0.075), hair, 0, head + 0.21, -0.05]);
  if (top === 'long') list.push([ball(0.16, 0.2, 0.08), hair, 0, head - 0.1, -0.11]);
  if (top === 'curls') for (let i = 0; i < 9; i++) list.push([ball(0.07, 0.07, 0.07, 8), hair, Math.cos(i * 0.7) * 0.13, head + 0.1 + 0.05 * (i % 2), Math.sin(i * 0.7) * 0.13 - 0.03]);
  if (top === 'hat') list.push([peg(0.27, 0.27, 0.025, 16), '#d9b777', 0, head + 0.1, -0.01, [-0.08, 0, 0]], [peg(0.12, 0.155, 0.14, 14), '#d9b777', 0, head + 0.18, -0.015, [-0.08, 0, 0]], [peg(0.157, 0.16, 0.035, 14), trim, 0, head + 0.13, -0.012, [-0.08, 0, 0]]);
  if (top === 'scarf') list.push([ball(0.185, 0.15, 0.17), trim, 0, head + 0.06, -0.035], [ball(0.05, 0.03, 0.03), trim, 0, head - 0.165, 0.12]);
  return parts(list);
};
const MODELS: Record<string, THREE.BufferGeometry[]> = {
  cat: [cat('#d99a5b', '#f3e3cd'), cat('#6b6675', '#dcd6d8'), cat('#efe4d6', '#a98567')],
  dog: [dog('#b98658', '#7c5540', '#4b87a0'), dog('#ece1d1', '#8a6a55', '#c8574d'), dog('#5c5158', '#cba27a', '#e0a94b')],
  hen: [hen('#f3ead9', '#dccbb2'), hen('#b9693f', '#7d4634'), hen('#8f8790', '#5f5a68')],
  sheep: [sheep('#f6eee1', '#5b4c50'), sheep('#ece2d2', '#cbb09a'), sheep('#a18d80', '#463d42')],
  rabbit: [rabbit('#b49a80', '#f3eade'), rabbit('#f1e9de', '#ffffff'), rabbit('#867e88', '#e6e0e0')],
  person: [
    person({ skin: '#f0c9a4', hair: '#8a5436', coat: '#4f8a83', trim: '#f0cf8a', top: 'bun', skirt: true }),
    person({ skin: '#a86f4c', hair: '#2f2530', coat: '#d98b4a', trim: '#5d5a8c', top: 'curls', skirt: false }),
    person({ skin: '#e6b48d', hair: '#3c2f35', coat: '#b65a55', trim: '#f2e3cb', top: 'short', skirt: false }),
    person({ skin: '#7d4f3a', hair: '#241d28', coat: '#7466ab', trim: '#f0b65c', top: 'scarf', skirt: true }),
    person({ skin: '#f4d3b4', hair: '#d9a552', coat: '#6c8f57', trim: '#c9584d', top: 'hat', skirt: false }),
    person({ skin: '#d49d72', hair: '#5a3528', coat: '#5f86b3', trim: '#f3d9dc', top: 'long', skirt: true }),
  ],
};
/** How it moves: height of a hop, hops per metre, and how far it rocks from side to side. */
const GAIT: Record<string, [number, number, number]> = { cat: [0.035, 2.6, 0.05], dog: [0.05, 2.2, 0.06], hen: [0.03, 4, 0.13], sheep: [0.035, 2, 0.06], rabbit: [0.15, 1.8, 0], person: [0.045, 2, 0.085] };

const paint = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6 });
// Their shadows are soft spots that come along. Real ones would mean working out all shadows anew for every step.
const shade = new THREE.MeshBasicMaterial({ color: '#25304a', alphaMap: spotTexture(), transparent: true, opacity: 0.5, depthWrite: false });
const disc = new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2);

/** Time as the walkers know it. `still`: everyone stays at home, for those who asked for less motion. */
export const stroll = { now: 0, still: false };
/** Seconds to drift over when a new wall or neighbour changes someone's walk. */
const DRIFT = 0.8;

interface Walker { t: Thing; since: number; route: Route; sign: string; /** Where it was drawn when its walk changed, compared to where it should have been. */ dx: number; dz: number; changed: number; mesh: THREE.InstancedMesh; i: number; size: number }

export class WalkerLayer {
  private all = new Map<number, Walker>();
  private shown: THREE.InstancedMesh[] = [];
  private spots: THREE.InstancedMesh | null = null;
  constructor(private parent: THREE.Group) {}
  get moving() { return this.all.size > 0 && !stroll.still; }

  show(world: World) {
    for (const m of this.shown) { this.parent.remove(m); m.dispose(); }
    this.shown = []; this.spots = null;
    const old = this.all, sets = new Map<THREE.BufferGeometry, Walker[]>();
    this.all = new Map();
    for (const t of world.things()) {
      if (!WALKERS.includes(t.kind)) continue;
      const route = world.route(t), sign = JSON.stringify(route), was = old.get(t.id), same = was && was.t.x === t.x && was.t.z === t.z && was.t.kind === t.kind;
      const size = t.kind === 'person' && hash(t.id, 95) < 0.35 ? 0.72 : 0.92 + 0.16 * hash(t.id, 96);
      const w: Walker = { t, since: same ? was.since : stroll.now, route, sign, dx: 0, dz: 0, changed: -99, mesh: null!, i: 0, size };
      if (same) {
        const { x, z } = this.at(was), p = this.at(w);
        if (was.sign !== sign && Math.hypot(x - p.x, z - p.z) > 0.01) { w.dx = x - p.x; w.dz = z - p.z; w.changed = stroll.now; }
        else if (was.sign === sign) { w.dx = was.dx; w.dz = was.dz; w.changed = was.changed; }
      }
      this.all.set(t.id, w);
      const list = MODELS[t.kind], shape = list[Math.floor(hash(t.id, 94) * list.length)], q = sets.get(shape);
      if (q) q.push(w); else sets.set(shape, [w]);
    }
    const add = (g: THREE.BufferGeometry, m: THREE.Material, n: number) => { const o = new THREE.InstancedMesh(g, m, n); o.instanceMatrix.setUsage(THREE.DynamicDrawUsage); o.frustumCulled = false; o.receiveShadow = true; this.parent.add(o); this.shown.push(o); return o; };
    for (const [shape, list] of sets) { const mesh = add(shape, paint, list.length); list.forEach((w, i) => { w.mesh = mesh; w.i = i; }); }
    if (this.all.size) this.spots = add(disc, shade, this.all.size);
    this.step();
  }

  private at(w: Walker): Pose {
    const p = pose(w.t, w.route, stroll.still ? 0 : stroll.now - w.since), left = 1 - (stroll.now - w.changed) / DRIFT;
    if (left > 0) { p.x += w.dx * left * left; p.z += w.dz * left * left; }
    return p;
  }
  /** Where someone is right now. */
  where(t: Thing): { x: number; z: number } { const w = this.all.get(t.id); return w ? this.at(w) : t; }

  /** Put everyone where they are at this moment. */
  step() {
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(0, 0, 0, 'YXZ'), v = new THREE.Vector3(), s = new THREE.Vector3();
    let n = 0;
    for (const w of this.all.values()) {
      const p = this.at(w), [hop, often, rock] = GAIT[w.t.kind], beat = p.way * often * Math.PI, on = Math.min(1, p.going * 2), own = hash(w.t.id, 97) * 50, t = stroll.now + own;
      const y = Math.abs(Math.sin(beat)) * hop * on;
      // Standing about: look around now and then; a hen pecks.
      const idle = stroll.still ? 0 : 1 - on, glance = Math.sin(t * 0.7) * Math.max(0, Math.sin(t * 0.23)) * 0.3 * idle, nod = w.t.kind === 'hen' ? Math.max(0, Math.sin(t * 1.3)) ** 6 * Math.abs(Math.sin(t * 6)) * 0.75 * idle : Math.sin(beat * 2) * 0.03 * on;
      e.set(nod, p.turn + glance, Math.sin(beat) * rock * on);
      w.mesh.setMatrixAt(w.i, m.compose(v.set(p.x, y + 0.012, p.z), q.setFromEuler(e), s.setScalar(w.size))); w.mesh.instanceMatrix.needsUpdate = true;
      const wide = (w.t.kind === 'person' ? 0.42 : w.t.kind === 'sheep' ? 0.52 : 0.36) * w.size * (1 - y * 1.5);
      this.spots!.setMatrixAt(n++, m.makeScale(wide, 1, wide).setPosition(p.x, 0.07, p.z)); this.spots!.instanceMatrix.needsUpdate = true;
    }
  }
}
