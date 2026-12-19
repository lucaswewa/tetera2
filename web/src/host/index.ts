import type { Host } from './host'

export type { CoreLocation, Host, Settings } from './host'

/**
 * The host this build is for. `__TETERA2_HOST__` is a constant of the build, so the other
 * host's import is dropped, and with it, for the browser build, all of Tauri's code.
 */
export async function createHost(): Promise<Host> {
  if (__TETERA2_HOST__ === 'desktop') return (await import('./desktop')).desktopHost()
  return (await import('./browser')).browserHost()
}
