// Playwright's configuration (ADR-0005): the browser build, served by Vite's preview server, in
// the Edge that Windows 11 has, the same Chromium as WebView2's, so no browser is downloaded.
// The desktop app's specs, through WebView2's debugging port, come with the first core release.
import { defineConfig } from '@playwright/test'

const PORT = 8392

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
