import type { Host } from './host'
import { localSettings } from './settings'

/** The browser: the core serves the app, so the core is the page's own origin. */
export function browserHost(): Host {
  return {
    kind: 'browser',
    core: async () => ({
      url: coreUrl(
        window.location.origin,
        import.meta.env.DEV,
        import.meta.env.VITE_TETERA2_CORE_URL,
      ),
    }),
    settings: localSettings('tetera2.'),
  }
}

/**
 * Where the browser build finds the core. Built, it's the page's own origin: the core serves the
 * build with `--web-root` (ADR-0003), and no other address is baked into it. In development
 * Vite serves the page, so `VITE_TETERA2_CORE_URL` names the core.
 */
export function coreUrl(origin: string, dev: boolean, configured: string | undefined): string {
  const url = dev && configured !== undefined && configured !== '' ? configured : origin
  return url.replace(/\/+$/, '')
}
