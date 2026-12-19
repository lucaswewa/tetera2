import type { Host } from './host'
import { localSettings } from './settings'

/** The browser: the core serves the app, so the core is the page's own origin. */
export function browserHost(): Host {
  return {
    kind: 'browser',
    // In development Vite serves the app, and VITE_TETERA2_CORE_URL names the core.
    core: async () => ({ url: import.meta.env.VITE_TETERA2_CORE_URL ?? window.location.origin }),
    settings: localSettings('tetera2.'),
  }
}
