// Keeps the scene in the browser, and in files when asked.
import type { Doc } from '../core/doc.ts';
import type { Editor } from './editor.ts';
import { merge } from './merge.ts';
import { pack, unpack } from './save.ts';

/** Scenes opened with ?seed=... are kept apart from the usual one. */
export class Storage {
  private timer = 0;
  private kept = '';
  /** The scene as it was when this tab and the kept one last agreed. */
  private synced: Doc;
  private slow = false;
  private readonly seed: number;
  private readonly editor: Editor;
  private readonly key: string;
  constructor(editor: Editor, key: string) {
    this.editor = editor; this.key = key; this.synced = editor.doc; this.seed = editor.doc.seed;
    addEventListener('pagehide', () => this.flush());
    addEventListener('blur', () => this.flush());
    document.addEventListener('visibilitychange', () => { if (document.hidden) this.flush(); });
    // Another tab kept a newer scene: show that one here too, or the next edit here would wipe it out.
    // The news can be out of date by the time it gets here, so look at what is kept now.
    addEventListener('storage', (e) => { const there = e.key === this.key && this.read(); if (there && there !== this.kept) this.follow(there); });
  }

  /** Bring back what was here last time. */
  restore() {
    const text = this.read(); // Nothing if storage is switched off: play on without.
    if (!text) return;
    const h = unpack(text);
    if (h) try { this.editor.load(h); this.kept = text; this.synced = h.doc; return; } catch (e) { console.error(e); this.editor.reset(); }
    // Never throw away something that cannot be read: put it aside.
    try { localStorage.setItem(this.key + ':unreadable', text); } catch { /* No room. */ }
    this.editor.onNote('The scene from last time could not be read.');
  }

  private read() { try { return localStorage.getItem(this.key); } catch { return null; } }

  /** Take over what another tab kept. Changes made here that it does not know yet are made again on top. */
  private follow(text: string) {
    const h = unpack(text);
    if (!h) return;
    const theirs = h.doc;
    h.push(merge(this.synced, this.editor.doc, theirs));
    this.kept = text; this.synced = theirs;
    this.editor.follow(h);
  }

  /** Save as soon as the edit is over, but not after every single one if that takes long. */
  touch() { clearTimeout(this.timer); this.timer = window.setTimeout(() => this.flush(), this.slow ? 300 : 20); }
  flush() {
    clearTimeout(this.timer);
    const t = performance.now();
    let text = pack(this.editor.history);
    if (text === this.kept || (!this.kept && this.editor.history.steps.length === 1 && this.editor.doc.seed === this.seed)) return;
    const there = this.read();
    if (there && there !== this.kept) { this.follow(there); clearTimeout(this.timer); text = pack(this.editor.history); }
    for (;;) {
      try { localStorage.setItem(this.key, text); break; } catch (e) {
        if ((e as DOMException).name === 'SecurityError') { this.editor.onNote('The browser does not allow keeping this scene. Use Save to put it in a file.'); return; }
        // Only a history that is itself too long is worth shortening. The scene and the way back to an empty board stay.
        if (text.length < 1e6 || !this.editor.history.shorten()) { this.editor.onNote('The browser has no room to keep this scene. Use Save to put it in a file.'); return; }
        this.editor.onNote('This scene has a very long history. Its oldest steps can no longer be undone.');
        text = pack(this.editor.history);
      }
    }
    this.kept = text; this.synced = this.editor.doc;
    this.slow = performance.now() - t > 4;
  }

  download() {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([pack(this.editor.history)], { type: 'application/json' }));
    a.download = 'hearthdoodle.json';
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 10000);
  }
  async open(file: File) {
    const h = unpack(await file.text());
    if (!h) { this.editor.onNote(`${file.name} is not a scene that can be opened.`); return; }
    if (this.editor.history.steps.length > 1 && !confirm('Open this file? It takes the place of the scene on the board, and of everything you could undo or redo.')) return;
    this.editor.load(h);
  }
}
