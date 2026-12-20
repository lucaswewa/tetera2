// The builds a spec runs in (ADR-0003, decision 8), named by its tags: `@browser`, the browser
// build in Playwright's own Edge, served by the core; `@desktop`, the desktop app, through its
// window's WebView2, which `cargo xtask e2e` started with a debugging port. Each build's project
// runs the specs tagged for it (playwright.config.ts), with this `test`'s fixtures.
import process from 'node:process'
import { test as base } from '@playwright/test'

export { expect } from '@playwright/test'

export type Build = 'browser' | 'desktop'

/** The desktop app's page origin: Tauri's, on Windows. */
export const DESKTOP_ORIGIN = 'http://tauri.localhost'

/** A variable that `cargo xtask e2e` sets. */
export function env(name: string): string {
  const value = process.env[name]
  if (value === undefined || value === '') {
    throw new Error(`${name} isn't set: run the specs with \`cargo xtask e2e\``)
  }
  return value
}

/** The option each project sets in playwright.config.ts: the build it runs specs in. */
export interface BuildOption {
  app: Build | undefined
}

export const test = base.extend<
  {
    /** The build this run of the spec is in. */
    build: Build
    /** The app's page: the core's in the browser build, the window's in the desktop app. */
    home: string
  },
  BuildOption
>({
  app: [undefined, { option: true, scope: 'worker' }],
  build: [
    async ({ app }, use) => {
      if (app === undefined) {
        throw new Error('This spec names no build it runs in: tag it @browser, @desktop or both.')
      }
      await use(app)
    },
    { auto: true },
  ],
  home: async ({ baseURL }, use) => use(new URL('/', baseURL).href),
  // The desktop app's WebView2 is connected to, not launched. Edge is launched as Playwright's
  // own `browser` launches it, with the project's channel.
  browser: [
    async ({ playwright, app }, use) => {
      const browser =
        app === 'desktop'
          ? await playwright.chromium.connectOverCDP(env('TETERA2_DESKTOP_CDP'))
          : await playwright.chromium.launch()
      await use(browser)
      // For the desktop app, this disconnects: xtask closes its window.
      await browser.close()
    },
    { scope: 'worker' },
  ],
  // The desktop app's one context and its window's page, which its specs share, one at a time.
  // In the browser build, a context of each spec's own, with the project's options, as
  // Playwright applies them to every context.
  context: async ({ browser, build }, use) => {
    if (build === 'desktop') {
      const context = browser.contexts()[0]
      if (context === undefined) throw new Error("the desktop app's WebView2 has no context")
      await use(context)
      return
    }
    const context = await browser.newContext()
    await use(context)
    await context.close()
  },
  page: async ({ context, build }, use) => {
    if (build === 'browser') {
      await use(await context.newPage())
      return
    }
    const page =
      context.pages().find((p) => p.url().startsWith(DESKTOP_ORIGIN)) ??
      (await context.waitForEvent('page'))
    await use(page)
    // What a spec routed mustn't reach the next one.
    await page.unrouteAll({ behavior: 'wait' })
  },
})
