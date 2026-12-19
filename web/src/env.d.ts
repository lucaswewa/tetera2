/// <reference types="vite/client" />

/** The host this build is for (vite.config.ts): its code is the only host code in the build. */
declare const __TETERA2_HOST__: 'browser' | 'desktop'

interface ImportMetaEnv {
  /** In development, where the browser build finds a core: Vite's own server isn't one. */
  readonly VITE_TETERA2_CORE_URL?: string
}
