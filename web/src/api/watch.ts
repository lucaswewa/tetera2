import type { Endpoint } from './client'
import { connect, type Connection } from './connection'

/** Where the core stands, as the page follows it. */
export type CoreStatus =
  | { readonly state: 'connecting' }
  | Connection
  /** It answered, then stopped answering. The page keeps looking for it. */
  | { readonly state: 'gone'; readonly reason: string }

/** How often the core is checked, and looked for again once it's gone. */
export const CHECK_EVERY_MS = 2_000

export interface WatchOptions {
  readonly every?: number
  readonly fetchFn?: typeof fetch
}

/**
 * Connects to the core that `locate` gives, then checks it every `every` milliseconds, telling
 * `report` each time where it stands changes (ADR-0004):
 *
 * - a core that stops answering is `gone`, and is looked for again through `locate`, since the
 *   desktop shell may have started it again on another port, with another token;
 * - a core not found at the start is looked for again too;
 * - a core whose API this app doesn't support isn't checked again.
 *
 * Returns a function that stops the watch.
 */
export function watchCore(
  locate: () => Promise<Endpoint>,
  report: (status: CoreStatus) => void,
  { every = CHECK_EVERY_MS, fetchFn = fetch }: WatchOptions = {},
): () => void {
  let status: CoreStatus = { state: 'connecting' }
  let stopped = false
  let timer: ReturnType<typeof setTimeout> | undefined

  const set = (next: CoreStatus) => {
    status = next
    report(next)
  }

  async function find(): Promise<Connection> {
    try {
      return await connect(await locate(), fetchFn)
    } catch (e) {
      return { state: 'unreachable', reason: e instanceof Error ? e.message : String(e) }
    }
  }

  async function check() {
    const was = status
    let now: CoreStatus =
      was.state === 'connected' ? await connect(was.endpoint, fetchFn) : await find()
    if (stopped) return
    if (now.state === 'unreachable' && (was.state === 'connected' || was.state === 'gone')) {
      now = { state: 'gone', reason: now.reason }
    }
    // A check that finds the core as it was reports nothing.
    if (JSON.stringify(now) !== JSON.stringify(was)) set(now)
    if (now.state !== 'incompatible') timer = setTimeout(() => void check(), every)
  }

  report(status)
  void check()
  return () => {
    stopped = true
    clearTimeout(timer)
  }
}
