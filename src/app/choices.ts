// Pictures to choose from: which tree, which animal, which person.
import type { ThingKind } from '../core/doc.ts';
import { ANIMALS, CHOICES, LOOKS } from '../core/things.ts';
import type { Editor } from './editor.ts';

const TREES = ['Leafy tree', 'Apple tree', 'Blossom tree', 'Fir', 'Palm', 'Palm with golden nuts', 'Cactus', 'Small cactus', 'Savanna tree', 'Pine', 'Snowy pine', 'Snowy fir'];
const nameOf = (kind: ThingKind, form: number) => (kind === 'tree' ? TREES[form] : kind === 'person' ? `${form < LOOKS ? 'Grown-up' : 'Child'} ${(form % LOOKS) + 1}` : `${kind[0].toUpperCase()}${kind.slice(1)} ${form + 1}`);

export class Choices {
  private box = document.createElement('div');
  private pages = new Map<string, { page: HTMLDivElement; items: { kind: ThingKind; form: number; canvas: HTMLCanvasElement; button: HTMLButtonElement }[] }>();
  private editor: Editor;
  shown = '';
  constructor(editor: Editor) {
    this.editor = editor; this.box.id = 'choices'; this.box.hidden = true; this.box.setAttribute('role', 'toolbar'); this.box.setAttribute('aria-label', 'Choose one'); document.body.append(this.box);
    // Any press elsewhere puts the pictures away, and does what it does anyway.
    addEventListener('pointerdown', (e) => { const t = e.target as Element; if (!t.closest?.('#choices, #extras')) this.close(); }, true);
    addEventListener('keydown', (e) => this.key(e), true);
    addEventListener('resize', () => this.close());
  }
  /** Tab goes into the pictures, arrows go from one to the next, Escape leaves. */
  private key(e: KeyboardEvent) {
    // A key held down chooses once: it must not press the button again that gets the focus back.
    if (e.repeat && e.key === 'Enter' && (e.target as Element).closest?.('#choices, #extras')) { e.preventDefault(); return; }
    if (!this.shown || document.querySelector('dialog[open]')) return;
    const at = this.box.contains(document.activeElement), all = [...this.box.querySelectorAll('button')], i = all.indexOf(document.activeElement as HTMLButtonElement);
    if (e.key === 'Escape') { const by = this.by; this.close(); if (at) by?.focus(); return; }
    if (e.key === 'Tab' && !at && !e.shiftKey) (all.find((b) => b.getAttribute('aria-pressed') === 'true') ?? all[0]).focus();
    else if (at && e.key.startsWith('Arrow')) { const n = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -this.wide, ArrowDown: this.wide }[e.key] ?? 0; all[i + n]?.focus(); }
    else return;
    e.preventDefault(); e.stopPropagation();
  }
  private by: HTMLElement | null = null;
  private wide = 1;
  close() { this.shown = ''; this.box.hidden = true; this.makeWay(); }
  /** The explanation waits if the pictures need its place. */
  makeWay() {
    const hint = document.getElementById('hint'); if (!hint) return;
    hint.classList.remove('behind'); const h = hint.getBoundingClientRect(), c = this.box.getBoundingClientRect();
    hint.classList.toggle('behind', !!this.shown && c.right > h.left && c.left < h.right && c.bottom > h.top && c.top < h.bottom);
  }
  show(what: string, by: HTMLElement) {
    let p = this.pages.get(what);
    if (!p) {
      const page = document.createElement('div'), items = (what === 'animal' ? ANIMALS : [what as ThingKind]).flatMap((kind) => Array.from({ length: CHOICES[kind] }, (_, i) => {
        // Each grown-up next to the child of the same looks.
        const form = kind === 'person' ? (i >> 1) + (i % 2) * LOOKS : i;
        const canvas = document.createElement('canvas'), button = document.createElement('button'), name = nameOf(kind, form);
        canvas.width = canvas.height = 96; button.type = 'button'; button.dataset.kind = kind; button.dataset.form = String(form); button.title = name; button.setAttribute('aria-label', name); button.append(canvas);
        button.addEventListener('click', (e) => { this.editor.choose(kind, form); if (e.detail) button.blur(); else this.by?.focus(); }); page.append(button);
        return { kind, form, canvas, button };
      }));
      p = { page, items };
      // While the graphics card is being reset there is nothing to keep: they are drawn again next time.
      if (this.editor.view.portraits(items)) this.pages.set(what, p);
    }
    for (const q of p.items) q.button.setAttribute('aria-pressed', String(q.kind === this.editor.tool && q.form === this.editor.forms[q.kind]));
    this.box.replaceChildren(p.page); this.box.hidden = false; this.shown = what; this.by = by;
    // Tall and narrow beside the buttons, to hide little of the board. Wider where the window is low, if there is room.
    const side = document.getElementById('extras')!.getBoundingClientRect(), b = by.getBoundingClientRect(), all = p.items.length;
    this.wide = 0;
    for (const n of all % 5 === 0 ? [3, 5] : what === 'person' ? [2, 4] : all > 3 ? [2, 3, 4] : [1]) {
      p.page.style.setProperty('--n', String(n));
      if (this.wide && side.right + 14 + this.box.offsetWidth > innerWidth) { p.page.style.setProperty('--n', String(this.wide)); break; }
      this.wide = n; if (this.box.offsetHeight <= innerHeight * (innerHeight < 480 ? 0.5 : 0.62)) break;
    }
    const { width, height } = this.box.getBoundingClientRect(), fit = (v: number, size: number, all: number) => Math.max(6, Math.min(v, all - size - 6));
    this.box.style.left = `${fit(side.right + 8, width, innerWidth)}px`; this.box.style.top = `${fit(b.top + b.height / 2 - height / 2, height, innerHeight)}px`;
    this.makeWay();
  }
}
