// The session: which host the app runs in, its connection to the core, and its GPU.
import { defineStore } from 'pinia'
import { ref, shallowRef } from 'vue'
import { connect, type Connection } from '../api'
import type { Host } from '../host'
import type { GpuProbe } from '../viewport'

export const useSession = defineStore('session', () => {
  const hostKind = ref<Host['kind']>('browser')
  const connection = shallowRef<Connection | { readonly state: 'connecting' }>({
    state: 'connecting',
  })
  const probe = shallowRef<GpuProbe | { readonly state: 'probing' }>({ state: 'probing' })

  /** Finds the core through the host, then connects to it. */
  async function start(host: Host) {
    hostKind.value = host.kind
    connection.value = { state: 'connecting' }
    try {
      connection.value = await connect(await host.core())
    } catch (e) {
      connection.value = {
        state: 'unreachable',
        reason: e instanceof Error ? e.message : String(e),
      }
    }
  }

  function probed(result: GpuProbe) {
    probe.value = result
  }

  return { hostKind, connection, probe, start, probed }
})
