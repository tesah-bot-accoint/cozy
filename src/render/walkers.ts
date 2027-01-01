// Animals and people as painted wooden figures. They have no joints: they hop and waddle along, as if a child moved them.
import * as THREE from 'three';
import type { Thing } from '../core/doc.ts';
import { hash } from '../core/rng.ts';
import { LOOKS, shapeOf, WALKERS } from '../core/things.ts';
import { pose, reroute, strolling, type Stroll } from '../core/walkers.ts';
import type { World } from '../core/world.ts';
import { lifted } from './lift.ts';
import { spotTexture } from './evening.ts';
import { CHILD, MODELS } from './figures.ts';

/** How it moves: height of a hop, hops per metre, and how far it rocks from side to side. */
const GAIT: Record<string, [number, number, number]> = { cat: [0.035, 2.6, 0.05], dog: [0.05, 2.2, 0.06], hen: [0.03, 4, 0.13], sheep: [0.035, 2, 0.06], rabbit: [0.15, 1.8, 0], person: [0.045, 2, 0.085] };

const paint = lifted(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6 }), 'whole');
// Their shadows are soft spots that come along. Real ones would mean working out all shadows anew for every step.
const shade = lifted(new THREE.MeshBasicMaterial({ color: '#25304a', alphaMap: spotTexture(), transparent: true, opacity: 0.5, depthWrite: false }));
const disc = new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2);

/** Time as the walkers know it. `still`: everyone stays at home, for those who asked for less motion. */
export const stroll = { now: 0, still: false };
interface Walker { t: Thing; walk: Stroll; mesh: THREE.InstancedMesh; i: number; size: number }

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
      const route = world.route(t), was = old.get(t.id), same = was && was.t.x === t.x && was.t.z === t.z && was.t.kind === t.kind;
      const form = shapeOf(t), size = t.kind === 'person' && form >= LOOKS ? CHILD : 0.92 + 0.16 * hash(t.id, 96);
      const walk = same ? reroute(t, was.walk, route, stroll.now, world.clearHome(t, this.at(was))) : { route, since: stroll.now, back: null };
      const w: Walker = { t, walk, mesh: null!, i: 0, size };
      this.all.set(t.id, w);
      const list = MODELS[t.kind], shape = list[form % list.length], q = sets.get(shape);
      if (q) q.push(w); else sets.set(shape, [w]);
    }
    const add = (g: THREE.BufferGeometry, m: THREE.Material, n: number) => { const o = new THREE.InstancedMesh(g, m, n); o.instanceMatrix.setUsage(THREE.DynamicDrawUsage); o.frustumCulled = false; o.receiveShadow = true; this.parent.add(o); this.shown.push(o); return o; };
    for (const [shape, list] of sets) { const mesh = add(shape, paint, list.length); list.forEach((w, i) => { w.mesh = mesh; w.i = i; }); }
    if (this.all.size) this.spots = add(disc, shade, this.all.size);
    this.step();
  }

  private at(w: Walker) { return stroll.still ? { ...pose(w.t, w.walk.route, 0), size: 1 } : strolling(w.t, w.walk, stroll.now); }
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
      w.mesh.setMatrixAt(w.i, m.compose(v.set(p.x, y + 0.012, p.z), q.setFromEuler(e), s.setScalar(Math.max(0.001, w.size * p.size)))); w.mesh.instanceMatrix.needsUpdate = true;
      const wide = (w.t.kind === 'person' ? 0.42 : w.t.kind === 'sheep' ? 0.52 : 0.36) * w.size * Math.max(0.001, p.size) * (1 - y * 1.5);
      this.spots!.setMatrixAt(n++, m.makeScale(wide, 1, wide).setPosition(p.x, 0.07, p.z)); this.spots!.instanceMatrix.needsUpdate = true;
    }
  }
}
