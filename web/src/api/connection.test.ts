import { describe, expect, it, vi } from 'vitest'
import { API_VERSION_PATH, connect } from './connection'

const answering = (response: Response) => vi.fn<typeof fetch>(async () => response)

describe('connect', () => {
  it('asks for the API version with the token', async () => {
    const fetchFn = answering(Response.json('0.2.3'))
    const connection = await connect({ url: 'http://127.0.0.1:5000', token: 'abc' }, fetchFn)
    expect(connection).toMatchObject({ state: 'connected', apiVersion: '0.2.3' })
    const [url, init] = fetchFn.mock.calls[0] ?? []
    expect(url).toBe(`http://127.0.0.1:5000${API_VERSION_PATH}`)
    expect((init?.headers as Record<string, string>)['Authorization']).toBe('Bearer abc')
  })

  it('refuses a core of another API', async () => {
    const connection = await connect({ url: 'http://core' }, answering(Response.json('0.1.0')))
    expect(connection).toMatchObject({ state: 'incompatible', supported: '>=0.2.0 <0.3.0' })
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
    expect(await connect({ url: 'http://core' }, page)).toMatchObject({ state: 'unreachable' })
  })
})
