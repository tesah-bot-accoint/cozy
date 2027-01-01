import * as THREE from 'three';

export type Part = [shape: THREE.BufferGeometry, color: string, x?: number, y?: number, z?: number, turn?: [number, number, number]];
/** Put simple shapes together into one, with their colours baked in. */
export function parts(list: Part[]): THREE.BufferGeometry {
  const pos: number[] = [], nor: number[] = [], col: number[] = [], c = new THREE.Color(), m = new THREE.Matrix4();
  for (const [shape, color, x = 0, y = 0, z = 0, turn] of list) {
    const g = shape.index ? shape.toNonIndexed() : shape.clone();
    if (turn) m.makeRotationFromEuler(new THREE.Euler(...turn)); else m.identity();
    g.applyMatrix4(m.setPosition(x, y, z));
    const p = g.getAttribute('position'), n = g.getAttribute('normal');
    c.set(color);
    for (let i = 0; i < p.count; i++) { pos.push(p.getX(i), p.getY(i), p.getZ(i)); nor.push(n.getX(i), n.getY(i), n.getZ(i)); col.push(c.r, c.g, c.b); }
    g.dispose();
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  out.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  return out;
}
/** Flat faces instead of smooth ones. */
export function facets(g: THREE.BufferGeometry): THREE.BufferGeometry { const f = g.index ? g.toNonIndexed() : g; f.computeVertexNormals(); return f; }
