import { describe, expect, it, vi } from 'vitest'
import { API_VERSION_PATH, connect } from './connection'

const answering = (response: Response) => vi.fn<typeof fetch>(async () => response)

/** The request that reached `fetch`: the typed client hands it a `Request`. */
function sent(fetchFn: ReturnType<typeof answering>): Request {
  const input = fetchFn.mock.calls[0]?.[0]
  if (!(input instanceof Request)) throw new Error(`fetch was given ${String(input)}`)
  return input
}

describe('connect', () => {
  it('asks for the API version with the token', async () => {
    const fetchFn = answering(Response.json('0.2.3'))
    const connection = await connect({ url: 'http://127.0.0.1:5000', token: 'abc' }, fetchFn)
    expect(connection).toMatchObject({ state: 'connected', apiVersion: '0.2.3' })
    const request = sent(fetchFn)
    expect(request.method).toBe('GET')
    expect(request.url).toBe(`http://127.0.0.1:5000${API_VERSION_PATH}`)
    expect(request.headers.get('Authorization')).toBe('Bearer abc')
    expect(request.headers.get('Accept')).toBe('application/json')
  })

  it('sends no token when the host has none, as the browser build has none', async () => {
    const fetchFn = answering(Response.json('0.2.3'))
    await connect({ url: 'http://core' }, fetchFn)
    expect(sent(fetchFn).headers.has('Authorization')).toBe(false)
  })

  it('refuses a core whose API is too old or too new, and says which', async () => {
    const old = await connect({ url: 'http://core' }, answering(Response.json('0.1.0')))
    expect(old).toMatchObject({
      state: 'incompatible',
      apiVersion: '0.1.0',
      place: 'too-old',
      supported: '>=0.2.0 <0.3.0',
    })
    const young = await connect({ url: 'http://core' }, answering(Response.json('0.3.0')))
    expect(young).toMatchObject({ state: 'incompatible', apiVersion: '0.3.0', place: 'too-new' })
  })

  it("refuses an API version that isn't one", async () => {
    const odd = await connect({ url: 'http://core' }, answering(Response.json('0.3.0-alpha')))
    expect(odd).toEqual({
      state: 'unreachable',
      reason: 'not a tetera2 core: its API version, "0.3.0-alpha", isn\'t MAJOR.MINOR.PATCH',
    })
    const object = await connect({ url: 'http://core' }, answering(Response.json({ v: '0.2.0' })))
    expect(object).toEqual({ state: 'unreachable', reason: 'not a tetera2 core: no API version' })
  })

  it('says why there is no core', async () => {
    const refused = vi.fn<typeof fetch>(async () => {
      throw new TypeError('Failed to fetch')
    })
    expect(await connect({ url: 'http://core' }, refused)).toEqual({
      state: 'unreachable',
      reason: 'Failed to fetch',
    })
    const missing = answering(new Response('no', { status: 404 }))
    expect(await connect({ url: 'http://core' }, missing)).toEqual({
      state: 'unreachable',
      reason: 'HTTP 404',
    })
    const page = answering(new Response('<!doctype html>', { status: 200 }))
    expect(await connect({ url: 'http://core' }, page)).toEqual({
      state: 'unreachable',
      reason: 'not a tetera2 core: its answer is not JSON',
    })
  })
})
