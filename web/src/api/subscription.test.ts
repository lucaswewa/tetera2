import { toEntityId } from '@tetera2/protocol'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { emptyCopy, type DocumentCopy } from './document'
import recorded from './fixtures/doc.json'
import {
  followDocument,
  RESUME_AFTER_MS,
  type FollowStatus,
  type Socket,
  type SocketEvents,
} from './subscription'

// What core 0.2.0 sent (e2e/record-doc.ts), and two snapshots' content by made-up handles.
const changes = recorded.changes
const MIDWAY = 'a'.repeat(64)
const LAST = 'b'.repeat(64)
const content: Record<string, unknown> = {
  [MIDWAY]: recorded.snapshots.midway,
  [LAST]: recorded.snapshots.last,
}
const after = (version: number) => changes.filter((c) => c.version > version)

/** A socket as the core's end sees it. */
class CoreSocket implements Socket {
  readonly sent: unknown[] = []
  closedByPage = false

  constructor(
    readonly url: string,
    private readonly on: SocketEvents,
  ) {}

  send(text: string) {
    this.sent.push(JSON.parse(text))
  }

  close() {
    if (this.closedByPage) return
    this.closedByPage = true
    // A WebSocket says it's closed after it closes, not while.
    queueMicrotask(() => this.on.close(1000, ''))
  }

  accept() {
    this.on.open()
  }

  deliver(message: object) {
    this.on.message(JSON.stringify(message))
  }

  drop(code: number) {
    this.on.close(code, '')
  }
}

let sockets: CoreSocket[]
let fetched: Request[]
let statuses: FollowStatus[]
let copy: DocumentCopy
/** The snapshot fetches not answered yet, when they are held. */
let held: (() => void)[] | undefined

const fetchFn = async (input: RequestInfo | URL, init?: RequestInit) => {
  const request = new Request(input, init)
  fetched.push(request)
  if (held !== undefined) await new Promise<void>((resolve) => held!.push(resolve))
  const handle = new URL(request.url).pathname.split('/').pop()!
  const body = content[handle]
  return body === undefined
    ? new Response('', { status: 404 })
    : new Response(JSON.stringify(body), { headers: { 'Content-Type': 'application/json' } })
}

function follow(token?: string) {
  const endpoint =
    token === undefined ? { url: 'http://127.0.0.1:5000' } : { url: 'http://127.0.0.1:5000', token }
  return followDocument(endpoint, copy, (s) => statuses.push(s), {
    fetchFn,
    openSocket: (url, on) => {
      const socket = new CoreSocket(url, on)
      sockets.push(socket)
      return socket
    },
  })
}

const last = () => sockets[sockets.length - 1]!
const settle = () => vi.advanceTimersByTimeAsync(0)

/** Follows until the copy is the last snapshot's, at version 9. */
async function following() {
  const stop = follow()
  last().accept()
  last().deliver({ type: 'snapshot', version: 9, handle: LAST })
  await settle()
  expect(copy.version).toBe(9)
  return stop
}

beforeEach(() => {
  vi.useFakeTimers()
  sockets = []
  fetched = []
  statuses = []
  copy = emptyCopy()
  held = undefined
})

afterEach(() => {
  vi.useRealTimers()
})

describe('the subscription', () => {
  it('subscribes to doc, after its token, with no version for an empty copy', () => {
    follow('t0k3n')
    expect(last().url).toBe('ws://127.0.0.1:5000/subscription/socket')
    last().accept()
    expect(last().sent).toEqual([
      { authorization: 'Bearer t0k3n' },
      { type: 'subscribe', topic: 'doc', protocol: '0.1' },
    ])
  })

  it('sends no token when the core asks for none', () => {
    follow()
    last().accept()
    expect(last().sent).toEqual([{ type: 'subscribe', topic: 'doc', protocol: '0.1' }])
  })

  it('applies the changes behind a snapshot after its content has come', async () => {
    held = []
    follow('t0k3n')
    last().accept()
    last().deliver({ type: 'snapshot', version: 4, handle: MIDWAY })
    last().deliver({ type: 'changes', changes: after(4) })
    await settle()
    expect(copy.version).toBeUndefined()
    expect(fetched.map((r) => [r.url, r.headers.get('Authorization')])).toEqual([
      [`http://127.0.0.1:5000/data/${MIDWAY}`, 'Bearer t0k3n'],
    ])
    held.forEach((answer) => answer())
    await settle()
    expect(copy.version).toBe(9)
    expect([...copy.entities.keys()].sort()).toEqual([2, 3])
    expect(statuses).toEqual([{ state: 'connecting' }, { state: 'following' }])
  })

  it('resumes since the last version applied once its socket is lost', async () => {
    await following()
    last().drop(1006)
    expect(statuses.at(-1)).toEqual({ state: 'resuming', reason: 'the socket closed: 1006' })
    await vi.advanceTimersByTimeAsync(RESUME_AFTER_MS[0] - 1)
    expect(sockets).toHaveLength(1)
    await vi.advanceTimersByTimeAsync(1)
    last().accept()
    expect(last().sent).toEqual([{ type: 'subscribe', topic: 'doc', since: 9, protocol: '0.1' }])
    // Changes it has applied, sent again, are passed over; the next is applied.
    const removal = changes[8]!
    const next = { ...changes[3]!, version: 10 }
    last().deliver({ type: 'changes', changes: [removal, next] })
    await settle()
    expect(copy.version).toBe(10)
    // Change 4's material, made again at version 10.
    expect(copy.entities.get(toEntityId(2))?.material).toEqual({ color: [1, 0.2, 0], opacity: 0.4 })
    expect(statuses.at(-1)).toEqual({ state: 'following' })
  })

  it('pauses longer each time it fails, and from the first pause once it follows again', async () => {
    await following()
    for (const pause of [...RESUME_AFTER_MS, RESUME_AFTER_MS[4]]) {
      last().drop(1006)
      const before = sockets.length
      await vi.advanceTimersByTimeAsync(pause - 1)
      expect(sockets).toHaveLength(before)
      await vi.advanceTimersByTimeAsync(1)
      expect(sockets).toHaveLength(before + 1)
    }
    last().accept()
    last().deliver({ type: 'changes', changes: [] })
    await settle()
    last().drop(1001)
    await vi.advanceTimersByTimeAsync(RESUME_AFTER_MS[0])
    expect(last().sent).toEqual([])
    last().accept()
    expect(last().sent).toEqual([{ type: 'subscribe', topic: 'doc', since: 9, protocol: '0.1' }])
  })

  it('subscribes again since its version when the core says to resync', async () => {
    await following()
    last().deliver({ type: 'resync' })
    await settle()
    last().drop(1000)
    expect(statuses.at(-1)).toEqual({
      state: 'resuming',
      reason: 'the core said this page fell behind',
    })
    await vi.advanceTimersByTimeAsync(RESUME_AFTER_MS[0])
    last().accept()
    expect(last().sent).toEqual([{ type: 'subscribe', topic: 'doc', since: 9, protocol: '0.1' }])
  })

  it("takes a snapshot again when a change doesn't fit its copy", async () => {
    follow()
    last().accept()
    last().deliver({ type: 'snapshot', version: 4, handle: MIDWAY })
    // Entity 3 is the import's, at version 6: this copy missed it.
    last().deliver({
      type: 'changes',
      changes: [{ ...changes[3]!, version: 5, operations: [{ op: 'entity-removed', id: 3 }] }],
    })
    await settle()
    expect(last().closedByPage).toBe(true)
    expect(statuses.at(-1)).toEqual({
      state: 'resuming',
      reason: "change 5 names entity 3, which this copy hasn't",
    })
    await vi.advanceTimersByTimeAsync(RESUME_AFTER_MS[0])
    last().accept()
    expect(last().sent).toEqual([{ type: 'subscribe', topic: 'doc', protocol: '0.1' }])
    last().deliver({ type: 'snapshot', version: 9, handle: LAST })
    await settle()
    expect([...copy.entities.keys()].sort()).toEqual([2, 3])
  })

  it("subscribes again when a snapshot can't be fetched", async () => {
    follow()
    last().accept()
    last().deliver({ type: 'snapshot', version: 4, handle: 'c'.repeat(64) })
    await settle()
    expect(statuses.at(-1)).toEqual({
      state: 'resuming',
      reason: "the snapshot couldn't be fetched: HTTP 404",
    })
    await vi.advanceTimersByTimeAsync(RESUME_AFTER_MS[0])
    expect(sockets).toHaveLength(2)
  })

  it('is refused by an error, and not tried again', async () => {
    await following()
    last().deliver({
      type: 'error',
      code: 'unsupported-protocol',
      message: 'this core speaks 0.2, not 0.1',
      supported: ['0.2'],
    })
    await settle()
    last().drop(1008)
    expect(statuses.at(-1)).toEqual({
      state: 'refused',
      reason:
        'the core refused the subscription: unsupported-protocol: this core speaks 0.2, not 0.1',
    })
    await vi.advanceTimersByTimeAsync(60_000)
    expect(sockets).toHaveLength(1)
  })

  it("is refused by a message it can't read, or a snapshot of another version", async () => {
    follow()
    last().accept()
    last().deliver({ type: 'hello' })
    await settle()
    expect(statuses.at(-1)).toMatchObject({
      state: 'refused',
      reason: expect.stringContaining("can't read"),
    })

    copy = emptyCopy()
    follow()
    last().accept()
    last().deliver({ type: 'snapshot', version: 5, handle: MIDWAY })
    await settle()
    expect(statuses.at(-1)).toEqual({
      state: 'refused',
      reason: "the snapshot is doc's at 4, not doc's at 5",
    })
    expect(copy.version).toBeUndefined()
  })

  it('does nothing more once stopped', async () => {
    const stop = await following()
    const reported = statuses.length
    stop()
    expect(last().closedByPage).toBe(true)
    last().deliver({ type: 'changes', changes: [{ ...changes[3]!, version: 10 }] })
    await vi.advanceTimersByTimeAsync(60_000)
    expect(copy.version).toBe(9)
    expect(sockets).toHaveLength(1)
    expect(statuses).toHaveLength(reported)
  })
})
