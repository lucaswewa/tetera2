/** Where the core is: its origin, and the token a local client shows it (ADR-0004). */
export interface CoreLocation {
  readonly url: string
  readonly token?: string
}

/** Small settings kept between visits: a theme, a panel's width. */
export interface Settings {
  get(key: string): string | undefined
  set(key: string, value: string): void
}

/** What the app asks of the platform it runs on: the browser, or the desktop shell (ADR-0005). */
export interface Host {
  readonly kind: 'browser' | 'desktop'
  /** Where the core is. It may wait while the desktop shell starts its sidecar. */
  core(): Promise<CoreLocation>
  readonly settings: Settings
}
