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
/** How often corners may come from cutting a side that is not the longest. */
const EARLY = 6;
/** Split triangles whose sides stray from the ground. Each corner has `stride` numbers, x, y and z first. Null if all is well as it is. */
export function bend(v: Float32Array, index: ArrayLike<number>, stride: number, at: (x: number, z: number) => number): { v: Float32Array; i: Uint32Array } | null {
  const extra: number[] = [], n = v.length / stride, get = (p: number, k: number) => (p < n ? v[p * stride + k] : extra[(p - n) * stride + k]);
  const name = (a: number, b: number) => Math.min(a, b) * 4194304 + Math.max(a, b);
  const bent = new Map<number, boolean>(), cut = new Map<number, number>();
  const bad = (a: number, b: number): boolean => {
    const key = name(a, b); let is = bent.get(key);
    if (is === undefined) bent.set(key, (is = (get(a, 0) !== get(b, 0) || get(a, 2) !== get(b, 2)) && strays(at, get(a, 0), get(a, 2), get(b, 0), get(b, 2)) > CLOSE));
    return is || cut.has(key);
  };
  const ages: number[] = [], age = (p: number) => (p < n ? 0 : ages[p - n]);
  const middle = (a: number, b: number): number => {
    const key = name(a, b); let m = cut.get(key);
    if (m === undefined) { cut.set(key, (m = n + extra.length / stride)); ages.push(1 + Math.max(age(a), age(b))); for (let k = 0; k < stride; k++) extra.push((get(a, k) + get(b, k)) / 2); }
    return m;
  };
  const long = (a: number, b: number) => (get(a, 0) - get(b, 0)) ** 2 + (get(a, 2) - get(b, 2)) ** 2;
  // In the end, always split across the longest side, seen from above, even if only another one is bent. Splitting
  // nothing but bent sides can make ever thinner slivers along a straight one, without end. Whoever shares that side
  // is split there too, in the next round if it was passed already.
  let now = Array.from(index), before = -1;
  while (before !== extra.length) {
    before = extra.length; const next: number[] = [];
    for (let q = 0; q < now.length; q += 3) {
      const todo = [now[q], now[q + 1], now[q + 2]];
      while (todo.length) {
        const c = todo.pop()!, b = todo.pop()!, a = todo.pop()!;
        let P = long(a, b), R = long(b, c), S = long(c, a);
        const p = bad(a, b), r = bad(b, c), s = bad(c, a);
        if (!p && !r && !s) { next.push(a, b, c); continue; }
        // At first the longest bent side will do, and saves cutting straight ones. Not for ever, or there would be slivers again.
        if (Math.max(age(a), age(b), age(c)) < EARLY) { if (!p) P = -1; if (!r) R = -1; if (!s) S = -1; }
        if (P >= R && P >= S) { const m = middle(a, b); todo.push(a, m, c, m, b, c); }
        else if (R >= S) { const m = middle(b, c); todo.push(a, b, m, a, m, c); }
        else { const m = middle(c, a); todo.push(a, b, m, m, b, c); }
      }
    }
    now = next;
  }
  if (!extra.length) return null;
  const all = new Float32Array(v.length + extra.length); all.set(v); all.set(extra, v.length);
  return { v: all, i: new Uint32Array(now) };
}
