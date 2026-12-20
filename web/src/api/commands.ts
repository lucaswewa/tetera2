// Commands: the core's actions that change the document, sent through the generated client with
// a key and the version they were based on, and done only once their change is applied (ADR-0002,
// decisions 2, 3 and 6).
import { coreClient, type CoreClient, type Endpoint } from './client'
import type { Fence } from './fence'
import type { components, paths } from './generated/core'

/** The document's commands: the `document` Thing's actions. */
export type CommandName =
  'add_entity' | 'set_transform' | 'set_material' | 'remove_entity' | 'import'

type Post<N extends CommandName> = paths[`/document/${N}`]['post']
type Body<N extends CommandName> = Post<N>['requestBody']['content']['application/json']

/** What a command takes, past its key and its base, which sending gives it. */
export type CommandInput<N extends CommandName> = Omit<Body<N>, 'key' | 'base'>

/** A command's acknowledgement: the version it made, and what else its action says. */
export type CommandOutput<N extends CommandName> =
  Post<N>['responses'][200]['content']['application/json']

/** Where a command stands. */
export type CommandStatus =
  /** Sent, and not acknowledged yet; `reason` says why it was sent again. */
  | { readonly state: 'sent'; readonly attempt: number; readonly reason?: string }
  /** The core applied it, making `version`; the page hasn't applied that change yet. */
  | { readonly state: 'acknowledged'; readonly version: number }
  /** Done: the page has applied the change it made. */
  | { readonly state: 'applied'; readonly version: number }
  /** The core refused it: it changed nothing, and isn't sent again. */
  | { readonly state: 'refused'; readonly reason: string }
  /** No acknowledgement came, however often it was sent: it may or may not have been applied. */
  | { readonly state: 'lost'; readonly reason: string }

/** The core refused the command. */
export class Refused extends Error {
  override name = 'Refused'
}

/** The command was never acknowledged. */
export class Lost extends Error {
  override name = 'Lost'
}

/** The pauses before sending a command again, one after another; the last repeats. */
export const RESEND_AFTER_MS = [250, 500, 1_000, 2_000, 4_000] as const

/** How long a command is sent again before it counts as lost. */
export const GIVE_UP_AFTER_MS = 30_000

/** The pauses between looks at an invocation still running: commands take milliseconds. */
const LOOK_AFTER_MS = [10, 20, 50, 100, 200, 500] as const

/** How long the core has to answer each request. */
const ANSWER_WITHIN_MS = 10_000

/** Where a command goes, and what it waits for. */
export interface CommandTarget {
  /** The core to send it to, asked at each attempt, as it may have moved; none if not known. */
  endpoint(): Endpoint | undefined
  /** The version of the last change the page applied, or 0: what the command was based on. */
  base(): number
  /** The page's copy of the document reaching a version. */
  readonly fence: Fence
}

export interface SendOptions {
  /** The command's key; a new one by default. */
  readonly key?: string
  readonly fetchFn?: typeof fetch
}

/**
 * Sends the command `name`, and resolves with its acknowledgement once the page has applied the
 * change it made, telling `report` where it stands each time that changes:
 *
 * - **sent,** with a key and the version of the last change the page applied;
 * - **acknowledged** with the version the command made, once its invocation is completed;
 * - **applied,** once the page's copy of the document has that version ({@link Fence}).
 *
 * A command whose answer is lost, or that the core was too busy to take, is sent again with the
 * same key and base, after a pause, so the core applies it once. One the core refuses rejects with
 * {@link Refused}; one never acknowledged in {@link GIVE_UP_AFTER_MS}, with {@link Lost}.
 */
export async function sendCommand<N extends CommandName>(
  target: CommandTarget,
  name: N,
  input: CommandInput<N>,
  report: (status: CommandStatus) => void,
  { key = newKey(), fetchFn = fetch }: SendOptions = {},
): Promise<CommandOutput<N>> {
  const body = { ...input, key, base: target.base() }
  const until = Date.now() + GIVE_UP_AFTER_MS
  let reason: string | undefined
  for (let attempt = 1; ; attempt += 1) {
    report({ state: 'sent', attempt, ...(reason === undefined ? {} : { reason }) })
    const outcome = await send(target.endpoint(), `/document/${name}`, body, until, fetchFn)
    switch (outcome.kind) {
      case 'acknowledged': {
        const version = outcome.output.version
        report({ state: 'acknowledged', version })
        await target.fence.reached(version)
        report({ state: 'applied', version })
        return outcome.output as CommandOutput<N>
      }
      case 'refused':
        report({ state: 'refused', reason: outcome.reason })
        throw new Refused(outcome.reason)
      case 'again':
        if (Date.now() >= until) {
          const lost = `not acknowledged in ${GIVE_UP_AFTER_MS / 1000} s: ${outcome.reason}`
          report({ state: 'lost', reason: lost })
          throw new Lost(lost)
        }
        reason = outcome.reason
        await pause(nth(RESEND_AFTER_MS, attempt - 1))
    }
  }
}

/** A new command key: 32 hex digits, random. `crypto.randomUUID` needs a secure context. */
export function newKey(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(16))
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('')
}

type Outcome =
  | { readonly kind: 'acknowledged'; readonly output: { readonly version: number } }
  | { readonly kind: 'refused'; readonly reason: string }
  /** No answer that says what became of it, or the core was busy: send it again. */
  | { readonly kind: 'again'; readonly reason: string }

/** What this page reads of an invocation (`components['schemas']['Invocation']`). */
interface Invocation {
  readonly id: string
  readonly status: components['schemas']['InvocationStatus']
  readonly output?: unknown
  readonly error?: { readonly title?: string | null; readonly detail?: string | null } | null
}

/** One attempt: the POST, then its invocation, followed until it finishes. */
async function send(
  endpoint: Endpoint | undefined,
  path: string,
  body: object,
  until: number,
  fetchFn: typeof fetch,
): Promise<Outcome> {
  if (endpoint === undefined) return { kind: 'again', reason: 'no core to send it to' }
  const client = coreClient(endpoint, fetchFn)
  // The path is one of the document's actions, and `body` its input, as `sendCommand`'s types
  // say; openapi-fetch can't follow a path made from a type parameter.
  const post = client.POST as (
    url: string,
    init: { body: object; signal: AbortSignal },
  ) => Promise<{ data?: unknown; error?: unknown; response: Response }>
  let answer
  try {
    answer = await post(path, { body, signal: AbortSignal.timeout(ANSWER_WITHIN_MS) })
  } catch (e) {
    return { kind: 'again', reason: describe(e) }
  }
  switch (answer.response.status) {
    case 200:
      // A core that waits for its actions answers with the output itself.
      return acknowledgement(answer.data)
    case 201:
      return follow(client, answer.data as Invocation, until)
    case 422:
      return { kind: 'refused', reason: `the core can't read it: ${invalid(answer.error)}` }
    default:
      return { kind: 'again', reason: `HTTP ${answer.response.status}` }
  }
}

/** Looks at the invocation until it finishes, or is lost. */
async function follow(client: CoreClient, first: Invocation, until: number): Promise<Outcome> {
  let invocation = first
  for (let look = 0; ; look += 1) {
    switch (invocation.status) {
      case 'completed':
        return acknowledgement(invocation.output)
      case 'error': {
        const problem = invocation.error
        // Busy: the writer's queue was full, and the command changed nothing.
        if (problem?.title === 'Busy') {
          return { kind: 'again', reason: problem.detail ?? 'the core was busy' }
        }
        return { kind: 'refused', reason: problem?.detail ?? problem?.title ?? 'no reason given' }
      }
      case 'cancelled':
        return { kind: 'refused', reason: 'its invocation was cancelled' }
    }
    if (Date.now() >= until) return { kind: 'again', reason: 'its invocation is still running' }
    await pause(nth(LOOK_AFTER_MS, look))
    let next
    try {
      next = await client.GET('/action_invocations/{id}', {
        params: { path: { id: invocation.id } },
        signal: AbortSignal.timeout(ANSWER_WITHIN_MS),
      })
    } catch (e) {
      return { kind: 'again', reason: describe(e) }
    }
    if (next.data === undefined) {
      // 404: the core no longer has it, or is another core.
      return { kind: 'again', reason: `its invocation: HTTP ${next.response.status}` }
    }
    invocation = next.data
  }
}

/** The output, if it says the version the command made. */
function acknowledgement(output: unknown): Outcome {
  const version = (output as { version?: unknown } | null | undefined)?.version
  if (typeof version !== 'number' || !Number.isSafeInteger(version) || version < 0) {
    return {
      kind: 'refused',
      reason: `its acknowledgement has no version: ${JSON.stringify(output)}`,
    }
  }
  return { kind: 'acknowledged', output: output as { version: number } }
}

/** A validation error's places and messages. */
function invalid(error: unknown): string {
  const detail = (error as components['schemas']['HTTPValidationError'] | undefined)?.detail
  if (!Array.isArray(detail)) return JSON.stringify(error)
  return detail.map((d) => `${d.loc.join('.')}: ${d.msg}`).join('; ')
}

/** The `i`th pause of a list, the last one past its end. */
function nth(pauses: readonly number[], i: number): number {
  return pauses[Math.min(i, pauses.length - 1)] ?? 0
}

function pause(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

function describe(e: unknown): string {
  return e instanceof Error ? e.message : String(e)
}
