import { spawn } from 'node:child_process';
import { expect, it } from 'vitest';

// Reported by the one who plays: a second `npm run dev` ended in a page of red errors.
it('starting the game twice shows the one that is running', async () => {
  const run = () => { const p = spawn(process.execPath, ['scripts/dev.mjs', '--port', '4396'], { stdio: ['ignore', 'pipe', 'pipe'], env: { ...process.env, BROWSER: 'none' } }), r = { p, out: '', err: '', code: undefined as number | null | undefined }; p.stdout.on('data', (d) => { r.out += d; }); p.stderr.on('data', (d) => { r.err += d; }); p.on('close', (c) => { r.code = c; }); return r; };
  const first = run();
  try {
    await expect.poll(() => first.out, { timeout: 20000 }).toContain('4396');
    const second = run(); await expect.poll(() => second.code, { timeout: 20000 }).toBe(0);
    expect(second.out).toContain('running already'); expect(second.out).toMatch(/http:\/\/\S+4396/); expect(second.err).not.toContain('Error');
  } finally { first.p.kill('SIGTERM'); await expect.poll(() => first.code, { timeout: 10000 }).not.toBe(undefined); }
});
