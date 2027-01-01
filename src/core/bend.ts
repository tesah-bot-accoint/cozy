// Stones are drawn with flat faces. Where the ground under a wall bends, a long stone would stay straight
// between its corners while the joint above it bends elsewhere. So faces are split there until they follow.

/** Nothing is further than this from where it belongs: joints stay tight. */
export const CLOSE = 0.005;

/** How far does the middle of a straight line on the ground stray from the ground? The same from both ends. */
export function strays(at: (x: number, z: number) => number, ax: number, az: number, bx: number, bz: number): number {
  const a = at(ax, az), b = at(bx, bz); let most = 0;
  for (const t of [0.25, 0.5, 0.75]) most = Math.max(most, Math.abs(a + (b - a) * t - at(ax + (bx - ax) * t, az + (bz - az) * t)));
  return most;
}
/** Split triangles whose sides stray from the ground. Each corner has `stride` numbers, x, y and z first. Null if all is well as it is. */
export function bend(v: Float32Array, index: ArrayLike<number>, stride: number, at: (x: number, z: number) => number): { v: Float32Array; i: Uint32Array } | null {
  const extra: number[] = [], out: number[] = [], n = v.length / stride, get = (p: number, k: number) => (p < n ? v[p * stride + k] : extra[(p - n) * stride + k]);
  // Stones share no corners, but the triangles of one face do.
  const known = new Map<number, number>();
  const middle = (a: number, b: number): number => {
    const key = Math.min(a, b) * 4194304 + Math.max(a, b), old = known.get(key); if (old !== undefined) return old;
    const bad = (get(a, 0) !== get(b, 0) || get(a, 2) !== get(b, 2)) && strays(at, get(a, 0), get(a, 2), get(b, 0), get(b, 2)) > CLOSE;
    const m = bad ? n + extra.length / stride : -1;
    if (bad) for (let k = 0; k < stride; k++) extra.push((get(a, k) + get(b, k)) / 2);
    known.set(key, m); return m;
  };
  const long = (a: number, b: number) => Math.hypot(get(a, 0) - get(b, 0), get(a, 1) - get(b, 1), get(a, 2) - get(b, 2));
  const todo: number[] = [];
  for (let q = 0; q < index.length; q += 3) {
    todo.push(index[q], index[q + 1], index[q + 2]);
    while (todo.length) {
      const c = todo.pop()!, b = todo.pop()!, a = todo.pop()!, p = middle(a, b), r = middle(b, c), s = middle(c, a);
      // The longest first, or slivers would go on for ever.
      const P = p < 0 ? -1 : long(a, b), R = r < 0 ? -1 : long(b, c), S = s < 0 ? -1 : long(c, a);
      if (P < 0 && R < 0 && S < 0) out.push(a, b, c);
      else if (P >= R && P >= S) todo.push(a, p, c, p, b, c);
      else if (R >= S) todo.push(a, b, r, a, r, c);
      else todo.push(a, b, s, s, b, c);
    }
  }
  if (!extra.length) return null;
  const all = new Float32Array(v.length + extra.length); all.set(v); all.set(extra, v.length);
  return { v: all, i: new Uint32Array(out) };
}
