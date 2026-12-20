// The subscription: the page follows the document as it changes, and resumes where it left off
// (ADR-0002, decision 4; tetera2-protocol's docs/protocol.md, The subscription).
import {
  PROTOCOL,
  decodeServerMessage,
  decodeSnapshot,
  encodeClientMessage,
  type Handle,
  type ServerMessage,
} from '@tetera2/protocol'
import type { Endpoint } from './client'
import { apply, Diverged, resetTo, type DocumentCopy } from './document'

/** Where the subscription stands. */
export type FollowStatus =
  | { readonly state: 'connecting' }
  /** Subscribed: the copy is the document at its version, and follows it. */
  | { readonly state: 'following' }
  /** The socket was lost, or the core said to resync: subscribing again, after a pause. */
  | { readonly state: 'resuming'; readonly reason: string }
  /** The core refused the subscription, or sent what this page can't read: not tried again. */
  | { readonly state: 'refused'; readonly reason: string }

/** The subscription's socket, as a WebSocket is, so that its tests can hand it a fake. */
export interface Socket {
  send(text: string): void
  close(): void
}

/** What a socket tells its opener. */
export interface SocketEvents {
  open(): void
  message(data: string | Uint8Array): void
  close(code: number, reason: string): void
}

export type OpenSocket = (url: string, on: SocketEvents) => Socket

/** The pauses before subscribing again, one after another; the last repeats. */
export const RESUME_AFTER_MS = [250, 500, 1_000, 2_000, 4_000] as const

/** How long a snapshot's content has to come. */
const SNAPSHOT_WITHIN_MS = 30_000

export interface FollowOptions {
  readonly fetchFn?: typeof fetch
  readonly openSocket?: OpenSocket
  /** Called each time the copy has applied changes or a snapshot: the fence's cue (T2.2). */
  readonly onApplied?: () => void
}

/** A browser's WebSocket, as a {@link Socket}. */
export const openWebSocket: OpenSocket = (url, on) => {
  const socket = new WebSocket(url)
  socket.binaryType = 'arraybuffer'
  socket.addEventListener('open', () => on.open())
  socket.addEventListener('message', (event: MessageEvent<string | ArrayBuffer>) =>
    on.message(typeof event.data === 'string' ? event.data : new Uint8Array(event.data)),
  )
  socket.addEventListener('close', (event) => on.close(event.code, event.reason))
  return { send: (text) => socket.send(text), close: () => socket.close(1000) }
}

/**
 * Follows the document at `endpoint` into `copy`, telling `report` each time where the
 * subscription stands changes:
 *
 * - **it subscribes to `doc`,** with the endpoint's token in the socket's first message, as a
 *   browser must, then `since` the copy's version, if it has one;
 * - **each message is handled after the one before it:** a snapshot's content is fetched before
 *   the changes that came behind it are applied, and only changes newer than the copy's version
 *   are ({@link apply});
 * - **a lost socket, or `resync`, subscribes again,** `since` the copy's version, after a pause;
 *   a change the copy can't take subscribes again with no version, for a snapshot;
 * - **an `error`,** or a message this page can't read, is a refusal, not tried again.
 *
 * Returns a function that stops it.
 */
export function followDocument(
  endpoint: Endpoint,
  copy: DocumentCopy,
  report: (status: FollowStatus) => void,
  { fetchFn = fetch, openSocket = openWebSocket, onApplied }: FollowOptions = {},
): () => void {
  const url = new URL('/subscription/socket', endpoint.url)
  url.protocol = url.protocol === 'https:' ? 'wss:' : 'ws:'
  let socket: Socket | undefined
  let status: FollowStatus = { state: 'connecting' }
  let stopped = false
  let pauses = 0
  let timer: ReturnType<typeof setTimeout> | undefined
  /** Why the socket is being closed, when this page closes it. */
  let closing: string | undefined

  const set = (next: FollowStatus) => {
    if (JSON.stringify(next) === JSON.stringify(status)) return
    status = next
    report(next)
  }

  function open() {
    // Each socket's messages are handled in order, one after another; a socket that has been
    // left handles nothing more.
    let queue = Promise.resolve()
    const mine: Socket = openSocket(url.href, {
      open: () => {
        if (endpoint.token !== undefined) {
          mine.send(JSON.stringify({ authorization: `Bearer ${endpoint.token}` }))
        }
        const since = copy.version
        mine.send(
          encodeClientMessage({
            type: 'subscribe',
            topic: 'doc',
            protocol: PROTOCOL,
            ...(since === undefined ? {} : { since }),
          }),
        )
      },
      message: (data) => {
        queue = queue
          .then(() => (socket === mine ? handle(mine, data) : undefined))
          .catch((e: unknown) => refuse(mine, describe(e)))
      },
      close: (code, reason) => {
        if (socket !== mine) return
        socket = undefined
        if (stopped || status.state === 'refused') return
        resume(closing ?? `the socket closed: ${code}${reason ? `, ${reason}` : ''}`)
      },
    })
    socket = mine
    closing = undefined
  }

  async function handle(mine: Socket, data: string | Uint8Array) {
    let message: ServerMessage
    try {
      message = decodeServerMessage(data)
    } catch (e) {
      return refuse(mine, `the core sent what this page can't read: ${describe(e)}`)
    }
    switch (message.type) {
      case 'snapshot': {
        let content
        try {
          content = decodeSnapshot(await fetchSnapshot(message.handle))
        } catch (e) {
          return leave(mine, `the snapshot couldn't be fetched: ${describe(e)}`)
        }
        if (socket !== mine) return
        if (content.topic !== 'doc' || content.version !== message.version) {
          return refuse(
            mine,
            `the snapshot is ${content.topic}'s at ${content.version}, not doc's at ${message.version}`,
          )
        }
        resetTo(copy, content)
        onApplied?.()
        return followed()
      }
      case 'changes': {
        let applied = false
        try {
          for (const change of message.changes) applied = apply(copy, change) || applied
        } catch (e) {
          if (!(e instanceof Diverged)) throw e
          // Subscribed again with no version, the core sends a snapshot, which replaces it.
          copy.version = undefined
          return leave(mine, e.message)
        } finally {
          // The changes before the one refused are applied: a command may wait on one of them.
          if (applied) onApplied?.()
        }
        return followed()
      }
      case 'resync':
        // The core closes the socket: subscribing again, since the copy's version.
        closing = 'the core said this page fell behind'
        return
      case 'error':
        return refuse(
          mine,
          `the core refused the subscription: ${message.code}: ${message.message}`,
        )
    }
  }

  async function fetchSnapshot(handle: Handle): Promise<string> {
    const headers: Record<string, string> = {}
    if (endpoint.token !== undefined) headers['Authorization'] = `Bearer ${endpoint.token}`
    const answer = await fetchFn(new URL(`/data/${handle}`, endpoint.url), {
      headers,
      signal: AbortSignal.timeout(SNAPSHOT_WITHIN_MS),
    })
    if (!answer.ok) throw new Error(`HTTP ${answer.status}`)
    return answer.text()
  }

  function followed() {
    pauses = 0
    set({ state: 'following' })
  }

  /** Closes this socket, to subscribe again. */
  function leave(mine: Socket, reason: string) {
    closing = reason
    mine.close()
  }

  function refuse(mine: Socket, reason: string) {
    set({ state: 'refused', reason })
    mine.close()
  }

  function resume(reason: string) {
    set({ state: 'resuming', reason })
    const pause = RESUME_AFTER_MS[Math.min(pauses, RESUME_AFTER_MS.length - 1)]
    pauses += 1
    timer = setTimeout(() => {
      if (!stopped) open()
    }, pause)
  }

  report(status)
  open()
  return () => {
    stopped = true
    clearTimeout(timer)
    const mine = socket
    socket = undefined
    mine?.close()
  }
}

function describe(e: unknown): string {
  return e instanceof Error ? e.message : String(e)
}
