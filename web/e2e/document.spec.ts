import { randomUUID } from 'node:crypto'
import type { Page, WebSocketRoute } from '@playwright/test'
import { expect, test, type Build } from './builds'

// The page follows the document on the core's subscription, and resumes where it left off when
// its socket is lost (ADR-0002, decision 4). The spec sends the core its commands from Node, as
// another client would, and cuts the page's socket on its way to the core.

const FOLLOWING = /^Following, version (\d+)$/

interface Core {
  readonly url: string
  readonly token?: string
}

/** The page's core: the page's own origin in the browser build; the shell's sidecar's. */
async function coreOf(page: Page, build: Build, home: string): Promise<Core> {
  if (build === 'browser') return { url: new URL(home).origin }
  return page.evaluate(() => {
    const tauri = (globalThis as unknown as { __TAURI_INTERNALS__: { invoke(c: string): unknown } })
      .__TAURI_INTERNALS__
    return tauri.invoke('core_endpoint') as Promise<Core>
  })
}

/** Adds an entity of `kind`, as a command of another client's. */
async function addEntity(core: Core, kind: string) {
  const identity = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]
  const answer = await fetch(`${core.url}/document/add_entity`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...(core.token === undefined ? {} : { Authorization: `Bearer ${core.token}` }),
    },
    body: JSON.stringify({
      key: randomUUID(),
      base: 0,
      kind,
      transform: identity,
      material: { color: [0.5, 0.5, 0.5], opacity: 1 },
    }),
  })
  expect(answer.ok, `add_entity: HTTP ${answer.status}`).toBe(true)
}

test(
  'the document follows its core, and resumes after its socket is lost',
  { tag: ['@browser', '@desktop'] },
  async ({ page, home, build }) => {
    // The page's subscriptions, through the spec: what each sent, a way to cut the latest, and a
    // gate that holds the next one from the core until the spec opens it.
    const subscribes: { since?: number }[] = []
    let cut = () => {}
    let held: Promise<void> | undefined
    await page.routeWebSocket(/\/subscription\/socket$/, (socket: WebSocketRoute) => {
      // The page's socket opens at once; what it sends waits here until the core's is open.
      const waiting: (string | Buffer)[] = []
      let core: WebSocketRoute | undefined
      socket.onMessage((message) => {
        const sent = JSON.parse(message.toString()) as { type?: string; since?: number }
        if (sent.type === 'subscribe') subscribes.push(sent)
        if (core === undefined) waiting.push(message)
        else core.send(message)
      })
      cut = () => {
        void socket.close({ code: 4000, reason: 'cut by the spec' })
        void core?.close()
      }
      const gate = held ?? Promise.resolve()
      held = undefined
      void gate.then(() => {
        core = socket.connectToServer()
        for (const message of waiting.splice(0)) core.send(message)
      })
    })

    await page.goto(`${home}#/dev/document`)
    // Loaded, not only its hash changed, as the desktop app's page may already be at home: the
    // route above is in the page's WebSocket from its load.
    await page.reload()
    const status = page.getByTestId('document-status')
    const rows = page.getByTestId('document-entities').locator('tbody tr')
    await expect(status).toHaveText(FOLLOWING)
    const core = await coreOf(page, build, home)
    const first = `spec-${randomUUID().slice(0, 8)}`
    await addEntity(core, first)
    await expect(rows.filter({ hasText: first })).toHaveCount(1)
    const applied = Number(FOLLOWING.exec((await status.textContent()) ?? '')?.[1])

    // Cut: the page subscribes again, held from the core while another command is applied.
    const before = subscribes.length
    let open = () => {}
    held = new Promise<void>((resolve) => (open = resolve))
    cut()
    await expect(status).toHaveText('Resuming')
    await expect.poll(() => subscribes.length).toBe(before + 1)
    const second = `spec-${randomUUID().slice(0, 8)}`
    await addEntity(core, second)
    await expect(status).toHaveText('Resuming')
    await expect(rows.filter({ hasText: second })).toHaveCount(0)

    open()
    await expect(rows.filter({ hasText: second })).toHaveCount(1)
    await expect(rows.filter({ hasText: first })).toHaveCount(1)
    await expect(status).toHaveText(FOLLOWING)
    expect(subscribes[before - 1]?.since, 'the one cut, with nothing at first').toBeUndefined()
    expect(subscribes[before]?.since, 'the next, since the last version applied').toBe(applied)
  },
)
