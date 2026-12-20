// Playwright's configuration (ADR-0005): the specs, in each build their tags name (e2e/builds.ts).
// `cargo xtask e2e` starts what they run against:
// - the server bundle's core, which serves the browser build as it does for a user (ADR-0003);
//   the browser project opens it in the Edge that Windows 11 has, so no browser is downloaded;
// - the desktop app, whose window's WebView2 the desktop project connects to;
// - the pinned simulator.
import process from 'node:process'
import { defineConfig } from '@playwright/test'
import { type BuildOption, DESKTOP_ORIGIN } from './e2e/builds'

const core = process.env.TETERA2_CORE_URL
if (core === undefined || core === '' || !process.env.TETERA2_DESKTOP_CDP) {
  throw new Error(
    'The end-to-end specs run against a core and the desktop app: `cargo xtask e2e` starts them, then the specs.',
  )
}

export default defineConfig<object, BuildOption>({
  testDir: 'e2e',
  fullyParallel: true,
  forbidOnly: true,
  retries: 0,
  reporter: [['list']],
  use: {
    viewport: { width: 1440, height: 900 },
    reducedMotion: 'reduce',
    trace: 'retain-on-failure',
  },
  projects: [
    {
      name: 'browser',
      grep: /@browser/,
      // The core serves the page: the page finds the core at its own origin.
      use: { app: 'browser', channel: 'msedge', baseURL: core },
    },
    {
      name: 'desktop',
      grep: /@desktop/,
      // One window, so one spec at a time.
      fullyParallel: false,
      workers: 1,
      use: { app: 'desktop', baseURL: DESKTOP_ORIGIN },
    },
    {
      // A spec tagged for no build would run in neither: here it fails, and says so.
      name: 'no build',
      grepInvert: /@browser|@desktop/,
    },
  ],
})
