import { Editor } from './app/editor.ts';
import { buildUi } from './app/ui.ts';
import { View } from './render/view.ts';

const view = new View(document.getElementById('view') as HTMLCanvasElement);
const seed = Number(new URLSearchParams(location.search).get('seed')) || 7;
const editor = new Editor(view, seed);
buildUi(editor);
view.onFrame = () => editor.tick();

declare global { interface Window { cozy: { view: View; editor: Editor } } }
window.cozy = { view, editor };
