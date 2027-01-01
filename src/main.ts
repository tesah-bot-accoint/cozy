import { Editor } from './app/editor.ts';
import { Storage } from './app/storage.ts';
import { buildUi } from './app/ui.ts';
import { View } from './render/view.ts';

const view = new View(document.getElementById('view') as HTMLCanvasElement);
const asked = Math.trunc(Number(new URLSearchParams(location.search).get('seed'))), seed = Number.isSafeInteger(asked) && asked ? asked : 7;
const editor = new Editor(view, seed);
const storage = new Storage(editor, seed === 7 ? 'hearthdoodle' : `hearthdoodle:${seed}`);
buildUi(editor, storage);
storage.restore();
view.onFrame = () => editor.tick();

declare global { interface Window { cozy: { view: View; editor: Editor } } }
window.cozy = { view, editor };
