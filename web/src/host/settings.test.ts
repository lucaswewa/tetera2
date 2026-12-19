import { describe, expect, it } from 'vitest'
import { localSettings } from './settings'

describe('localSettings', () => {
  it('keeps values under its prefix', () => {
    const settings = localSettings('t2.', window.localStorage)
    settings.set('theme', 'dark')
    expect(settings.get('theme')).toBe('dark')
    expect(window.localStorage.getItem('t2.theme')).toBe('dark')
    expect(settings.get('missing')).toBeUndefined()
  })

  it('fails nothing when storage is refused', () => {
    const refusing = {
      getItem: () => {
        throw new Error('denied')
      },
      setItem: () => {
        throw new Error('denied')
      },
    } as unknown as Storage
    const settings = localSettings('t2.', refusing)
    expect(() => settings.set('theme', 'dark')).not.toThrow()
    expect(settings.get('theme')).toBeUndefined()
  })
})
