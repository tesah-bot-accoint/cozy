import type { Editor, Tool } from './editor.ts';

const HINTS: Record<Tool, string> = {
  build: 'Drag to draw walls. Click one low for a door, higher for a window. Right-drag to turn.',
  move: 'Drag a wall to slide or bend it. Grab a corner to move just that.',
  erase: 'Click a wall to take it down.',
};

export function buildUi(editor: Editor) {
  const tools = document.getElementById('tools')!, actions = document.getElementById('actions')!, hint = document.getElementById('hint')!;
  const button = (parent: HTMLElement, id: string, label: string, title: string, run: () => void) => {
    const b = document.createElement('button');
    b.id = id; b.textContent = label; b.title = title; b.type = 'button';
    b.addEventListener('click', () => { run(); b.blur(); });
    parent.append(b);
    return b;
  };
  const tool: Record<Tool, HTMLButtonElement> = {
    build: button(tools, 'tool-build', 'Build', 'Build (B)', () => editor.setTool('build')),
    move: button(tools, 'tool-move', 'Move', 'Move (M)', () => editor.setTool('move')),
    erase: button(tools, 'tool-erase', 'Erase', 'Erase (E)', () => editor.setTool('erase')),
  };
  const undo = button(actions, 'undo', 'Undo', 'Undo (Ctrl+Z)', () => editor.undo());
  const redo = button(actions, 'redo', 'Redo', 'Redo (Ctrl+Shift+Z)', () => editor.redo());
  const clear = button(actions, 'clear', 'Clear', 'Take everything down (you can undo this)', () => editor.clear());
  editor.onChange = () => {
    for (const t of Object.keys(tool) as Tool[]) tool[t].setAttribute('aria-pressed', String(editor.tool === t));
    undo.disabled = !editor.history.canUndo; redo.disabled = !editor.history.canRedo; clear.disabled = !editor.doc.walls.length;
    hint.textContent = HINTS[editor.tool];
  };
  editor.onNote = (text) => { hint.textContent = text; };
  editor.onChange();
}
