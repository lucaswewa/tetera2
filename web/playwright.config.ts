// Playwright's configuration (ADR-0005): the browser build in the Edge that Windows 11 has, the
// same Chromium as WebView2's, so no browser is downloaded. `cargo xtask e2e` lays the server
// bundle out and starts its core, which serves the build as it does for a user (ADR-0003); it
// also starts the pinned simulator. The desktop app's specs, through WebView2's debugging port,
// come in T1.3.
import process from 'node:process'
import { defineConfig } from '@playwright/test'

const core = process.env.TETERA2_CORE_URL
if (core === undefined || core === '') {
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
    // The core, which serves the page: the page finds the core at its own origin.
    baseURL: core,
    viewport: { width: 1440, height: 900 },
    reducedMotion: 'reduce',
    trace: 'retain-on-failure',
  },
})
