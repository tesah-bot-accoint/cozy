import * as THREE from 'three';
import type { Thing, ThingKind } from '../core/doc.ts';
import { hash } from '../core/rng.ts';
import { LOOKS, POTTED, shapeOf } from '../core/things.ts';
import type { World } from '../core/world.ts';
import { eachGroup, forget, groupOf, lampGlass, nightOnly, shine, spotTexture } from './evening.ts';
import { pot, POT_H, SHAPES } from './greens.ts';
import { CHILD, MODELS } from './figures.ts';
import { facets, parts } from './shapes.ts';
import { lifted, onGround } from './lift.ts';

const IRON = '#3d4a55', BRASS = '#c79a52';
const tube = (top: number, foot: number, h: number, n: number) => facets(new THREE.CylinderGeometry(top, foot, h, n));
const lamp = parts([
  [tube(0.13, 0.17, 0.1, 8), IRON, 0, 0.05], [tube(0.07, 0.11, 0.16, 8), IRON, 0, 0.18],
  [tube(0.032, 0.04, 1.3, 8), IRON, 0, 0.9], [tube(0.06, 0.06, 0.05, 8), BRASS, 0, 0.95], [tube(0.11, 0.05, 0.08, 6), IRON, 0, 1.55],
  ...Array.from({ length: 6 }, (_, i): [THREE.BufferGeometry, string, number, number, number, [number, number, number]] => { const a = (i * Math.PI) / 3; return [new THREE.BoxGeometry(0.018, 0.3, 0.018), IRON, Math.sin(a) * 0.128, 1.73, Math.cos(a) * 0.128, [0, a, 0]]; }),
  [tube(0.03, 0.18, 0.13, 6), IRON, 0, 1.94], [facets(new THREE.SphereGeometry(0.035, 8, 6)), BRASS, 0, 2.02],
]);
const lantern = tube(0.13, 0.1, 0.28, 6).translate(0, 1.73, 0);

const painted = lifted(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.75 }), 'rooted');
const isGreen = (k: string): k is keyof typeof SHAPES => k in SHAPES;
interface Model { body: THREE.BufferGeometry; glass?: [THREE.BufferGeometry, THREE.Material] }
const lampGlow = lampGlass('#ffe0a0', '#ffb45a', 0.5, 2.4).map((m) => lifted(m, 'rooted'));
/** Each group of lamps has glass of its own, because they do not all come on together. */
const LAMPS: Model[] = eachGroup((g) => ({ body: lamp, glass: [lantern, lampGlow[g]] }));
const POT: Model = { body: pot };
const greens = new Map(Object.values(SHAPES).flat().map((g) => [g, { body: g } as Model]));

// Light is painted on: a warm pool on the ground and a halo. Real lights would make a street of lamps slow.
const spot = spotTexture();
const REACH = 3.5, RAYS = 120, RINGS = 7;
/** The lit ground around each lamp, as far as the walls let the light go. */
function pools(lamps: readonly Thing[], world: World): THREE.BufferGeometry {
  const pos: number[] = [], uv: number[] = [];
  for (const { x, z } of lamps) {
    const walls = world.wallsNear(x, z, REACH), rim: [number, number][] = [];
    for (let k = 0; k <= RAYS; k++) {
      const a = (k / RAYS) * 2 * Math.PI, dx = Math.cos(a) * REACH, dz = Math.sin(a) * REACH;
      let far = 1;
      for (const { ax, az, bx, bz } of walls) {
        const ex = bx - ax, ez = bz - az, n = dx * ez - dz * ex;
        if (Math.abs(n) < 1e-9) continue;
        const t = ((ax - x) * ez - (az - z) * ex) / n, s = ((ax - x) * dz - (az - z) * dx) / n;
        if (t > 0 && t < far && s >= 0 && s <= 1) far = t;
      }
      rim.push([dx * far, dz * far]);
      // In rings, so that it bends with the ground.
      if (k) for (let r = 0; r < RINGS; r++) { const [a, b] = [r / RINGS, (r + 1) / RINGS], [u, v] = [rim[k], rim[k - 1]], at = (w: [number, number], s: number): [number, number] => [w[0] * s, w[1] * s];
        for (const [p, q] of r ? [at(u, a), at(u, b), at(v, b), at(u, a), at(v, b), at(v, a)] : [[0, 0], at(u, b), at(v, b)]) { pos.push(x + p, 0.075, z + q); uv.push(0.5 + p / (2 * REACH), 0.5 + q / (2 * REACH)); } }
    }
  }
  return new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)).setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
}
const poolMat = shine(() => lifted(new THREE.MeshBasicMaterial({ map: spot, color: '#744a1e', blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, fog: false })));
const haloMat = shine(() => lifted(new THREE.PointsMaterial({ map: spot, color: '#b8732e', size: 2.1, sizeAttenuation: true, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, fog: false })));

/** The shape to show for a choice. */
export const pictureOf = (kind: ThingKind, form: number): { shape: THREE.BufferGeometry; size: number } => ({ shape: isGreen(kind) ? SHAPES[kind][form] : MODELS[kind][form % MODELS[kind].length], size: kind === 'person' && form >= LOOKS ? CHILD : 1 });
export class ThingLayer {
  private shown: THREE.Object3D[] = [];
  constructor(private parent: THREE.Group) {}

  show(world: World) {
    for (const o of this.shown) { this.parent.remove(o); forget(o); if (o instanceof THREE.InstancedMesh) o.dispose(); else if (o instanceof THREE.Points || o instanceof THREE.Mesh) o.geometry.dispose(); }
    this.shown = [];
    // Sort by model: each is drawn in one go, however many there are.
    const sets = new Map<Model, { t: Thing; size: number; y: number }[]>();
    const sort = (m: Model, t: Thing, size = 1, y = 0) => { const q = sets.get(m); if (q) q.push({ t, size, y }); else sets.set(m, [{ t, size, y }]); };
    for (const t of world.things()) {
      if (t.kind === 'lamp') { sort(LAMPS[groupOf(t.id)], t); continue; }
      if (!isGreen(t.kind)) continue;
      const { size, indoors } = world.stature(t), shapes = SHAPES[t.kind], m = greens.get(shapes[shapeOf(t)])!;
      if (indoors) { sort(POT, t, t.kind === 'tree' ? 1.15 : 1); sort(m, t, size * POTTED, t.kind === 'flowers' ? POT_H - 0.03 : POT_H); } else sort(m, t, size);
    }
    const add = (o: THREE.Object3D) => { o.frustumCulled = false; this.parent.add(o); this.shown.push(o); };
    const at = new THREE.Matrix4(), turn = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0);
    for (const [model, mine] of sets) {
      const put = (g: THREE.BufferGeometry, m: THREE.Material) => {
        const o = new THREE.InstancedMesh(g, m, mine.length);
        mine.forEach(({ t, size, y }, i) => o.setMatrixAt(i, at.compose(new THREE.Vector3(t.x, y, t.z), turn.setFromAxisAngle(up, hash(t.id, 91) * 6.283), new THREE.Vector3(size, size, size))));
        o.computeBoundingSphere(); add(o);
        return o;
      };
      const o = put(model.body, painted); o.castShadow = o.receiveShadow = true; onGround(o, 'rooted');
      if (model.glass) put(...model.glass);
      const group = LAMPS.indexOf(model);
      if (group >= 0) {
        const light = nightOnly(new THREE.Mesh(pools(mine.map(({ t }) => t), world), poolMat[group]), group); light.renderOrder = 1; add(light);
        const g = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(mine.flatMap(({ t }) => [t.x, 1.73, t.z]), 3));
        add(nightOnly(new THREE.Points(g, haloMat[group]), group));
      }
    }
  }
}
