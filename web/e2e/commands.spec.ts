import type { Request } from '@playwright/test'
import { expect, test } from './builds'

// A command the page sends counts as done only once its change is applied (ADR-0002, decision 3).
// One whose answer is lost is sent again with its key, and the core applies it once (decision 2):
// the spec lets the first request reach the core, then drops its answer on its way back.

const FOLLOWING = /^Following, version \d+$/
const ADD_ENTITY = '**/document/add_entity'

test(
  'a command is sent, acknowledged and applied, and applied once when its answer is lost',
  { tag: ['@browser', '@desktop'] },
  async ({ page, home }) => {
    const sent: Request[] = []
    page.on('request', (request) => {
      if (request.method() === 'POST' && request.url().endsWith('/document/add_entity')) {
        sent.push(request)
      }
    })
    await page.goto(`${home}#/dev/document`)
    // Loaded, not only its hash changed: the desktop app's one page may be as an earlier spec left
    // it, with a core it found too new.
    await page.reload()
    await expect(page.getByTestId('document-status')).toHaveText(FOLLOWING)
    // Only this spec adds markers, and each build has its own core.
    const markers = page
      .getByTestId('document-entities')
      .locator('tbody tr')
      .filter({ hasText: 'marker' })
    const before = await markers.count()
    const add = page.getByTestId('add-marker')
    const latest = page.getByTestId('command').first()

    await add.click()
    await expect(latest).toHaveAttribute('data-state', 'applied')
    await expect(latest.locator('[data-step]')).toHaveText([
      /^Sent at \d+ ms$/,
      /^Acknowledged, version \d+ at \d+ ms$/,
      /^Applied at \d+ ms$/,
    ])
    await expect(markers).toHaveCount(before + 1)

    // The core gets the next one and applies it; its answer is dropped.
    await page.route(
      ADD_ENTITY,
      async (route) => {
        await route.fetch()
        await route.abort('connectionreset')
      },
      { times: 1 },
    )
    await add.click()
    await expect(latest).toHaveAttribute('data-state', 'applied')
    await expect(latest.locator('[data-step]')).toHaveText([
      /^Sent at \d+ ms$/,
      /^Sent again \(2\) at \d+ ms: .+$/,
      /^Acknowledged, version \d+ at \d+ ms$/,
      /^Applied at \d+ ms$/,
    ])
    // Applied once: the core answered the second send as it did the first.
    await expect(markers).toHaveCount(before + 2)
    const [, lost, again] = sent.map((request) => request.postDataJSON() as Record<string, unknown>)
    expect(sent).toHaveLength(3)
    expect(again?.['key'], 'the same key').toBe(lost?.['key'])
    expect(again?.['base'], 'the same base').toBe(lost?.['base'])
  },
)
