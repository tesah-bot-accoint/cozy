import * as THREE from 'three';
import { hash } from '../core/rng.ts';
import { lifted, onGround } from './lift.ts';
import { TILE_FLOATS, type Roof } from '../core/roof.ts';

/** One roof tile: a flat slab with a rounded lower edge. x across, z up the slope. */
function tileGeometry(): THREE.BufferGeometry {
  const s = new THREE.Shape();
  s.moveTo(-0.49, 0.5); s.lineTo(-0.49, -0.22);
  for (let i = 1; i <= 5; i++) { const a = Math.PI + (i * Math.PI) / 6; s.lineTo(0.49 * Math.cos(a), -0.22 + 0.28 * Math.sin(a)); }
  s.lineTo(0.49, -0.22); s.lineTo(0.49, 0.5); s.closePath();
  const g = new THREE.ExtrudeGeometry(s, { depth: 1, bevelEnabled: false });
  g.rotateX(Math.PI / 2); // shape y becomes z, extrusion goes down
  g.computeVertexNormals();
  return g;
}

const COLORS = ['#575584', '#625f92', '#6d6799', '#4f5c86', '#75678f', '#50708a'].map((c) => new THREE.Color(c));
const TILE = tileGeometry();
const tileMat = lifted(new THREE.MeshStandardMaterial({ roughness: 0.75 }));
const baseMat = lifted(new THREE.MeshStandardMaterial({ color: '#4a4670', roughness: 0.9, flatShading: true, shadowSide: THREE.DoubleSide }));

export class RoofLayer {
  private shown = new Map<Roof, THREE.Group>();
  constructor(private parent: THREE.Group) {}

  show(roofs: readonly Roof[]) {
    const now = new Set(roofs);
    for (const [r, g] of this.shown) if (!now.has(r)) {
      this.parent.remove(g);
      (g.children[0] as THREE.Mesh).geometry.dispose(); (g.children[1] as THREE.InstancedMesh).dispose();
      this.shown.delete(r);
    }
    for (const r of roofs) if (!this.shown.has(r)) { const g = make(r); this.shown.set(r, g); this.parent.add(g); }
  }
}

function make(r: Roof): THREE.Group {
  const g = new THREE.Group(), geo = new THREE.BufferGeometry();
  g.userData.roof = true;
  geo.setAttribute('position', new THREE.BufferAttribute(r.surface.v, 3));
  geo.setIndex(new THREE.BufferAttribute(r.surface.i, 1));
  geo.computeVertexNormals();
  const n = r.tiles.length / TILE_FLOATS, tiles = new THREE.InstancedMesh(TILE, tileMat, n), m = tiles.instanceMatrix.array, c = new Float32Array(n * 3), t = r.tiles;
  for (let i = 0; i < n; i++) {
    const [x, y, z, ux, uz, vx, vy, vz, w] = t.subarray(i * TILE_FLOATS, (i + 1) * TILE_FLOATS);
    const kx = Math.round(x * 100), kz = Math.round(z * 100), a = hash(kx, kz, 1), b = hash(kx, kz, 2);
    // Lift the lower edge a little so each row lies on the one below.
    const sy = vy - 0.055 + (a - 0.5) * 0.02, o = i * 16, thick = 0.045, lift = 0.07;
    let nx = sy * uz, ny = vz * ux - vx * uz, nz = -sy * ux; const k = 1 / Math.sqrt(nx * nx + ny * ny + nz * nz); nx *= k; ny *= k; nz *= k;
    m[o] = ux * w; m[o + 1] = 0; m[o + 2] = uz * w;
    m[o + 4] = nx * thick; m[o + 5] = ny * thick; m[o + 6] = nz * thick;
    m[o + 8] = vx; m[o + 9] = sy; m[o + 10] = vz;
    m[o + 12] = x + nx * lift; m[o + 13] = y + ny * lift; m[o + 14] = z + nz * lift; m[o + 15] = 1;
    const col = COLORS[Math.floor(b * COLORS.length)], v = 0.88 + 0.24 * a;
    c[i * 3] = col.r * v; c[i * 3 + 1] = col.g * v; c[i * 3 + 2] = col.b * v;
  }
  tiles.instanceColor = new THREE.InstancedBufferAttribute(c, 3);
  const base = new THREE.Mesh(geo, baseMat);
  base.castShadow = base.receiveShadow = tiles.castShadow = tiles.receiveShadow = true; onGround(base); onGround(tiles);
  g.add(base, tiles);
  return g;
}
