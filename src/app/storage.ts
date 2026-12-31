// Keeps the scene in the browser, and in files when asked.
import type { Editor } from './editor.ts';
import { pack, unpack } from './save.ts';

/** Scenes opened with ?seed=... are kept apart from the usual one. */
export class Storage {
  private timer = 0;
  private kept = '';
  private readonly editor: Editor;
  private readonly key: string;
  constructor(editor: Editor, key: string) {
    this.editor = editor; this.key = key;
    addEventListener('pagehide', () => this.flush());
    document.addEventListener('visibilitychange', () => { if (document.hidden) this.flush(); });
    // Another tab kept a newer scene: show that one here too, or the next edit here would wipe it out.
    addEventListener('storage', (e) => { if (e.key === this.key && e.newValue) this.follow(e.newValue); });
  }

  /** Bring back what was here last time. */
  restore() {
    let text: string | null = null;
    try { text = localStorage.getItem(this.key); } catch { /* Storage is switched off: play on without. */ }
    if (!text) return;
    const h = unpack(text);
    if (h) try { this.editor.load(h); this.kept = text; return; } catch (e) { console.error(e); this.editor.reset(); }
    // Never throw away something that cannot be read: put it aside.
    try { localStorage.setItem(this.key + ':unreadable', text); } catch { /* No room. */ }
    this.editor.onNote('The scene from last time could not be read.');
  }

  private follow(text: string) {
    const h = unpack(text);
    if (!h) return;
    this.editor.load(h);
    this.kept = pack(h);
  }

  /** Save soon, but not in the middle of the edit. */
  touch() { clearTimeout(this.timer); this.timer = window.setTimeout(() => this.flush(), 300); }
  flush() {
    clearTimeout(this.timer);
    const text = pack(this.editor.history);
    if (text === this.kept || (!this.kept && this.editor.history.steps.length === 1)) return;
    try { localStorage.setItem(this.key, text); this.kept = text; } catch { this.editor.onNote('The browser has no room to keep this scene. Use Save to put it in a file.'); }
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
    if (this.editor.doc.walls.length && !confirm('Open this file? It takes the place of the scene on the board.')) return;
    this.editor.load(h);
  }
}
