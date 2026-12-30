import type { Doc } from './doc.ts';
import { World } from './world.ts';

const difference = (a: Doc, b: Doc) => {
  const had = new Set(a.walls);
  let same = 0;
  for (const w of b.walls) if (had.has(w)) same++;
  return a.seed === b.seed ? a.walls.length + b.walls.length - 2 * same : Infinity;
};

/**
 * Keeps a few recent scenes ready. Clearing the board leaves the finished scene standing by,
 * so undoing that is instant instead of rebuilding every stone.
 */
export class WorldPool {
  world = new World();
  private spare: World[] = [];

  /** Point `world` at this doc. Call world.run() afterwards to finish the work. */
  show(doc: Doc): void {
    const cost = difference(this.world.doc, doc);
    if (cost > 12) {
      const near = this.spare.map((w) => ({ w, d: difference(w.doc, doc) })).sort((a, b) => a.d - b.d)[0];
      const fresh = doc.walls.length;
      if (near && near.d < cost / 2 && near.d <= fresh) this.swap(near.w);
      else if (fresh < cost / 2) this.swap(this.spare.length < 2 ? new World() : this.spare[0]);
    }
    this.world.begin(doc);
  }
  private swap(w: World) {
    this.spare = this.spare.filter((o) => o !== w);
    this.spare.push(this.world);
    this.world = w;
  }
}
