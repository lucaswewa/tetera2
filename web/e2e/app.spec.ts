import { describeRange, SUPPORTED } from '../src/api/compat'
import { env, expect, test } from './builds'

// Each spec names its builds by its tags, and loads the app's page at `home` (e2e/builds.ts).

const BOTH = { tag: ['@browser', '@desktop'] }
const API_VERSION = '/system/api_version'

/** The page's own request for the core's API version. */
const versionAsked = (r: { url(): string; method(): string }) =>
  new URL(r.url()).pathname === API_VERSION && r.method() === 'GET'

test('the app connects to the pinned core', BOTH, async ({ page, home, build }) => {
  const answered = page.waitForResponse((r) => versionAsked(r.request()))
  await page.goto(home)
  const answer = await answered
  expect(answer.status()).toBe(200)
  const version: unknown = await answer.json()
  expect(typeof version).toBe('string')

  await expect(page.getByRole('banner')).toContainText('tetera2')
  await expect(page.getByTestId('host-status')).toHaveText(
    build === 'desktop' ? 'Desktop' : 'Browser',
  )
  await expect(page.getByTestId('core-status')).toHaveText(`Connected, API ${String(version)}`)
  // Whether WebGPU is there depends on the machine; either way the app finds out.
  await expect(page.getByTestId('gpu-status')).not.toHaveText('Checking…')
})

test(
  'the browser build finds the core at its own origin',
  { tag: '@browser' },
  async ({ page, home }) => {
    const asked = page.waitForRequest(versionAsked)
    await page.goto(home)
    const request = await asked
    expect(new URL(request.url()).origin).toBe(new URL(page.url()).origin)
    // Served with `--listen`, as the server bundle is, the core asks for no token.
    expect(await request.headerValue('authorization')).toBeNull()
  },
)

test(
  'the desktop app finds the core its shell started',
  { tag: '@desktop' },
  async ({ page, home }) => {
    const asked = page.waitForRequest(versionAsked)
    await page.goto(home)
    const request = await asked
    // The sidecar, on loopback, with the token the shell read from its ready line (ADR-0004).
    expect(new URL(request.url()).hostname).toBe('127.0.0.1')
    expect(await request.headerValue('authorization')).toMatch(/^Bearer \S+$/)
  },
)

// No core of another API is pinned, so the core's answer is replaced on its way to the page: the
// page and the core are still the real ones. 0.1.0 is core 0.1.0's API; `below` is the first
// version this app doesn't work with.
for (const [age, version] of [
  ['too old', '0.1.0'],
  ['too new', SUPPORTED.below],
] as const) {
  test(
    `a core whose API is ${age} is named, with the versions this app needs`,
    BOTH,
    async ({ page, home }) => {
      await page.route(`**${API_VERSION}`, async (route) => {
        const real = await route.fetch()
        expect(real.status()).toBe(200)
        // The real answer's headers, with its CORS headers for the desktop app's page.
        const headers = real.headers()
        delete headers['content-length']
        await route.fulfill({ status: 200, headers, body: JSON.stringify(version) })
      })
      await page.goto(home)
      await expect(page.getByTestId('core-status')).toHaveText(
        `API ${version} is ${age}: this app needs ${describeRange()}`,
      )
    },
  )
}

// It needs no page, so it runs once, with the browser build's specs.
test('the pinned simulator serves its stage', { tag: '@browser' }, async ({ request }) => {
  const stage = await request.get(`${env('TETERA2_SIMULATOR_URL')}/stage`)
  expect(stage.status()).toBe(200)
  expect(await stage.json()).toMatchObject({ title: 'Stage' })
})
