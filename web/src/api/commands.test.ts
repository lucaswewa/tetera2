import { toVersion, type Version } from '@tetera2/protocol'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  GIVE_UP_AFTER_MS,
  Lost,
  Refused,
  RESEND_AFTER_MS,
  sendCommand,
  type CommandStatus,
  type CommandTarget,
} from './commands'
import { Fence } from './fence'

const identity = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]
const MARKER = { kind: 'marker', transform: identity, material: { color: [1, 1, 1], opacity: 1 } }
const CORE = { url: 'http://127.0.0.1:5000', token: 'abc' }

/** An invocation as the core answers it. */
const invocation = (status: string, more: object = {}) => ({
  id: '922e179b-3ad1-4a39-9b06-a39bcfe9163d',
  status,
  action: 'add_entity',
  href: 'http://127.0.0.1:5000/action_invocations/922e179b-3ad1-4a39-9b06-a39bcfe9163d',
  timeStarted: null,
  timeRequested: '2026-12-20T14:10:33.159349',
  timeCompleted: null,
  input: {},
  output: null,
  log: [],
  error: null,
  ...more,
})
const created = (status: string, more?: object) =>
  Response.json(invocation(status, more), { status: 201 })
const looked = (status: string, more?: object) => Response.json(invocation(status, more))
const completed = (output: object) => created('completed', { output })

/** The core, as a fetch: each request gets the next answer; a function throws, as a lost one. */
function core(...answers: (Response | (() => never))[]) {
  const requests: Request[] = []
  const fetchFn = vi.fn<typeof fetch>(async (input) => {
    if (!(input instanceof Request)) throw new Error(`fetch was given ${String(input)}`)
    requests.push(input)
    const answer = answers.shift()
    if (answer === undefined) throw new Error(`no answer for ${input.method} ${input.url}`)
    if (typeof answer === 'function') answer()
    return answer as Response
  })
  const bodies = async () =>
    Promise.all(
      requests
        .filter((r) => r.method === 'POST')
        .map(async (r) => (await r.clone().json()) as Record<string, unknown>),
    )
  return { fetchFn, requests, bodies }
}

const lost = () => {
  throw new TypeError('Failed to fetch')
}

/** The page's copy of the document, at `version`, with its fence and a way to apply changes. */
function page(version: number, endpoint: { url: string; token?: string } | null = CORE) {
  const copy: { version: Version | undefined } = { version: toVersion(version) }
  const fence = new Fence(() => copy.version)
  let where = endpoint ?? undefined
  const target: CommandTarget = {
    endpoint: () => where,
    base: () => copy.version ?? 0,
    fence,
  }
  const applyTo = (next: number) => {
    copy.version = toVersion(next)
    fence.moved()
  }
  const moveCore = (next: { url: string; token?: string }) => (where = next)
  return { target, applyTo, moveCore }
}

/** Sends a marker, recording where it stands. */
function sendMarker(target: CommandTarget, fetchFn: typeof fetch, key = 'k1') {
  const statuses: CommandStatus[] = []
  let outcome: { output?: unknown; error?: unknown } | undefined
  const sent = sendCommand(target, 'add_entity', MARKER, (s) => statuses.push(s), {
    key,
    fetchFn,
  }).then(
    (output) => (outcome = { output }),
    (error: unknown) => (outcome = { error }),
  )
  return { statuses, sent, outcome: () => outcome }
}

const settle = () => vi.advanceTimersByTimeAsync(0)

beforeEach(() => {
  vi.useFakeTimers()
})

afterEach(() => {
  vi.useRealTimers()
})

describe('sendCommand', () => {
  it('sends the key and the base, and is done once the change it made is applied', async () => {
    const { target, applyTo } = page(4)
    const { fetchFn, requests, bodies } = core(completed({ version: 5, id: 3 }))
    const command = sendMarker(target, fetchFn)
    await settle()
    expect(command.statuses).toEqual([
      { state: 'sent', attempt: 1 },
      { state: 'acknowledged', version: 5 },
    ])
    expect(command.outcome()).toBeUndefined()
    // The acknowledgement came before its change: the command waits for it.
    applyTo(5)
    await settle()
    expect(command.statuses.at(-1)).toEqual({ state: 'applied', version: 5 })
    expect(command.outcome()).toEqual({ output: { version: 5, id: 3 } })
    expect(requests[0]?.url).toBe('http://127.0.0.1:5000/document/add_entity')
    expect(requests[0]?.headers.get('Authorization')).toBe('Bearer abc')
    expect(await bodies()).toEqual([{ ...MARKER, key: 'k1', base: 4 }])
  })

  it('is applied as soon as it is acknowledged when its change came first', async () => {
    const { target, applyTo } = page(4)
    const { fetchFn } = core(completed({ version: 5, id: 3 }))
    // The subscription applied change 6 while the acknowledgement was on its way.
    const command = sendMarker(target, fetchFn)
    applyTo(6)
    await settle()
    expect(command.statuses).toEqual([
      { state: 'sent', attempt: 1 },
      { state: 'acknowledged', version: 5 },
      { state: 'applied', version: 5 },
    ])
    expect(command.outcome()).toEqual({ output: { version: 5, id: 3 } })
  })

  it('looks at an invocation still running until it completes', async () => {
    const { target, applyTo } = page(0)
    const { fetchFn, requests } = core(
      created('pending'),
      looked('running'),
      looked('completed', { output: { version: 1, id: 1 } }),
    )
    applyTo(1)
    const command = sendMarker(target, fetchFn)
    await vi.advanceTimersByTimeAsync(100)
    expect(command.outcome()).toEqual({ output: { version: 1, id: 1 } })
    expect(requests.map((r) => `${r.method} ${new URL(r.url).pathname}`)).toEqual([
      'POST /document/add_entity',
      'GET /action_invocations/922e179b-3ad1-4a39-9b06-a39bcfe9163d',
      'GET /action_invocations/922e179b-3ad1-4a39-9b06-a39bcfe9163d',
    ])
  })

  it('sends it again, with the same key and base, when its answer is lost', async () => {
    const { target, applyTo } = page(4)
    const { fetchFn, bodies } = core(lost, completed({ version: 5, id: 3 }))
    const command = sendMarker(target, fetchFn)
    await settle()
    // The core applied it, and the page the change it made; the answer never came.
    applyTo(5)
    expect(command.statuses).toEqual([{ state: 'sent', attempt: 1 }])
    await vi.advanceTimersByTimeAsync(RESEND_AFTER_MS[0])
    expect(command.statuses).toEqual([
      { state: 'sent', attempt: 1 },
      { state: 'sent', attempt: 2, reason: 'Failed to fetch' },
      { state: 'acknowledged', version: 5 },
      { state: 'applied', version: 5 },
    ])
    // The base stays the one it was sent with, though the page has moved on since.
    expect(await bodies()).toEqual([
      { ...MARKER, key: 'k1', base: 4 },
      { ...MARKER, key: 'k1', base: 4 },
    ])
  })

  it('sends it again when its invocation is lost, or the core was busy', async () => {
    const { target, applyTo } = page(8)
    applyTo(9)
    const busy = { title: 'Busy', detail: 'the document has 256 commands waiting', status: 500 }
    const { fetchFn, bodies } = core(
      created('pending'),
      new Response(null, { status: 404 }),
      created('error', { error: busy }),
      completed({ version: 9 }),
    )
    const command = sendMarker(target, fetchFn)
    await vi.advanceTimersByTimeAsync(RESEND_AFTER_MS[0] + RESEND_AFTER_MS[1] + 100)
    expect(command.statuses.filter((s) => s.state === 'sent')).toEqual([
      { state: 'sent', attempt: 1 },
      { state: 'sent', attempt: 2, reason: 'its invocation: HTTP 404' },
      { state: 'sent', attempt: 3, reason: 'the document has 256 commands waiting' },
    ])
    expect(command.outcome()).toEqual({ output: { version: 9 } })
    expect((await bodies()).map((b) => b['key'])).toEqual(['k1', 'k1', 'k1'])
  })

  it('sends it again to the core the session finds next', async () => {
    // No core yet: the session hasn't found one.
    const { target, applyTo, moveCore } = page(2, null)
    applyTo(3)
    const { fetchFn, requests } = core(completed({ version: 3 }))
    const command = sendMarker(target, fetchFn)
    await settle()
    expect(command.statuses).toEqual([{ state: 'sent', attempt: 1 }])
    // The desktop shell started the core again, on another port with another token.
    moveCore({ url: 'http://127.0.0.1:6001', token: 'def' })
    await vi.advanceTimersByTimeAsync(RESEND_AFTER_MS[0])
    expect(command.statuses[1]).toEqual({
      state: 'sent',
      attempt: 2,
      reason: 'no core to send it to',
    })
    expect(command.outcome()).toEqual({ output: { version: 3 } })
    expect(requests.map((r) => [r.url, r.headers.get('Authorization')])).toEqual([
      ['http://127.0.0.1:6001/document/add_entity', 'Bearer def'],
    ])
  })

  it('is refused, and not sent again, when the document refuses it', async () => {
    const { target } = page(1)
    const why = {
      title: 'InvocationError',
      detail: 'edit 0 names entity 99, which the document hasn\u2019t',
      status: 500,
    }
    const { fetchFn } = core(created('pending'), looked('error', { error: why }))
    const command = sendMarker(target, fetchFn)
    await vi.advanceTimersByTimeAsync(100)
    expect(command.statuses.at(-1)).toEqual({ state: 'refused', reason: why.detail })
    expect(command.outcome()?.error).toBeInstanceOf(Refused)
    await vi.advanceTimersByTimeAsync(GIVE_UP_AFTER_MS)
    expect(fetchFn).toHaveBeenCalledTimes(2)
  })

  it("is refused when the core can't read it, or acknowledges no version", async () => {
    const invalid = { detail: [{ loc: ['body', 'transform'], msg: 'Field required' }] }
    const { target } = page(1)
    const unread = sendMarker(target, core(Response.json(invalid, { status: 422 })).fetchFn)
    const noVersion = sendMarker(target, core(completed({ id: 3 })).fetchFn)
    await settle()
    expect(unread.statuses.at(-1)).toEqual({
      state: 'refused',
      reason: "the core can't read it: body.transform: Field required",
    })
    expect(noVersion.statuses.at(-1)).toEqual({
      state: 'refused',
      reason: 'its acknowledgement has no version: {"id":3}',
    })
  })

  it('takes the output itself from a core that waits for its actions', async () => {
    const { target } = page(5)
    const { fetchFn } = core(Response.json({ version: 5, id: 2 }))
    const command = sendMarker(target, fetchFn)
    await settle()
    expect(command.outcome()).toEqual({ output: { version: 5, id: 2 } })
  })

  it(`counts as lost when no answer comes in ${GIVE_UP_AFTER_MS / 1000} s`, async () => {
    const { target } = page(1)
    const { fetchFn } = core(...Array.from({ length: 20 }, () => lost))
    const command = sendMarker(target, fetchFn)
    await vi.advanceTimersByTimeAsync(GIVE_UP_AFTER_MS + 4_000)
    expect(command.statuses.at(-1)).toEqual({
      state: 'lost',
      reason: 'not acknowledged in 30 s: Failed to fetch',
    })
    expect(command.outcome()?.error).toBeInstanceOf(Lost)
    // At 0 s, then after 0.25, 0.5, 1, 2 and 4 s, then every 4 s: the 12th, at 31.75 s, is the
    // first after 30 s.
    expect(fetchFn).toHaveBeenCalledTimes(12)
  })
})
