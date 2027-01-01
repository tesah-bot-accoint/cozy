import { placeOf, regionOf } from '../core/land.ts';
import type { ThingKind } from '../core/doc.ts';
import { Choices } from './choices.ts';
import { LandMap } from './map.ts';
import { part } from '../core/daytime.ts';
import { ANIMALS } from '../core/things.ts';
import type { Editor, Tool } from './editor.ts';
import type { Storage } from './storage.ts';

const animal = (name: string) => `Click to add a ${name}, and it goes for a stroll. Click a ${name} to take it away.`;
const TURN = matchMedia('(hover: none) and (pointer: coarse)').matches ? 'Two fingers turn and zoom.' : 'Right-drag to turn, arrow keys to travel.';
const HINTS: Record<Tool, string> = {
  build: `Drag to draw walls. Click one low for a door, higher for a window. ${TURN}`,
  move: 'Drag a wall to slide or bend it, a corner to move just that. Drag a path to slide it, its end to stretch it.',
  erase: 'Click a wall, a path or anything else to take it away.',
  path: 'Drag on the ground to lay stepping stones.',
  brick: 'Drag on the ground to lay a brick road.',
  lamp: 'Click to put up a lamp, drag for a row. Click a lamp to take it away.',
  tree: 'Click to plant a tree, drag for a row. Click a tree to take it away.',
  bush: 'Click to plant a bush, drag for a hedge. Click a bush to take it away.',
  flowers: 'Click for a bed of flowers, drag for a row. Click one to take it away.',
  cat: animal('cat'), dog: animal('dog'), hen: animal('hen'), sheep: animal('sheep'), rabbit: animal('rabbit'),
  person: 'Click to add someone, and they go for a stroll. Click someone to take them away.',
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
  const choices = new Choices(editor);
  /** Take up this tool and show what there is to choose from. The same button again puts the pictures away. */
  const pick = (what: string, kind?: ThingKind) => { const shut = choices.shown === what; if (kind) editor.setTool(kind); else editor.setAnimal(); if (!shut) choices.show(what, document.getElementById(`tool-${what}`)!); };
  editor.onPick = pick;
  const tool: Partial<Record<Tool, HTMLButtonElement>> = {
    build: button(tools, 'tool-build', 'Build', 'Build (B)', () => editor.setTool('build')),
    move: button(tools, 'tool-move', 'Move', 'Move (M)', () => editor.setTool('move')),
    erase: button(tools, 'tool-erase', 'Erase', 'Erase (E)', () => editor.setTool('erase')),
    path: button(extras, 'tool-path', 'Path', 'Path of stepping stones (P)', () => editor.setTool('path')),
    brick: button(extras, 'tool-brick', 'Road', 'Brick road (N)', () => editor.setTool('brick')),
    lamp: button(extras, 'tool-lamp', 'Lamp', 'Lamp (L)', () => editor.setTool('lamp')),
    tree: button(extras, 'tool-tree', 'Tree', 'Tree (T)', () => pick('tree', 'tree')),
    bush: button(extras, 'tool-bush', 'Bush', 'Bush (U)', () => pick('bush', 'bush')),
    flowers: button(extras, 'tool-flowers', 'Flowers', 'Flower bed (F)', () => pick('flowers', 'flowers')),
  };
  const animals = button(extras, 'tool-animal', 'Animal', 'Animal (A)', () => pick('animal'));
  tool.person = button(extras, 'tool-person', 'Person', 'Person (H)', () => pick('person', 'person'));
  const lift = button(actions, 'lift', 'Lift roofs', 'Take the roofs off to build inside, or put them back (R)', () => editor.liftRoofs());
  const evening = button(actions, 'evening', 'Evening', 'Hurry on to the evening, or to the next day (V)', () => editor.setEvening());
  const map = new LandMap((to) => editor.goTo(to));
  editor.showMap = () => map.show(placeOf(editor.doc), regionOf(editor.doc));
  button(actions, 'map-open', 'Map', 'Map of the land: move your village (G)', () => editor.openMap());
  const undo = button(actions, 'undo', 'Undo', 'Undo (Ctrl+Z)', () => editor.undo());
  const redo = button(actions, 'redo', 'Redo', 'Redo (Ctrl+Shift+Z)', () => editor.redo());
  const clear = button(actions, 'clear', 'Clear', 'Take everything down (you can undo this)', () => editor.clear());
  const file = document.createElement('input');
  file.type = 'file'; file.id = 'file'; file.accept = '.json,application/json'; file.hidden = true;
  file.addEventListener('change', () => { const f = file.files?.[0]; file.value = ''; if (f) void storage.open(f); });
  actions.append(file);
  button(actions, 'save', 'Save', 'Save the scene as a file', () => storage.download());
  button(actions, 'open', 'Open', 'Open a saved scene', () => file.click());
  // Explanations at the bottom, for those who want them.
  let tips = true; try { tips = localStorage.getItem('hearthdoodle:tips') !== 'off'; } catch { /* Not kept. */ }
  const tipsButton = button(actions, 'tips', 'Tips', 'Show or hide the explanations (I)', () => editor.toggleTips());
  editor.toggleTips = () => { tips = !tips; try { localStorage.setItem('hearthdoodle:tips', tips ? 'on' : 'off'); } catch { /* Not kept. */ } explain(); };
  let quiet = 0;
  const explain = () => { clearTimeout(quiet); tipsButton.setAttribute('aria-pressed', String(tips)); hint.textContent = tips ? HINTS[editor.tool] : ''; choices.makeWay(); };
  // The time of day: a slider from sunrise round to sunrise, and a button that holds the clock.
  const clock = document.createElement('div'), time = document.createElement('input');
  clock.id = 'clock'; clock.setAttribute('role', 'group'); clock.setAttribute('aria-label', 'Time of day'); actions.append(clock);
  const hold = button(clock, 'hold', '', '', () => editor.runClock());
  time.type = 'range'; time.id = 'time'; time.min = '0'; time.max = '999'; time.step = '1'; time.title = 'Time of day: slide to sunrise, day, sunset or night'; time.setAttribute('aria-label', 'Time of day');
  time.addEventListener('input', () => { editor.view.time = +time.value / 1000; });
  // After a drag the shortcuts work again. Those who came with the keyboard stay on the slider.
  // Only the press that took hold of the sun can let go of it. A menu would swallow the release, so there is none.
  let holder: number | null = null;
  const letGo = () => { if (holder !== null) { holder = null; editor.view.grabbed = false; time.blur(); } };
  time.addEventListener('contextmenu', (e) => e.preventDefault());
  const take = (id: number) => { if (holder === null) { holder = id; editor.view.rest(); editor.view.grabbed = true; } };
  time.addEventListener('pointerdown', (e) => { if (e.button === 0) take(e.pointerId); });
  // With another mouse button down already, the left one is only heard of in the older mouse events.
  let mouse = 1;
  time.addEventListener('pointerdown', (e) => { if (e.pointerType === 'mouse') mouse = e.pointerId; });
  time.addEventListener('mousedown', (e) => { if (e.button === 0) take(mouse); });
  addEventListener('mouseup', (e) => { if (e.button === 0 && holder === mouse) letGo(); }, true);
  for (const end of ['pointerup', 'pointercancel'] as const) addEventListener(end, (e) => { if (e.pointerId === holder) letGo(); }, true);
  addEventListener('pointermove', (e) => { if (e.pointerId === holder && !e.buttons) letGo(); }, true);
  addEventListener('blur', letGo);
  time.addEventListener('keydown', (e) => {
    const way = { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1 }[e.key];
    if (way) { e.preventDefault(); editor.view.time = Math.max(0, Math.min(999, +time.value + 10 * way)) / 1000; }
  });
  clock.append(time);
  const NAMES = { sunrise: 'Sunrise', day: 'Day', sunset: 'Sunset', night: 'Night' };
  editor.view.onClock = () => {
    const v = editor.view, at = String(Math.min(999, Math.floor(v.time * 1000 + 1e-6))), run = v.running || v.hurrying;
    if (time.value !== at) time.value = at;
    time.setAttribute('aria-valuetext', NAMES[part(v.time)[0]]);
    if (hold.dataset.run !== String(run)) { hold.dataset.run = String(run); hold.title = run ? 'Hold the time of day (C)' : 'Let time go by (C)'; hold.setAttribute('aria-label', hold.title); }
    const late = String(v.evening); if (evening.getAttribute('aria-pressed') !== late) evening.setAttribute('aria-pressed', late);
  };
  editor.onChange = () => {
    storage.touch();
    for (const t of Object.keys(tool) as Tool[]) tool[t]!.setAttribute('aria-pressed', String(editor.tool === t));
    const pet = (ANIMALS as string[]).includes(editor.tool);
    animals.setAttribute('aria-pressed', String(pet)); animals.textContent = pet ? editor.tool[0].toUpperCase() + editor.tool.slice(1) : 'Animal';
    undo.disabled = !editor.history.canUndo; redo.disabled = !editor.history.canRedo; clear.disabled = editor.empty;
    lift.setAttribute('aria-pressed', String(editor.view.lifted));
    editor.view.onClock();
    choices.close(); explain();
    if (map.open) map.mark(placeOf(editor.doc), regionOf(editor.doc));
  };
  // Without the explanations, news shows for a moment only.
  editor.onNote = (text) => { clearTimeout(quiet); hint.textContent = text; if (!tips) quiet = window.setTimeout(explain, 4000); };
  editor.onChange();
}
