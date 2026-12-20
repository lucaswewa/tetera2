// Vite builds the app, and Vitest tests it (ADR-0005). One app, two builds, chosen by the mode:
// `browser`, which a remote core serves, and `desktop`, which the Tauri shell loads.
import process from 'node:process'
import { fileURLToPath, URL } from 'node:url'
import vue from '@vitejs/plugin-vue'
import { defineConfig } from 'vitest/config'

const HOSTS = ['browser', 'desktop'] as const

export default defineConfig(({ mode }) => {
  // Vitest's own mode, `test`, builds for the browser.
  const host = HOSTS.find((h) => h === mode) ?? 'browser'
  return {
    // Relative, so the same build runs at a server's root or under a folder.
    base: './',
    plugins: [vue()],
    resolve: { alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) } },
    define: {
      // Which host's code `host/index.ts` imports: the other's never reaches the build.
      __TETERA2_HOST__: JSON.stringify(host),
      // vue-i18n's build-time switches: the Composition API only, no devtools in production.
      __VUE_I18N_FULL_INSTALL__: true,
      __VUE_I18N_LEGACY_API__: false,
      __INTLIFY_PROD_DEVTOOLS__: false,
    },
    // The desktop shell's devUrl is 8391 (desktop/tauri.conf.json).
    server: { port: host === 'desktop' ? 8391 : 8390, strictPort: true },
    preview: { proxy: coreProxy(process.env.TETERA2_CORE_URL, process.env.TETERA2_CORE_TOKEN) },
    publicDir: false,
    build: {
      outDir: `dist/${host}`,
      emptyOutDir: true,
      target: 'es2023',
      sourcemap: true,
      assetsDir: 'assets',
    },
    test: {
      environment: 'happy-dom',
      include: ['src/**/*.test.ts', 'eslint/**/*.test.ts'],
      restoreMocks: true,
    },
  }
})

/**
 * The end-to-end specs' core, which `cargo xtask e2e` names: the preview server hands it the
 * core's routes with its token. So the page finds the core at its own origin, as it does when
 * the core serves it.
 */
function coreProxy(url: string | undefined, token: string | undefined) {
  if (url === undefined || url === '') return undefined
  const headers: Record<string, string> = {}
  if (token !== undefined && token !== '') headers['Authorization'] = `Bearer ${token}`
  // `changeOrigin` names the core in the Host header, as the core answers only requests that do.
  return { '/system': { target: url, changeOrigin: true, headers } }
}
