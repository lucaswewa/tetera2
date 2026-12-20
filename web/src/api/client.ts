import createClient, { type Client } from 'openapi-fetch'
import type { paths } from './generated/core'

/** Where the core is, as the host gives it. */
export interface Endpoint {
  readonly url: string
  readonly token?: string
}

/**
 * The core's HTTP API, typed from its own OpenAPI document. `generated/core.ts` is made from
 * `contracts/core/openapi.json`, the pinned core's, so a path, a parameter or an answer that the
 * core changes fails the typecheck where this app uses it.
 */
export type CoreClient = Client<paths>

/** A client for the core at `endpoint`, sending its token, if it has one, with each call. */
export function coreClient(endpoint: Endpoint, fetchFn: typeof fetch = fetch): CoreClient {
  const headers: Record<string, string> = { Accept: 'application/json' }
  if (endpoint.token !== undefined) headers['Authorization'] = `Bearer ${endpoint.token}`
  return createClient<paths>({ baseUrl: endpoint.url, fetch: fetchFn, headers })
}
