import type { Editor, Tool } from './editor.ts';
import type { Storage } from './storage.ts';

const HINTS: Record<Tool, string> = {
  build: 'Drag to draw walls. Click one low for a door, higher for a window. Right-drag to turn.',
  move: 'Drag a wall to slide or bend it, a corner to move just that. Drag a path to slide it, its end to stretch it.',
  erase: 'Click a wall, a path or anything else to take it away.',
  path: 'Drag on the ground to lay stepping stones.',
  brick: 'Drag on the ground to lay a brick road.',
  lamp: 'Click to put up a lamp, drag for a row. Click a lamp to take it away.',
  tree: 'Click to plant a tree, drag for a row. Click a tree to take it away.',
  bush: 'Click to plant a bush, drag for a hedge. Click a bush to take it away.',
  flowers: 'Click for a bed of flowers, drag for a row. Click one to take it away.',
};

export function buildUi(editor: Editor, storage: Storage) {
  const tools = document.getElementById('tools')!, extras = document.getElementById('extras')!, actions = document.getElementById('actions')!, hint = document.getElementById('hint')!;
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
    path: button(extras, 'tool-path', 'Path', 'Path of stepping stones (P)', () => editor.setTool('path')),
    brick: button(extras, 'tool-brick', 'Road', 'Brick road (N)', () => editor.setTool('brick')),
    lamp: button(extras, 'tool-lamp', 'Lamp', 'Lamp (L)', () => editor.setTool('lamp')),
    tree: button(extras, 'tool-tree', 'Tree', 'Tree (T)', () => editor.setTool('tree')),
    bush: button(extras, 'tool-bush', 'Bush', 'Bush (U)', () => editor.setTool('bush')),
    flowers: button(extras, 'tool-flowers', 'Flowers', 'Flower bed (F)', () => editor.setTool('flowers')),
  };
  const lift = button(actions, 'lift', 'Lift roofs', 'Take the roofs off to build inside, or put them back (R)', () => editor.liftRoofs());
  const evening = button(actions, 'evening', 'Evening', 'Light the lamps, or bring back the day (V)', () => editor.setEvening());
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
    undo.disabled = !editor.history.canUndo; redo.disabled = !editor.history.canRedo; clear.disabled = editor.empty;
    lift.setAttribute('aria-pressed', String(editor.view.lifted));
    evening.setAttribute('aria-pressed', String(editor.view.evening));
    hint.textContent = HINTS[editor.tool];
  };
  editor.onNote = (text) => { hint.textContent = text; };
  editor.onChange();
}
