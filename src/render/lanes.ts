import * as THREE from 'three';
import { lifted, onGround } from './lift.ts';
import { BRICK_FLOATS, BRICK_SIZE, LANES, STONE_FLOATS } from '../core/lanes.ts';
import type { Lane, LaneKind, Pt } from '../core/doc.ts';
import type { World } from '../core/world.ts';

const KINDS: LaneKind[] = ['path', 'brick'];
/** A flat slab with sloping edges: outline points at the foot, and how far the top is drawn in. */
function slab(rim: Pt[], height: number, inset: number): THREE.BufferGeometry {
  const out: number[] = [], n = rim.length, top = rim.map(([x, z]): Pt => { const l = Math.hypot(x, z); return [x * (1 - inset / l), z * (1 - inset / l)]; });
  for (let i = 0; i < n; i++) {
    const a = rim[i], b = rim[(i + 1) % n], c = top[i], d = top[(i + 1) % n];
    out.push(b[0], 0, b[1], a[0], 0, a[1], c[0], height, c[1], b[0], 0, b[1], c[0], height, c[1], d[0], height, d[1]);
    if (i && i < n - 1) out.push(top[0][0], height, top[0][1], top[i + 1][0], height, top[i + 1][1], top[i][0], height, top[i][1]);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(out, 3)); g.computeVertexNormals();
  return g;
}
const [L, W] = BRICK_SIZE;
const SHAPES = {
  brick: slab([[-L / 2, -W / 2], [L / 2, -W / 2], [L / 2, W / 2], [-L / 2, W / 2]], 0.05, 0.022),
  path: slab(Array.from({ length: 11 }, (_, i): Pt => { const a = (i * 2 * Math.PI) / 11, r = [1, 0.96, 1, 0.93, 0.98, 1, 0.94, 1, 0.97, 0.92, 1][i]; return [Math.cos(a) * r, Math.sin(a) * r]; }), 0.05, 0.14),
};
const MATS: Record<LaneKind, THREE.Material> = { brick: lifted(new THREE.MeshStandardMaterial({ roughness: 0.9 })), path: lifted(new THREE.MeshStandardMaterial({ roughness: 0.95 })) };
const COLOURS: Record<LaneKind, THREE.Color[]> = {
  brick: ['#b5654f', '#c2775a', '#a65a50', '#cb8a66', '#9d5f62'].map((c) => new THREE.Color(c)),
  path: ['#cfc3b6', '#b9b0ae', '#d8cbb6', '#a9a3a8'].map((c) => new THREE.Color(c)),
};
// No polygonOffset here: seen at a slant from afar it pulls the ground in front of the bricks.
/** The bare ground between and around the stones. Brick lies on top where two roads cross. */
const beds: Record<LaneKind, THREE.Material> = {
  path: lifted(new THREE.MeshStandardMaterial({ color: '#b39a72', roughness: 1 }), 'ground'),
  brick: lifted(new THREE.MeshStandardMaterial({ color: '#8d6f5c', roughness: 1 }), 'ground'),
};
const LEVEL: Record<LaneKind, number> = { path: 0.008, brick: 0.013 };
const FINE = 0.3;

/** A band along the road with round joints and ends. */
function bedShape({ pts, closed, kind }: Lane): THREE.BufferGeometry {
  const out: number[] = [], r = LANES[kind].bed, y = LEVEL[kind], n = pts.length, N = 20;
  for (let i = closed ? 0 : 1; i < n; i++) {
    const [ax, az] = pts[(i || n) - 1], [bx, bz] = pts[i], l = Math.hypot(bx - ax, bz - az) || 1, nx = (-(bz - az) / l) * r, nz = ((bx - ax) / l) * r;
    // In small pieces, so that it bends with the ground.
    const long = Math.ceil(l / FINE), wide = Math.ceil((2 * r) / FINE), at = (p: number, q: number) => { const u = p / long, v = 1 - (2 * q) / wide; out.push(ax + (bx - ax) * u + nx * v, y, az + (bz - az) * u + nz * v); };
    for (let p = 0; p < long; p++) for (let q = 0; q < wide; q++) { at(p, q); at(p + 1, q); at(p, q + 1); at(p + 1, q); at(p + 1, q + 1); at(p, q + 1); }
  }
  for (const [x, z] of pts) for (let k = 0; k < N; k++) { const a = (k * 2 * Math.PI) / N, b = ((k + 1) * 2 * Math.PI) / N; for (const [p, q] of [[0, 0.5], [0.5, 1]]) { const at = (w: number, e: number) => out.push(x + Math.cos(w) * r * e, y, z + Math.sin(w) * r * e); at(a, p); at(b, p); at(b, q); at(a, p); at(b, q); at(a, q); } }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(out, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(out.map((_, i) => (i % 3 === 1 ? 1 : 0)), 3));
  return g;
}

export class LaneLayer {
  private tiles = new Map<number, THREE.InstancedMesh[]>();
  private ground = new Map<Lane, THREE.Mesh>();
  constructor(private parent: THREE.Group) {}

  show(world: World, changed: Iterable<number>) {
    const lanes = new Set(world.doc.lanes);
    for (const [l, m] of this.ground) if (!lanes.has(l)) { this.parent.remove(m); m.geometry.dispose(); this.ground.delete(l); }
    for (const l of lanes) if (!this.ground.has(l)) { const m = new THREE.Mesh(bedShape(l), beds[l.kind]); m.receiveShadow = true; onGround(m); this.parent.add(m); this.ground.set(l, m); }
    for (const t of changed) this.tile(t, world);
  }

  private tile(t: number, world: World) {
    for (const m of this.tiles.get(t) ?? []) { this.parent.remove(m); m.dispose(); }
    this.tiles.delete(t);
    const p = world.lanes.get(t);
    if (!p) return;
    const made: THREE.InstancedMesh[] = [], at = new THREE.Matrix4(), tint = new THREE.Color();
    for (const kind of KINDS) {
      const v = kind === 'brick' ? p.bricks : p.stones, step = kind === 'brick' ? BRICK_FLOATS : STONE_FLOATS, n = v.length / step;
      if (!n) continue;
      const m = new THREE.InstancedMesh(SHAPES[kind], MATS[kind], n), colours = COLOURS[kind];
      for (let i = 0; i < n; i++) {
        const o = i * step, [x, z] = [v[o], v[o + 1]], r = kind === 'brick' ? 1 : v[o + 2], turn = v[o + step - 2], tone = v[o + step - 1];
        // Worn by many feet: no two lie at quite the same height.
        at.makeRotationY(-turn).scale(new THREE.Vector3(r, 0.8 + 0.4 * ((tone * 7) % 1), r)).setPosition(x, 0.008, z); m.setMatrixAt(i, at);
        m.setColorAt(i, tint.copy(colours[Math.floor(tone * colours.length)]).multiplyScalar(0.9 + 0.2 * ((tone * 13) % 1)));
      }
      m.receiveShadow = true; onGround(m);
      this.parent.add(m); made.push(m);
    }
    this.tiles.set(t, made);
  }
}
