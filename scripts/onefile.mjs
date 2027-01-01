// Puts the built game into one file that opens with a double click: node scripts/onefile.mjs
import { readFileSync, writeFileSync } from 'node:fs';
let html = readFileSync('dist/index.html', 'utf8'), css = '', js = '';
html = html.replace(/<link[^>]*rel="stylesheet"[^>]*href="\.\/([^"]+)"[^>]*>/g, (_, f) => { css += readFileSync('dist/' + f, 'utf8'); return ''; });
html = html.replace(/<script[^>]*src="\.\/([^"]+)"[^>]*><\/script>/g, (_, f) => { js += readFileSync('dist/' + f, 'utf8'); return ''; });
if (!css || !js) throw new Error('Run "npm run build" first.');
js = js.replaceAll('</script', '<\\/script').replaceAll('<!--', '<\\!--');
html = html.replace('</head>', () => `<style>${css}</style></head>`).replace('</body>', () => `<script type="module">${js}</script></body>`);
writeFileSync('Hearthdoodle.html', html);
