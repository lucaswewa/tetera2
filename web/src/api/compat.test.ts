import { describe, expect, it } from 'vitest'
import { describeRange, isSupported, parseVersion } from './compat'

describe('compat', () => {
  it('reads releases only', () => {
    expect(parseVersion('0.1.2')).toEqual([0, 1, 2])
    expect(parseVersion(' 10.20.30 ')).toEqual([10, 20, 30])
    expect(parseVersion('0.1')).toBeUndefined()
    expect(parseVersion('v0.1.0')).toBeUndefined()
    expect(parseVersion('0.1.0-alpha')).toBeUndefined()
  })

  it('accepts a version from min up to, not including, below', () => {
    const range = { min: '0.1.0', below: '0.2.0' }
    expect(isSupported('0.1.0', range)).toBe(true)
    expect(isSupported('0.1.9', range)).toBe(true)
    expect(isSupported('0.0.9', range)).toBe(false)
    expect(isSupported('0.2.0', range)).toBe(false)
    expect(isSupported('nonsense', range)).toBe(false)
    expect(describeRange(range)).toBe('>=0.1.0 <0.2.0')
  })
})
