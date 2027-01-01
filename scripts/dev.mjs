// Starts the game and opens it in the browser. If it is running already, from another window, that one is opened instead.
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const show = (url) => {
  const [cmd, args] = process.platform === 'win32' ? ['cmd', ['/c', 'start', '', url]] : [process.platform === 'darwin' ? 'open' : 'xdg-open', [url]];
  spawn(cmd, args, { stdio: 'ignore', detached: true, windowsHide: true }).on('error', () => { /* No browser to open: the address is printed anyway. */ }).unref();
};
const vite = spawn(process.execPath, [fileURLToPath(new URL('../node_modules/vite/bin/vite.js', import.meta.url)), '--open', ...process.argv.slice(2)], { stdio: ['inherit', 'inherit', 'pipe'] });
let said = '', printed = 0;
vite.stderr.on('data', (d) => { said += d; });
vite.stderr.on('data', () => { if (!said.includes('error when starting dev server')) { process.stderr.write(said.slice(printed)); printed = said.length; } });
vite.on('close', (code) => {
  const text = said.replace(/\x1b\[[0-9;]*m/g, ''), url = /Found another Vite dev process for this project at (http:\/\/\S+) \(PID/.exec(text)?.[1];
  if (url) { console.log(`\n  The game is running already. Opening ${url}\n  To stop it, close the other window it was started from.\n`); show(url); return; }
  if (text.includes('Found another Vite dev process')) { console.log('\n  The game is being started already in another window. Its address is shown there.\n'); return; }
  if (text.includes('error when starting dev server')) process.stderr.write(said.slice(printed));
  process.exitCode = code ?? 0;
});
for (const s of ['SIGINT', 'SIGTERM']) process.on(s, () => vite.kill(s));
