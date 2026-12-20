import { describeRange, place, type Place } from './compat'

/** Where the core is, as the host gives it. */
export interface Endpoint {
  readonly url: string
  readonly token?: string
}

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
  const headers: Record<string, string> = { Accept: 'application/json' }
  if (endpoint.token !== undefined) headers['Authorization'] = `Bearer ${endpoint.token}`
  let response: Response
  try {
    response = await fetchFn(`${endpoint.url}${API_VERSION_PATH}`, {
      headers,
      signal: AbortSignal.timeout(ANSWER_WITHIN_MS),
    })
  } catch (e) {
    return { state: 'unreachable', reason: e instanceof Error ? e.message : String(e) }
  }
  if (!response.ok) return { state: 'unreachable', reason: `HTTP ${response.status}` }
  let version: unknown
  try {
    version = await response.json()
  } catch {
    return { state: 'unreachable', reason: 'not a tetera2 core: its answer is not JSON' }
  }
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
