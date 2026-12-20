// The document's store: the page's copy of it, which only the subscription changes (T2.1).
import { defineStore } from 'pinia'
import { computed, shallowReactive, shallowRef } from 'vue'
import {
  followDocument,
  type DocumentCopy,
  type Endpoint,
  type Entity,
  type FollowStatus,
  type Job,
} from '../api'

/** Where following stands: before the first core, `idle`. */
export type DocumentStatus = FollowStatus | { readonly state: 'idle' }

export const useDocument = defineStore('document', () => {
  // Reactive maps, so that each change shows; their entities aren't, as they're replaced whole.
  const copy: DocumentCopy = shallowReactive({
    version: undefined,
    entities: shallowReactive(new Map()),
    jobs: shallowReactive(new Map()),
  })
  const status = shallowRef<DocumentStatus>({ state: 'idle' })
  let following: { readonly endpoint: Endpoint; readonly stop: () => void } | undefined

  /**
   * Follows the document at `endpoint`. The copy stays: a core the desktop shell started again,
   * on another port, is subscribed to since the copy's version, and sends a snapshot if it has
   * another document.
   */
  function follow(endpoint: Endpoint) {
    const was = following?.endpoint
    if (was?.url === endpoint.url && was.token === endpoint.token) return
    following?.stop()
    following = {
      endpoint,
      stop: followDocument(endpoint, copy, (next) => {
        status.value = next
      }),
    }
  }

  const version = computed(() => copy.version)
  const entities = computed<Entity[]>(() => [...copy.entities.values()].sort((a, b) => a.id - b.id))
  const jobs = computed<Job[]>(() => [...copy.jobs.values()].sort((a, b) => a.id - b.id))

  return { status, version, entities, jobs, follow }
})
