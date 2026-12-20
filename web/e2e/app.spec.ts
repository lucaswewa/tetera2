import process from 'node:process'
import { expect, test } from '@playwright/test'

/** Where `cargo xtask e2e` started the pinned core and simulator. */
function env(name: string): string {
  const value = process.env[name]
  if (value === undefined || value === '') {
    throw new Error(`${name} isn't set: run the specs with \`cargo xtask e2e\``)
  }
  return value
}

test('the browser build connects to the pinned core', async ({ page, request }) => {
  // The core's own answer, through its URL and its token.
  const answer = await request.get(`${env('TETERA2_CORE_URL')}/system/api_version`, {
    headers: { Authorization: `Bearer ${env('TETERA2_CORE_TOKEN')}` },
  })
  expect(answer.status()).toBe(200)
  const version: unknown = await answer.json()
  expect(typeof version).toBe('string')

  await page.goto('/')
  await expect(page.getByRole('banner')).toContainText('tetera2')
  await expect(page.getByTestId('host-status')).toHaveText('Browser')
  await expect(page.getByTestId('core-status')).toHaveText(`Connected, API ${String(version)}`)
  // Whether this Edge has WebGPU depends on the machine; either way the app finds out.
  await expect(page.getByTestId('gpu-status')).not.toHaveText('Checking…')
})

test('the pinned simulator serves its stage', async ({ request }) => {
  const stage = await request.get(`${env('TETERA2_SIMULATOR_URL')}/stage`)
  expect(stage.status()).toBe(200)
  expect(await stage.json()).toMatchObject({ title: 'Stage' })
})
