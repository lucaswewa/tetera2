// The session: which host the app runs in, its connection to the core, and its GPU.
import { defineStore } from 'pinia'
import { ref, shallowRef } from 'vue'
import { watchCore, type CoreStatus } from '../api'
import type { Host } from '../host'
import type { GpuProbe } from '../viewport'

export const useSession = defineStore('session', () => {
  const hostKind = ref<Host['kind']>('browser')
  const connection = shallowRef<CoreStatus>({ state: 'connecting' })
  const probe = shallowRef<GpuProbe | { readonly state: 'probing' }>({ state: 'probing' })
  let stopWatching: (() => void) | undefined

  /**
   * Finds the core through the host and connects to it, then follows it while the app runs: the
   * host is asked again when it's gone, as the desktop shell may have started it again.
   */
  function start(host: Host) {
    hostKind.value = host.kind
    stopWatching?.()
    stopWatching = watchCore(
      () => host.core(),
      (status) => {
        connection.value = status
      },
    )
  }

  function probed(result: GpuProbe) {
    probe.value = result
  }

  return { hostKind, connection, probe, start, probed }
})
