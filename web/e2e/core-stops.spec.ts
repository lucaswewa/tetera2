import fs from 'node:fs'
import path from 'node:path'
import process from 'node:process'
import type { Request } from '@playwright/test'
import { env, expect, test } from './builds'

// The page checks its core while it runs, and says when it's gone (ADR-0004). In the desktop
// app the sidecar is the pinned core through xtask's stand-in, which asks the shell to start it
// again, with exit code 75, when the core ends; while its hold file exists, it waits before
// asking (xtask/src/e2e/restarting.rs).

const API_VERSION = '/system/api_version'
const CONNECTED = /^Connected, API \d+\.\d+\.\d+$/
// The page checks its core every 2 s (`CHECK_EVERY_MS`), so a change shows by the next check.
const CHECKED = { timeout: 10_000 }

/** The page's own request for the core's API version: its first, and each check after. */
const versionAsked = (r: Request) =>
  new URL(r.url()).pathname === API_VERSION && r.method() === 'GET'

test(
  'a core that stops answering is named, and found again when it answers',
  { tag: ['@browser', '@desktop'] },
  async ({ page, home }) => {
    await page.goto(home)
    const status = page.getByTestId('core-status')
    await expect(status).toHaveText(CONNECTED)
    // The core is real; its answers are refused on their way to the page.
    await page.route(`**${API_VERSION}`, (route) => route.abort('connectionrefused'))
    await expect(status).toHaveText('Stopped answering', CHECKED)
    await page.unroute(`**${API_VERSION}`)
    await expect(status).toHaveText(CONNECTED, CHECKED)
  },
)

test(
  'the shell starts again a core that asks it to, and the page finds it there',
  { tag: '@desktop' },
  async ({ page, home }) => {
    const asked: Request[] = []
    const record = (r: Request) => {
      if (versionAsked(r)) asked.push(r)
    }
    page.on('request', record)
    await page.goto(home)
    const status = page.getByTestId('core-status')
    await expect(status).toHaveText(CONNECTED)
    const before = asked.at(-1)
    expect(before).toBeDefined()

    const tokens = env('TETERA2_DESKTOP_TOKENS')
    const hold = env('TETERA2_E2E_HOLD')
    fs.writeFileSync(hold, '')
    try {
      const names = fs.readdirSync(tokens).filter((name) => /^core-\d+\.token$/.test(name))
      expect(names, 'one core, by its token').toHaveLength(1)
      const name = names[0] ?? ''
      // Ended as a crash ends it. It can't remove its token, so the spec does.
      process.kill(Number(/\d+/.exec(name)?.[0]))
      fs.rmSync(path.join(tokens, name))
      await expect(status).toHaveText('Stopped answering', CHECKED)
    } finally {
      fs.rmSync(hold, { force: true })
    }

    // The stand-in asks to be started again; the shell starts the core on another port, with
    // another token, and the page asks the shell where it is.
    await expect(status).toHaveText(CONNECTED, { timeout: 15_000 })
    page.off('request', record)
    const after = asked.at(-1)
    expect(new URL(after?.url() ?? '').port).not.toBe(new URL(before?.url() ?? '').port)
    expect(await after?.headerValue('authorization')).toMatch(/^Bearer \S+$/)
    expect(await after?.headerValue('authorization')).not.toBe(
      await before?.headerValue('authorization'),
    )
  },
)
