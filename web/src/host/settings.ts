import type { Settings } from './host'

/**
 * Settings in the page's local storage, each key under `prefix`. A browser that refuses
 * storage, in a private window, keeps nothing and fails nothing.
 */
export function localSettings(
  prefix: string,
  storage: Storage | undefined = globalStorage(),
): Settings {
  return {
    get(key) {
      try {
        return storage?.getItem(prefix + key) ?? undefined
      } catch {
        return undefined
      }
    },
    set(key, value) {
      try {
        storage?.setItem(prefix + key, value)
      } catch {
        // Kept for this visit only: nothing to tell the reader.
      }
    },
  }
}

function globalStorage(): Storage | undefined {
  try {
    return localStorage
  } catch {
    return undefined
  }
}
