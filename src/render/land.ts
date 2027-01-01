// The country around the board: hills, water, and whatever grows wild there.
import * as THREE from 'three';
import type { Pt } from '../core/doc.ts';
import { REGIONS, type RegionKind } from '../core/land.ts';
import { WORLD_RADIUS } from '../core/constants.ts';
import { BOARD, natural, type Ground } from '../core/ground.ts';
import { lifted, onGround } from './lift.ts';
import { scenery, triangles, type GrowthKind, type Scenery } from '../core/scenery.ts';
import { hash } from '../core/rng.ts';
import { facets, parts, type Part } from './shapes.ts';
import { tintGrass } from './plants.ts';

// Seen from far away, so these are much simpler than what stands on the board.
const ball = (r: number, flat = 1) => facets(new THREE.IcosahedronGeometry(r, 0)).scale(1, flat, 1);
const cone = (r: number, h: number, n = 6) => facets(new THREE.ConeGeometry(r, h, n, 1, true));
const stem = (top: number, foot: number, h: number, n = 5) => facets(new THREE.CylinderGeometry(top, foot, h, n, 1, true));
const BARK = '#7c5a49';
const fir = (a: string, b: string, c: string) => parts([[stem(0.12, 0.2, 0.9), BARK, 0, 0.45], [cone(1.35, 1.9), a, 0, 1.7], [cone(1.05, 1.7), b, 0, 2.8, 0, [0, 0.5, 0]], [cone(0.65, 1.5), c, 0, 3.9]]);
const palm = parts([[stem(0.1, 0.16, 2.2), '#9a7558', 0.1, 1.1, 0, [0, 0, -0.1]], [stem(0.08, 0.1, 2), '#9a7558', 0.34, 3.1, 0, [0, 0, -0.14]],
  ...Array.from({ length: 7 }, (_, i): Part => { const a = i * 0.8976; return [facets(new THREE.ConeGeometry(0.28, 1.9, 3, 1, true)).scale(1, 1, 0.35).translate(0, 0.95, 0).rotateX(1.95).rotateY(a), i % 2 ? '#5f9a52' : '#7fb35c', 0.48, 4.15, 0]; }), [ball(0.16), '#8a6644', 0.48, 4, 0.1]]);
const acacia = parts([[stem(0.1, 0.18, 1.9), '#8a6b50', 0, 0.95], [stem(0.06, 0.09, 1.2), '#8a6b50', 0.35, 2.2, 0, [0, 0, -0.6]], [stem(0.06, 0.09, 1.2), '#8a6b50', -0.35, 2.2, 0, [0, 0, 0.6]], [ball(1.5, 0.26), '#8d9a4c', 0.5, 2.85, 0.1], [ball(1.3, 0.26), '#a3ad58', -0.6, 2.75, -0.2], [ball(0.9, 0.3), '#b3b964', 0, 3.1, 0.1]]);
const cactus = parts([[stem(0.2, 0.24, 2.3, 7), '#5d8f63', 0, 1.15], [ball(0.21, 0.8), '#6ea06c', 0, 2.3], ...([1, -1] as const).flatMap((s): Part[] => [[stem(0.11, 0.11, 0.5), '#5d8f63', s * 0.36, 1.05 + s * 0.2, 0, [0, 0, 1.57]], [stem(0.11, 0.13, 0.8), '#6ea06c', s * 0.58, 1.42 + s * 0.2], [ball(0.12), '#7fb078', s * 0.58, 1.84 + s * 0.2]])]);
const SHAPES: Record<GrowthKind, [THREE.BufferGeometry, THREE.BufferGeometry?]> = {
  leafy: [parts([[stem(0.14, 0.22, 1.6), BARK, 0, 0.8], [ball(1.3, 0.95), '#6f9f5c', 0, 2.5], [ball(0.9), '#82b067', 0.7, 2.1, 0.4], [ball(0.85), '#8fbb6e', -0.3, 3.4, -0.2]])],
  fir: [fir('#3e6b5c', '#487a63', '#58906f'), fir('#8fa9ae', '#c3d2da', '#eef3f8')],
  palm: [palm], cactus: [cactus], acacia: [acacia], rock: [parts([[ball(0.9, 0.7), '#98918f', 0, 0.3, 0, [0.2, 0.3, 0]], [ball(0.5, 0.8), '#87807f', 0.8, 0.15, 0.3]]), parts([[ball(0.9, 0.7), '#dfe5ec', 0, 0.3, 0, [0.2, 0.3, 0]], [ball(0.5, 0.8), '#a5a4aa', 0.8, 0.15, 0.3]])],
  bush: [parts([[ball(0.6, 0.8), '#6f9a58', 0, 0.35], [ball(0.42, 0.9), '#87ae66', 0.4, 0.28, 0.2]])],
};

/** What stands between the one who looks on and the board draws back into the ground. */
const gaze = { value: 30 };
const wild = new THREE.MeshLambertMaterial({ vertexColors: true });
wild.onBeforeCompile = (s) => {
  s.uniforms.uGaze = gaze;
  s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nuniform float uGaze;').replace('#include <begin_vertex>', `#include <begin_vertex>
vec4 foot = viewMatrix * modelMatrix * instanceMatrix * vec4(0., 0., 0., 1.);
transformed *= smoothstep(uGaze - 6., uGaze + 4., -foot.z);`);
};
/** From the edge of the board the land goes back to what it was over this many metres. */
const EDGE = WORLD_RADIUS + 1, FADE = 20;
const soil = new THREE.MeshLambertMaterial({ vertexColors: true });
/** The rim of the land goes straight down to the country or the water outside, however deep that lies: grass at the top, rock below. */
const RIM = 720, DOWN = [[-0.6, 0], [-0.02, 0], [0.5, 0.25], [0.8, 0.6], [1.2, 1]] as const;
const rock = lifted(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, side: THREE.DoubleSide }), 'ground');
const sea = new THREE.MeshStandardMaterial({ color: '#6fa9c6', roughness: 0.28, metalness: 0 });

export class Landscape {
  readonly group = new THREE.Group();
  private shown: THREE.Mesh[] = [];
  private at = '';
  private water: THREE.Mesh;
  private felt: THREE.MeshStandardMaterial;
  constructor(felt: THREE.MeshStandardMaterial) {
    this.felt = felt;
    this.water = new THREE.Mesh(new THREE.RingGeometry(40, 900, 48, 1).rotateX(-Math.PI / 2), sea); this.group.add(this.water);
  }
  private scene: Scenery | null = null;
  private soil!: THREE.BufferGeometry;
  private wilds: { mesh: THREE.InstancedMesh; near: number[][] }[] = [];
  private ground: Ground | null = null;
  /** A house near the edge levels the ground there. The land outside goes along with it. */
  private more(x: number, z: number): number {
    const r = Math.hypot(x, z), k = Math.min(1, EDGE / r), t = Math.max(0, Math.min(1, (r - EDGE) / FADE));
    return t < 1 && this.ground ? this.ground.raised(x * k, z * k) * (1 - t * t * (3 - 2 * t)) : 0;
  }
  edge(ground: Ground) {
    const s = this.scene; if (!s) return;
    this.ground = ground;
    const { x, y, z } = s.ground, p = this.soil.getAttribute('position') as THREE.BufferAttribute; let changed = false;
    for (let i = 0; i < x.length && Math.hypot(x[i], z[i]) < EDGE + FADE + 5; i++) { const h = Math.fround(y[i] + this.more(x[i], z[i])); if (h !== p.getY(i)) { p.setY(i, h); changed = true; } }
    if (!changed) return;
    p.needsUpdate = true; this.soil.computeVertexNormals();
    const m = new THREE.Matrix4();
    for (const { mesh, near } of this.wilds) { for (const [i, a, b, c] of near) { mesh.getMatrixAt(i, m); m.elements[13] = b + this.more(a, c); mesh.setMatrixAt(i, m); } mesh.instanceMatrix.needsUpdate = true; }
  }
  /** Height of the land outside the board. */
  height(x: number, z: number): number { return this.scene ? this.scene.at(x, z) + this.more(x, z) : 0; }
  /** Look on from this far away from the middle of the picture. */
  look(far: number) { gaze.value = far; }
  private rim(s: Scenery, high: (x: number, z: number) => number, felt: string): THREE.Mesh {
    const pos: number[] = [], tint: number[] = [], tri: number[] = [], n = DOWN.length, green = new THREE.Color(felt), stone = new THREE.Color('#8d857c'), c = new THREE.Color();
    for (let i = 0; i <= RIM; i++) {
      const a = (i / RIM) * 2 * Math.PI, x = Math.cos(a), z = Math.sin(a); let low = Infinity;
      for (const r of [BOARD, BOARD + 1.2, BOARD + 2.5]) low = Math.min(low, Math.max(s.water, s.at(x * r, z * r)));
      // Houses near the rim raise it, and then it must still reach down.
      const deep = Math.max(4, high(x * BOARD, z * BOARD) - low + 4);
      DOWN.forEach(([out, t], k) => {
        const r = BOARD + out, y = -0.03 - deep * t, h = hash(i % RIM, k, 41); pos.push(x * r, y, z * r);
        c.copy(green).lerp(stone, Math.max(0, Math.min(0.9, (-y - 1.2) / 2.5))).multiplyScalar(k > 1 ? 0.86 + 0.2 * h : 1).toArray(tint, tint.length);
        if (i < RIM && k + 1 < n) { const q = i * n + k; tri.push(q, q + n, q + 1, q + 1, q + n, q + n + 1); }
      });
    }
    const g = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)).setAttribute('normal', new THREE.Float32BufferAttribute(pos.map((_, i) => +(i % 3 === 1)), 3)).setAttribute('color', new THREE.Float32BufferAttribute(tint, 3)).setIndex(tri);
    const m = onGround(new THREE.Mesh(g, rock)); m.receiveShadow = true; m.userData.rim = true; return m;
  }
  /** Returns whether anything changed. */
  show(place: Pt, region: RegionKind): boolean {
    if (this.at === place.join()) return false;
    this.at = place.join();
    for (const m of this.shown) { this.group.remove(m); if (m instanceof THREE.InstancedMesh) m.dispose(); else m.geometry.dispose(); }
    this.shown = []; this.wilds = [];
    const add = (m: THREE.Mesh) => { this.group.add(m); this.shown.push(m); return m; };
    const s = scenery(place), { x, y, z, color } = s.ground, pos = new Float32Array(x.length * 3), c = new THREE.Color(), tint = new Float32Array(color.length);
    for (let i = 0; i < x.length; i++) { pos[i * 3] = x[i]; pos[i * 3 + 1] = y[i]; pos[i * 3 + 2] = z[i]; c.setRGB(color[i * 3], color[i * 3 + 1], color[i * 3 + 2], THREE.SRGBColorSpace).toArray(tint, i * 3); }
    const g = new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(pos, 3)).setAttribute('color', new THREE.BufferAttribute(tint, 3)).setIndex(triangles());
    g.computeVertexNormals(); add(new THREE.Mesh(g, soil));
    add(this.rim(s, natural(place), REGIONS[region].felt));
    const sets = new Map<THREE.BufferGeometry, typeof s.growth>();
    for (const t of s.growth) { const [plain, white] = SHAPES[t.kind], k = t.snowy && white ? white : plain, l = sets.get(k); if (l) l.push(t); else sets.set(k, [t]); }
    const m = new THREE.Matrix4(), turn = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0);
    for (const [shape, list] of sets) {
      const o = new THREE.InstancedMesh(shape, wild, list.length);
      list.forEach((t, i) => { o.setMatrixAt(i, m.compose(new THREE.Vector3(t.x, t.y, t.z), turn.setFromAxisAngle(up, t.turn), new THREE.Vector3(t.size, t.size * (0.9 + 0.25 * hash(i, 5)), t.size))); o.setColorAt(i, c.setScalar(0.82 + 0.3 * t.tone)); });
      o.frustumCulled = false; add(o); this.wilds.push({ mesh: o, near: list.flatMap((t, i) => (Math.hypot(t.x, t.z) < EDGE + FADE ? [[i, t.x, t.y, t.z]] : [])) });
    }
    this.water.position.y = s.water; this.scene = s; this.soil = g;
    this.felt.color.set(REGIONS[region].felt); tintGrass(REGIONS[region].blade);
    return true;
  }
}
