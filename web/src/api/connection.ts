import { coreClient, type Endpoint } from './client'
import { describeRange, place, type Place } from './compat'

/** What connecting found. */
export type Connection =
  | { readonly state: 'connected'; readonly endpoint: Endpoint; readonly apiVersion: string }
  | {
      readonly state: 'incompatible'
      readonly endpoint: Endpoint
      readonly apiVersion: string
      /** Whether the core's API is older or newer than this UI's. */
      readonly place: Exclude<Place, 'supported'>
      /** The versions this UI works with, as people read them. */
      readonly supported: string
    }
  | { readonly state: 'unreachable'; readonly reason: string }

/** Where a core says its API's version: the `system` Thing's `api_version` property (ADR-0004). */
export const API_VERSION_PATH = '/system/api_version'

/** How long the core has to answer. */
const ANSWER_WITHIN_MS = 10_000

/** Asks the core for its API's version, and checks this UI works with it. */
export async function connect(
  endpoint: Endpoint,
  fetchFn: typeof fetch = fetch,
): Promise<Connection> {
  let answer
  try {
    answer = await coreClient(endpoint, fetchFn).GET(API_VERSION_PATH, {
      signal: AbortSignal.timeout(ANSWER_WITHIN_MS),
    })
  } catch (e) {
    // The client parses the answer itself, so a page that isn't JSON fails here too.
    if (e instanceof SyntaxError) {
      return { state: 'unreachable', reason: 'not a tetera2 core: its answer is not JSON' }
    }
    return { state: 'unreachable', reason: e instanceof Error ? e.message : String(e) }
  }
  if (!answer.response.ok) {
    return { state: 'unreachable', reason: `HTTP ${answer.response.status}` }
  }
  // A string, as the core's contract has it: if the contract changes the type, this line fails
  // the typecheck. Another server can answer anything, so it's checked again as it comes.
  const version: string | undefined = answer.data
  if (typeof version !== 'string') {
    return { state: 'unreachable', reason: 'not a tetera2 core: no API version' }
  }
  const where = place(version)
  if (where === undefined) {
    return {
      state: 'unreachable',
      reason: `not a tetera2 core: its API version, ${JSON.stringify(version)}, isn't MAJOR.MINOR.PATCH`,
    }
  }
  return where === 'supported'
    ? { state: 'connected', endpoint, apiVersion: version }
    : {
        state: 'incompatible',
        endpoint,
        apiVersion: version,
        place: where,
        supported: describeRange(),
      }
}
