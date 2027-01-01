import * as THREE from 'three';
import { lifted, onGround } from './lift.ts';
import { hash } from '../core/rng.ts';
import { GRID_HALF, TILE } from '../core/constants.ts';
import { NT } from '../core/rooms.ts';
import { LEAF, type Field, type Meadow } from '../core/plants.ts';
import type { World } from '../core/world.ts';

/** Seconds a plant takes to come up. */
const GROW = 1.1;
/** Clock shared by all plants; `until` is when the last one is fully grown. */
export const growth = { now: { value: 0 }, until: 0, instant: false };
const HIDDEN = 1e9;

const vec = (g: THREE.BufferGeometry, name: string, a: number[], n: number) => g.setAttribute(name, new THREE.Float32BufferAttribute(a, n));

/** Triangles listed as x, y, z, r, g, b per corner. */
function mesh(corners: number[][]): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry();
  vec(g, 'position', corners.flatMap((c) => c.slice(0, 3)), 3); vec(g, 'color', corners.flatMap((c) => c.slice(3)), 3);
  vec(g, 'normal', corners.flatMap(() => [0, 1, 0]), 3);
  return g;
}
const rgb = (c: string) => new THREE.Color(c).toArray();

// Plants are drawn a little smaller than the reach the engine keeps clear for them.
function grassShape() {
  const out: number[][] = [], low = rgb('#5f8560'), high = rgb('#b4c77c');
  for (let i = 0; i < 6; i++) {
    const a = i * 1.05 + hash(i, 1) * 0.6, lean = 0.05 + 0.05 * hash(i, 2), h = 0.14 + 0.15 * hash(i, 3), w = 0.017, r = 0.03 * hash(i, 4), c = Math.cos(a), s = Math.sin(a);
    out.push([c * r - s * w, 0, s * r + c * w, ...low], [c * r + s * w, 0, s * r - c * w, ...low], [c * (r + lean), h, s * (r + lean), ...high]);
  }
  return mesh(out);
}
function flowerShape() {
  const out: number[][] = [], stem = rgb('#5f8a5b'), white = [1, 1, 1], heart = [-1, -1, -1], H = 0.24;
  for (const a of [0, 2.1]) out.push([Math.cos(a) * 0.009, 0, Math.sin(a) * 0.009, ...stem], [-Math.cos(a) * 0.009, 0, -Math.sin(a) * 0.009, ...stem], [0, H, 0, ...stem]);
  for (const a of [0.7, 3.6]) out.push([0, 0.02, 0, ...stem], [Math.cos(a - 0.3) * 0.05, 0.09, Math.sin(a - 0.3) * 0.05, ...stem], [Math.cos(a + 0.3) * 0.07, 0.11, Math.sin(a + 0.3) * 0.07, ...stem]);
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * 2 * Math.PI, p = (q: number, r: number, y: number) => [Math.cos(a + q) * r, H + y, Math.sin(a + q) * r, ...white];
    out.push(p(0, 0.006, 0), p(-0.5, 0.06, 0.02), p(0, 0.088, 0.012), p(0, 0.006, 0), p(0, 0.088, 0.012), p(0.5, 0.06, 0.02));
  }
  for (let i = 0; i < 5; i++) { const p = (k: number) => [Math.cos((k / 5) * 6.2832) * 0.024, H + 0.016, Math.sin((k / 5) * 6.2832) * 0.024, ...heart]; out.push(p(i), p(i + 1), [0, H + 0.034, 0, ...heart]); }
  return mesh(out);
}
/** An ivy leaf in the plane of the wall: x sideways, y up, z away from the wall. */
function leafShape() {
  const dark = rgb('#4b7a58'), light = rgb('#7fa866');
  const rim = [[0, -0.42], [0.42, -0.38], [0.36, 0.02], [0.62, 0.22], [0.22, 0.34], [0, 0.78], [-0.22, 0.34], [-0.62, 0.22], [-0.36, 0.02], [-0.42, -0.38]];
  const out: number[][] = [];
  rim.forEach(([x, y], i) => { const [u, v] = rim[(i + 1) % rim.length]; out.push([0, 0, 0.16, ...light], [x, y, 0.02, ...dark], [u, v, 0.02, ...dark]); });
  return mesh(out);
}

/** Standard material for instances that come up from the ground. `place` turns `transformed` into world space. */
function plantMaterial(head: string, place: string, tint: string): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, side: THREE.DoubleSide });
  // three.js would otherwise take all plants for the same shader, since this function reads the same.
  m.customProgramCacheKey = () => head + place + tint;
  m.onBeforeCompile = (s) => {
    s.uniforms.uNow = growth.now; s.uniforms.uBlade = blade;
    s.vertexShader = s.vertexShader
      .replace('#include <common>', `#include <common>\nuniform float uNow; uniform vec3 uBlade; attribute float born; ${head} varying vec3 vUp;`)
      .replace('#include <begin_vertex>', `vec3 transformed = position; float grown = clamp((uNow - born) / ${GROW.toFixed(2)}, 0., 1.);
grown = 1. - pow(1. - grown, 3.); vec3 up = vec3(0., 1., 0.); ${place} vUp = normalize((viewMatrix * vec4(up, 0.)).xyz); ${tint}`);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vUp;').replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\nnormal = normalize(vUp);');
  };
  return lifted(m);
}
const TURN = 'float ca = cos(spot.z), sa = sin(spot.z); transformed.xz = mat2(ca, sa, -sa, ca) * transformed.xz;';
const FADE = '(1. - smoothstep(58., 75., distance(spot.xy, cameraPosition.xz)))';
/** Grass is paler or greener from region to region. */
const blade = { value: new THREE.Color('#ffffff') };
export const tintGrass = (c: string) => blade.value.set(c);
const grassMat = plantMaterial('attribute vec4 spot; attribute float tone;', `${TURN} transformed *= grown * spot.w * ${FADE}; transformed.xz += spot.xy;`, 'vColor.rgb *= mix(vec3(.82, .95, .95), vec3(1.12, 1.05, .85), tone) * uBlade;');
const PETALS = ['#f6e7d8', '#e98a7b', '#f2bd5c', '#a48fd8', '#e7a3c4'].map((c) => `vec3(${rgb(c).map((v) => v.toFixed(3))})`);
const flowerMat = plantMaterial('attribute vec4 spot; attribute float tone;', `${TURN} transformed *= grown * spot.w * ${FADE}; transformed.xz += spot.xy;`,
  `vec3 petal = tone < .3 ? ${PETALS[0]} : tone < .5 ? ${PETALS[1]} : tone < .7 ? ${PETALS[2]} : tone < .86 ? ${PETALS[3]} : ${PETALS[4]};
if (color.r < 0.) vColor.rgb = vec3(.95, .62, .16); else if (color.r > .99) vColor.rgb = petal;`);
const ivyMat = plantMaterial('attribute vec3 at; attribute vec4 lean; attribute float tone;', `float ca = cos(lean.w), sa = sin(lean.w);
vec2 q = mat2(ca, sa, -sa, ca) * transformed.xy * lean.z * grown; vec3 n = vec3(lean.x, 0., lean.y);
up = normalize(n + vec3(0., .55, 0.) + vec3(-n.z, 0., n.x) * (position.x * 1.1));
transformed = at + vec3(n.z, 0., -n.x) * q.x + vec3(0., q.y, 0.) + n * transformed.z * lean.z * grown;`, 'vColor.rgb *= mix(vec3(.78, .9, .95), vec3(1.2, 1.08, .8), tone);');

const SHAPES = { grass: grassShape(), flowers: flowerShape(), ivy: leafShape() };
function instanced(shape: THREE.BufferGeometry): THREE.InstancedBufferGeometry {
  const g = new THREE.InstancedBufferGeometry();
  for (const k of ['position', 'normal', 'color']) g.setAttribute(k, shape.getAttribute(k));
  return g;
}
const put = (g: THREE.InstancedBufferGeometry, name: string, a: Float32Array, n: number) => { const b = new THREE.InstancedBufferAttribute(a, n); g.setAttribute(name, b); return b; };
function add(parent: THREE.Group, g: THREE.InstancedBufferGeometry, m: THREE.Material) { const o = new THREE.Mesh(g, m); o.receiveShadow = true; onGround(o); parent.add(o); return o; }

/** When something that starts coming up now is due, with a small random delay. */
const due = (delay: number) => { if (growth.instant) return -100; growth.until = Math.max(growth.until, growth.now.value + delay + GROW); return growth.now.value + delay; };

/** Grass this far away is too small to see. It is drawn in patches of so many tiles, and only the near ones. */
const SEEN = 75, PATCH = 4, ACROSS = Math.ceil(NT / PATCH);
interface Patch { mesh: THREE.Mesh; born: THREE.InstancedBufferAttribute; x: number; z: number }
/** One kind of ground plant: every spot has its place in a buffer, whether it is up or not. */
class Bed {
  private patches: (Patch | null)[] = [];
  /** Where the spots of a tile begin in the buffer of its patch. */
  private from = new Int32Array(NT * NT);
  private field!: Field;
  constructor(private parent: THREE.Group, private kind: 'grass' | 'flowers', private mat: THREE.Material) {}

  reset(f: Field) {
    for (const p of this.patches) if (p) { this.parent.remove(p.mesh); p.mesh.geometry.dispose(); }
    this.patches = []; this.field = f;
    for (let u = 0; u < ACROSS; u++) for (let v = 0; v < ACROSS; v++) {
      const tiles: number[] = []; let n = 0;
      for (let i = u * PATCH; i < Math.min(NT, (u + 1) * PATCH); i++) for (let j = v * PATCH; j < Math.min(NT, (v + 1) * PATCH); j++) { const t = i * NT + j; tiles.push(t); this.from[t] = n; n += f.start[t + 1] - f.start[t]; }
      if (!n) { this.patches.push(null); continue; }
      const g = instanced(SHAPES[this.kind]), spot = new Float32Array(n * 4), tone = new Float32Array(n);
      let k = 0;
      for (const t of tiles) for (let i = f.start[t]; i < f.start[t + 1]; i++, k++) { spot[k * 4] = f.x[i]; spot[k * 4 + 1] = f.z[i]; spot[k * 4 + 2] = f.tone[i] * 40; spot[k * 4 + 3] = 0.65 + 0.4 * f.size[i]; tone[k] = f.tone[i]; }
      put(g, 'spot', spot, 4); put(g, 'tone', tone, 1);
      const born = put(g, 'born', new Float32Array(n).fill(HIDDEN), 1); born.setUsage(THREE.DynamicDrawUsage);
      g.instanceCount = n;
      const size = PATCH * TILE, x = (u + 0.5) * size - GRID_HALF, z = (v + 0.5) * size - GRID_HALF;
      // Tall enough for any hill below it.
      g.boundingSphere = new THREE.Sphere(new THREE.Vector3(x, 2, z), size * 0.75 + 7);
      const mesh = add(this.parent, g, this.mat); mesh.frustumCulled = true;
      this.patches.push({ mesh, born, x, z });
    }
  }
  look(x: number, z: number) { for (const p of this.patches) if (p) p.mesh.visible = Math.hypot(p.x - x, p.z - z) < SEEN + PATCH * TILE * 0.7;
  }
  show(up: Uint8Array, t: number) {
    const f = this.field, a = f.start[t], b = f.start[t + 1], p = this.patches[Math.floor(Math.floor(t / NT) / PATCH) * ACROSS + Math.floor((t % NT) / PATCH)];
    if (b === a || !p) return;
    const born = p.born.array, o = this.from[t] - a;
    for (let i = a; i < b; i++) if (!up[i]) born[o + i] = HIDDEN; else if (born[o + i] === HIDDEN) born[o + i] = due(f.size[i] * 0.9);
    p.born.addUpdateRange(o + a, b - a); p.born.needsUpdate = true;
  }
}

export class PlantLayer {
  private beds: { grass: Bed; flowers: Bed };
  private ivy = new Map<number, { mesh: THREE.Mesh; born: Map<number, number> }>();
  constructor(private parent: THREE.Group) { this.beds = { grass: new Bed(parent, 'grass', grassMat), flowers: new Bed(parent, 'flowers', flowerMat) }; }

  /** Which grass can be seen from here? */
  look(x: number, z: number) { this.beds.grass.look(x, z); this.beds.flowers.look(x, z); }
  meadow(m: Meadow, world: World) {
    for (const k of ['grass', 'flowers'] as const) { this.beds[k].reset(m[k]); for (let t = 0; t < m[k].start.length - 1; t++) this.beds[k].show(world.up[k], t); }
  }
  ground(t: number, world: World) { for (const k of ['grass', 'flowers'] as const) this.beds[k].show(world.up[k], t); }

  climb(t: number, v: Float32Array | undefined) {
    const old = this.ivy.get(t);
    if (old) { this.parent.remove(old.mesh); old.mesh.geometry.dispose(); this.ivy.delete(t); }
    if (!v) return;
    const n = v.length / LEAF, g = instanced(SHAPES.ivy), at = new Float32Array(n * 3), lean = new Float32Array(n * 4), tone = new Float32Array(n), born = new Float32Array(n), times = new Map<number, number>();
    let far = 0;
    const [ox, , oz] = v;
    for (let i = 0; i < n; i++) {
      const o = i * LEAF;
      at.set(v.subarray(o, o + 3), i * 3); lean.set(v.subarray(o + 3, o + 7), i * 4); tone[i] = v[o + 7];
      // A leaf that was here already does not start again.
      const key = hash(Math.round(v[o] * 500), Math.round(v[o + 1] * 500), Math.round(v[o + 2] * 500));
      times.set(key, (born[i] = old?.born.get(key) ?? due(v[o + 1] * 0.9 + 0.2 * v[o + 7])));
      far = Math.max(far, Math.hypot(v[o] - ox, v[o + 2] - oz));
    }
    put(g, 'at', at, 3); put(g, 'lean', lean, 4); put(g, 'tone', tone, 1); put(g, 'born', born, 1);
    g.instanceCount = n;
    g.boundingSphere = new THREE.Sphere(new THREE.Vector3(ox, 1, oz), far + 1.5);
    this.ivy.set(t, { mesh: add(this.parent, g, ivyMat), born: times });
  }
}
