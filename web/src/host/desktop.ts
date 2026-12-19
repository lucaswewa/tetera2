import { invoke } from '@tauri-apps/api/core'
import type { CoreLocation, Host } from './host'
import { localSettings } from './settings'

/** The desktop shell: it starts the core as its sidecar and says where it is (ADR-0004). */
export function desktopHost(): Host {
  return {
    kind: 'desktop',
    core: () => invoke<CoreLocation>('core_endpoint'),
    settings: localSettings('tetera2.'),
  }
}
