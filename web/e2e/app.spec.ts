import process from 'node:process'
import { expect, test } from '@playwright/test'
import { describeRange, SUPPORTED } from '../src/api/compat'

// The page is the server bundle's browser build, served by the pinned core, whose URL is the
// specs' base URL (playwright.config.ts).

/** Where `cargo xtask e2e` started the pinned simulator. */
function env(name: string): string {
  const value = process.env[name]
  if (value === undefined || value === '') {
    throw new Error(`${name} isn't set: run the specs with \`cargo xtask e2e\``)
  }
  return value
}

const API_VERSION = '/system/api_version'

test('the browser build, served by the pinned core, connects to it', async ({ page, request }) => {
  // The core's own answer. Served with `--listen`, as the bundle is, it asks for no token.
  const answer = await request.get(API_VERSION)
  expect(answer.status()).toBe(200)
  const version: unknown = await answer.json()
  expect(typeof version).toBe('string')

  const asked = page.waitForRequest((r) => new URL(r.url()).pathname === API_VERSION)
  await page.goto('/')
  // The page asks the core at its own origin.
  expect(new URL((await asked).url()).origin).toBe(new URL(page.url()).origin)
  await expect(page.getByRole('banner')).toContainText('tetera2')
  await expect(page.getByTestId('host-status')).toHaveText('Browser')
  await expect(page.getByTestId('core-status')).toHaveText(`Connected, API ${String(version)}`)
  // Whether this Edge has WebGPU depends on the machine; either way the app finds out.
  await expect(page.getByTestId('gpu-status')).not.toHaveText('Checking�')
})

// No core of another API is pinned, so the core's answer is replaced on its way to the page: the
// page and the core are still the real ones. 0.1.0 is core 0.1.0's API; `below` is the first
// version this app doesn't work with.
for (const [age, version] of [
  ['too old', '0.1.0'],
  ['too new', SUPPORTED.below],
] as const) {
  test(`a core whose API is ${age} is named, with the versions this app needs`, async ({
    page,
  }) => {
    await page.route(`**${API_VERSION}`, async (route) => {
      const real = await route.fetch()
      expect(real.status()).toBe(200)
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify(version),
      })
    })
    await page.goto('/')
    await expect(page.getByTestId('core-status')).toHaveText(
      `API ${version} is ${age}: this app needs ${describeRange()}`,
    )
  })
}

test('the pinned simulator serves its stage', async ({ request }) => {
  const stage = await request.get(`${env('TETERA2_SIMULATOR_URL')}/stage`)
  expect(stage.status()).toBe(200)
  expect(await stage.json()).toMatchObject({ title: 'Stage' })
})
