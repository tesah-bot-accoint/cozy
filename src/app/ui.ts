import type { Editor, Tool } from './editor.ts';
import type { Storage } from './storage.ts';

const HINTS: Record<Tool, string> = {
  build: 'Drag to draw walls. Click one low for a door, higher for a window. Right-drag to turn.',
  move: 'Drag a wall to slide or bend it. Grab a corner to move just that.',
  erase: 'Click a wall to take it down.',
};

export function buildUi(editor: Editor, storage: Storage) {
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
  const lift = button(actions, 'lift', 'Lift roofs', 'Take the roofs off to build inside, or put them back (R)', () => editor.liftRoofs());
  const undo = button(actions, 'undo', 'Undo', 'Undo (Ctrl+Z)', () => editor.undo());
  const redo = button(actions, 'redo', 'Redo', 'Redo (Ctrl+Shift+Z)', () => editor.redo());
  const clear = button(actions, 'clear', 'Clear', 'Take everything down (you can undo this)', () => editor.clear());
  const file = document.createElement('input');
  file.type = 'file'; file.id = 'file'; file.accept = '.json,application/json'; file.hidden = true;
  file.addEventListener('change', () => { const f = file.files?.[0]; file.value = ''; if (f) void storage.open(f); });
  actions.append(file);
  button(actions, 'save', 'Save', 'Save the scene as a file', () => storage.download());
  button(actions, 'open', 'Open', 'Open a saved scene', () => file.click());
  editor.onChange = () => {
    storage.touch();
    for (const t of Object.keys(tool) as Tool[]) tool[t].setAttribute('aria-pressed', String(editor.tool === t));
    undo.disabled = !editor.history.canUndo; redo.disabled = !editor.history.canRedo; clear.disabled = !editor.doc.walls.length;
    lift.setAttribute('aria-pressed', String(editor.view.lifted));
    hint.textContent = HINTS[editor.tool];
  };
  editor.onNote = (text) => { hint.textContent = text; };
  editor.onChange();
}
