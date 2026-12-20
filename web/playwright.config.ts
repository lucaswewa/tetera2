// Playwright's configuration (ADR-0005): the browser build, served by Vite's preview server, in
// the Edge that Windows 11 has, the same Chromium as WebView2's, so no browser is downloaded.
// The specs run against the pinned core and simulator, which `cargo xtask e2e` starts; the
// preview server hands the page's requests for the core to it (vite.config.ts). The desktop
// app's specs, through WebView2's debugging port, come in T1.3.
import process from 'node:process'
import { defineConfig } from '@playwright/test'

const PORT = 8392

if (!process.env.TETERA2_CORE_URL) {
  throw new Error(
    'The end-to-end specs run against a core: `cargo xtask e2e` starts the pinned core and simulator, then the specs.',
  )
}

export default defineConfig({
  testDir: 'e2e',
  fullyParallel: true,
  forbidOnly: true,
  retries: 0,
  reporter: [['list']],
  use: {
    channel: 'msedge',
    baseURL: `http://localhost:${PORT}`,
    viewport: { width: 1440, height: 900 },
    reducedMotion: 'reduce',
    trace: 'retain-on-failure',
  },
  webServer: {
    command: `npm run build:browser && npm run preview -- --port ${PORT} --strictPort`,
    url: `http://localhost:${PORT}`,
    reuseExistingServer: false,
    timeout: 120_000,
  },
})
