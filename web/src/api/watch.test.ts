import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Endpoint } from './client'
import { watchCore, type CoreStatus } from './watch'

const EVERY = 1_000

/** Cores by origin, each answering with its API version; one that's removed refuses. */
function cores(running: Record<string, string>) {
  const versions = new Map(Object.entries(running))
  const fetchFn = vi.fn<typeof fetch>(async (input) => {
    const version = versions.get(new URL((input as Request).url).origin)
    if (version === undefined) throw new TypeError('Failed to fetch')
    return Response.json(version)
  })
  return { versions, fetchFn }
}

/** Watches with `locate`, keeping every status reported. */
function watching(locate: () => Promise<Endpoint>, fetchFn: typeof fetch) {
  const reported: CoreStatus[] = []
  const stop = watchCore(locate, (status) => reported.push(status), { every: EVERY, fetchFn })
  return { reported, stop, states: () => reported.map((s) => s.state) }
}

beforeEach(() => {
  vi.useFakeTimers()
})

afterEach(() => {
  vi.useRealTimers()
})

describe('watchCore', () => {
  it('says a core is gone when it stops answering, then finds it where the host says', async () => {
    const { versions, fetchFn } = cores({ 'http://127.0.0.1:5000': '0.2.0' })
    let at = 'http://127.0.0.1:5000'
    const locate = vi.fn(async () => ({ url: at, token: at.slice(-4) }))
    const { reported, states, stop } = watching(locate, fetchFn)
    await vi.advanceTimersByTimeAsync(0)
    expect(states()).toEqual(['connecting', 'connected'])

    // It answers as before: nothing new is reported, and the host isn't asked again.
    await vi.advanceTimersByTimeAsync(3 * EVERY)
    expect(states()).toEqual(['connecting', 'connected'])
    expect(locate).toHaveBeenCalledTimes(1)

    versions.delete('http://127.0.0.1:5000')
    await vi.advanceTimersByTimeAsync(EVERY)
    expect(reported.at(-1)).toEqual({ state: 'gone', reason: 'Failed to fetch' })

    // The shell starts it again on another port, with another token.
    at = 'http://127.0.0.1:6000'
    versions.set(at, '0.2.0')
    await vi.advanceTimersByTimeAsync(EVERY)
    expect(reported.at(-1)).toMatchObject({
      state: 'connected',
      endpoint: { url: 'http://127.0.0.1:6000', token: '6000' },
      apiVersion: '0.2.0',
    })
    stop()
  })

  it('keeps looking for a core that is gone, with the latest reason', async () => {
    const { versions, fetchFn } = cores({ 'http://core': '0.2.0' })
    let why = ''
    const locate = vi.fn(async () => {
      if (why !== '') throw why
      return { url: 'http://core' }
    })
    const { reported, stop } = watching(locate, fetchFn)
    await vi.advanceTimersByTimeAsync(0)
    versions.delete('http://core')
    await vi.advanceTimersByTimeAsync(EVERY)
    expect(reported.at(-1)).toEqual({ state: 'gone', reason: 'Failed to fetch' })
    // The desktop shell answers with why it didn't start the core again.
    why = 'the core stopped, with exit code 1'
    await vi.advanceTimersByTimeAsync(EVERY)
    expect(reported.at(-1)).toEqual({ state: 'gone', reason: why })
    const calls = locate.mock.calls.length
    await vi.advanceTimersByTimeAsync(2 * EVERY)
    expect(locate.mock.calls.length).toBe(calls + 2)
    stop()
  })

  it("looks again for a core that wasn't there at the start", async () => {
    const { versions, fetchFn } = cores({})
    const { reported, states, stop } = watching(async () => ({ url: 'http://core' }), fetchFn)
    await vi.advanceTimersByTimeAsync(0)
    expect(reported.at(-1)).toEqual({ state: 'unreachable', reason: 'Failed to fetch' })
    versions.set('http://core', '0.2.0')
    await vi.advanceTimersByTimeAsync(EVERY)
    expect(states()).toEqual(['connecting', 'unreachable', 'connected'])
    stop()
  })

  it("doesn't check again a core whose API this app doesn't support", async () => {
    const { fetchFn } = cores({ 'http://core': '0.1.0' })
    const { states } = watching(async () => ({ url: 'http://core' }), fetchFn)
    await vi.advanceTimersByTimeAsync(0)
    expect(states()).toEqual(['connecting', 'incompatible'])
    await vi.advanceTimersByTimeAsync(5 * EVERY)
    expect(fetchFn).toHaveBeenCalledTimes(1)
  })

  it('checks nothing once it is stopped', async () => {
    const { fetchFn } = cores({ 'http://core': '0.2.0' })
    const { stop } = watching(async () => ({ url: 'http://core' }), fetchFn)
    await vi.advanceTimersByTimeAsync(EVERY)
    stop()
    const calls = fetchFn.mock.calls.length
    await vi.advanceTimersByTimeAsync(5 * EVERY)
    expect(fetchFn).toHaveBeenCalledTimes(calls)
  })
})
