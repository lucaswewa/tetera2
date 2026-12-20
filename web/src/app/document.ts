// The document's store: the page's copy of it, which only the subscription changes (T2.1), and
// the commands the page sends, each done once the page has applied its change (T2.2).
import { defineStore } from 'pinia'
import { computed, shallowReactive, shallowRef } from 'vue'
import {
  Fence,
  followDocument,
  newKey,
  sendCommand,
  type CommandInput,
  type CommandName,
  type CommandOutput,
  type CommandStatus,
  type DocumentCopy,
  type Endpoint,
  type Entity,
  type FollowStatus,
  type Job,
} from '../api'

/** Where following stands: before the first core, `idle`. */
export type DocumentStatus = FollowStatus | { readonly state: 'idle' }

/** A command the page sent, and each state it has been in, in ms since it was sent. */
export interface SentCommand {
  readonly key: string
  readonly name: CommandName
  readonly steps: readonly (CommandStatus & { readonly at: number })[]
}

/** How many commands the store keeps, the latest first. */
const KEPT = 20

export const useDocument = defineStore('document', () => {
  // Reactive maps, so that each change shows; their entities aren't, as they're replaced whole.
  const copy: DocumentCopy = shallowReactive({
    version: undefined,
    entities: shallowReactive(new Map()),
    jobs: shallowReactive(new Map()),
  })
  const status = shallowRef<DocumentStatus>({ state: 'idle' })
  let following: { readonly endpoint: Endpoint; readonly stop: () => void } | undefined
  // One fence for the copy, whichever core it follows: versions only go up.
  const fence = new Fence(() => copy.version)
  const commands = shallowReactive<SentCommand[]>([])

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
      stop: followDocument(
        endpoint,
        copy,
        (next) => {
          status.value = next
        },
        { onApplied: () => fence.moved() },
      ),
    }
  }

  /**
   * Sends the command `name` to the core the copy follows, based on the copy's version. Resolves
   * with its acknowledgement once the copy has applied the change it made; rejects if the core
   * refuses it, or never acknowledges it. {@link commands} shows where it stands.
   */
  function send<N extends CommandName>(name: N, input: CommandInput<N>): Promise<CommandOutput<N>> {
    const key = newKey()
    const steps = shallowReactive<(CommandStatus & { readonly at: number })[]>([])
    commands.unshift({ key, name, steps })
    commands.splice(KEPT)
    const sent = performance.now()
    return sendCommand(
      // Asked at each attempt: the core may have moved since.
      { endpoint: () => following?.endpoint, base: () => copy.version ?? 0, fence },
      name,
      input,
      (step) => steps.push({ ...step, at: Math.round(performance.now() - sent) }),
      { key },
    )
  }

  const version = computed(() => copy.version)
  const entities = computed<Entity[]>(() => [...copy.entities.values()].sort((a, b) => a.id - b.id))
  const jobs = computed<Job[]>(() => [...copy.jobs.values()].sort((a, b) => a.id - b.id))

  return { status, version, entities, jobs, commands, follow, send }
})
