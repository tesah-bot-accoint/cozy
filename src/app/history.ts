import type { Doc } from '../core/doc.ts';

/** Undo is simply a list of docs: docs never change, so going back is exact. */
export class History {
  steps: Doc[];
  at = 0;
  constructor(start: Doc) { this.steps = [start]; }
  get doc() { return this.steps[this.at]; }
  get canUndo() { return this.at > 0; }
  get canRedo() { return this.at < this.steps.length - 1; }
  push(doc: Doc) {
    if (doc === this.doc) return;
    this.steps.length = this.at + 1;
    this.steps.push(doc); this.at++;
  }
  undo() { if (this.canUndo) this.at--; return this.doc; }
  redo() { if (this.canRedo) this.at++; return this.doc; }
}
