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
    addEventListener('keydown', (e) => { if (e.key === 'Escape') this.close(); });
    addEventListener('resize', () => this.close());
  }
  close() { this.shown = ''; document.getElementById('hint')?.classList.remove('behind'); this.box.hidden = true; }
  show(what: string, by: HTMLElement) {
    let p = this.pages.get(what);
    if (!p) {
      const page = document.createElement('div'), items = (what === 'animal' ? ANIMALS : [what as ThingKind]).flatMap((kind) => Array.from({ length: CHOICES[kind] }, (_, form) => {
        const canvas = document.createElement('canvas'), button = document.createElement('button'), name = nameOf(kind, form);
        canvas.width = canvas.height = 96; button.type = 'button'; button.dataset.kind = kind; button.dataset.form = String(form); button.title = name; button.setAttribute('aria-label', name); button.append(canvas);
        button.addEventListener('click', () => { this.editor.choose(kind, form); button.blur(); }); page.append(button);
        return { kind, form, canvas, button };
      }));
      this.editor.view.portraits(items); this.pages.set(what, (p = { page, items }));
    }
    for (const q of p.items) q.button.setAttribute('aria-pressed', String(q.kind === this.editor.tool && q.form === this.editor.forms[q.kind]));
    this.box.replaceChildren(p.page); this.box.hidden = false; this.shown = what;
    // Beside the button if there is room, else wherever it fits.
    const side = document.getElementById('extras')!.getBoundingClientRect(), b = by.getBoundingClientRect(), most = p.items.length % 5 === 0 ? 5 : p.items.length % 4 === 0 ? 4 : 3;
    // As many side by side as there is room for next to the buttons.
    for (let n = most; n > 1; n--) { p.page.style.setProperty('--n', String(n)); if (side.right + 14 + this.box.offsetWidth <= innerWidth) break; }
    const { width, height } = this.box.getBoundingClientRect(), fit = (v: number, size: number, all: number) => Math.max(6, Math.min(v, all - size - 6));
    this.box.style.left = `${fit(side.right + 8, width, innerWidth)}px`; this.box.style.top = `${fit(b.top + b.height / 2 - height / 2, height, innerHeight)}px`;
    // The explanation waits if the pictures need its place.
    const hint = document.getElementById('hint')!, h = hint.getBoundingClientRect(), c = this.box.getBoundingClientRect();
    hint.classList.toggle('behind', c.right > h.left && c.left < h.right && c.bottom > h.top && c.top < h.bottom);
  }
}
