import { describe, expect, it } from 'vitest'
import { coreUrl } from './browser'

describe('coreUrl', () => {
  const origin = 'http://127.0.0.1:5000'

  it("is the page's own origin in a build, whatever was configured", () => {
    expect(coreUrl(origin, false, undefined)).toBe(origin)
    expect(coreUrl(origin, false, 'http://elsewhere:9000')).toBe(origin)
  })

  it("is the configured core in development, or else the page's origin", () => {
    expect(coreUrl('http://localhost:8390', true, origin)).toBe(origin)
    expect(coreUrl('http://localhost:8390', true, undefined)).toBe('http://localhost:8390')
    expect(coreUrl('http://localhost:8390', true, '')).toBe('http://localhost:8390')
  })

  it('drops a trailing slash, as paths are added to it', () => {
    expect(coreUrl(origin, true, 'http://127.0.0.1:5000/')).toBe(origin)
  })
})
