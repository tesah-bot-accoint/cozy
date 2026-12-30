import { existsSync } from 'node:fs';
import { defineConfig } from '@playwright/test';

// Some machines come with a browser at this path; otherwise run `npx playwright install chromium` once.
const local = '/opt/pw-browsers/chromium';
const port = 4391;

export default defineConfig({
  testDir: 'e2e',
  timeout: 90_000,
  workers: 3,
  fullyParallel: true,
  reporter: 'list',
  use: {
    baseURL: `http://localhost:${port}`,
    viewport: { width: 1000, height: 700 },
    contextOptions: { reducedMotion: 'reduce' },
    launchOptions: { executablePath: existsSync(local) ? local : undefined, args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] },
  },
  webServer: { command: `npm run build && npx vite preview --port ${port} --strictPort`, port, reuseExistingServer: false, timeout: 120_000 },
});
