// ESLint's rules for the app (ADR-0005): TypeScript's and Vue's recommended rules, the layers'
// own, and what only one layer may use. Prettier owns the layout, so its clashing rules are off.

import { fileURLToPath } from 'node:url'
import js from '@eslint/js'
import prettier from 'eslint-config-prettier'
import vue from 'eslint-plugin-vue'
import { defineConfig, globalIgnores } from 'eslint/config'
import tseslint from 'typescript-eslint'
import layers from './eslint/layers.js'

const src = fileURLToPath(new URL('./src', import.meta.url))

// Only `api/` uses the network; only `host/` the browser's platform; only `viewport/` the GPU.
const NETWORK = 'Only `api/` uses the network (ADR-0005).'
const PLATFORM = "Only `host/` uses the browser's platform (ADR-0005)."
const GPU = 'Only `viewport/` uses the GPU (ADR-0005).'
const network = ['fetch', 'WebSocket', 'EventSource', 'XMLHttpRequest']
const platform = ['localStorage', 'sessionStorage']
const holders = ['window', 'globalThis', 'self']

/** @type {'error'} */
const ERROR = 'error'

/**
 * The restrictions for `files`. Each rule is given once a file, as ESLint's flat configuration
 * replaces a rule's options rather than merging them.
 * @param {string[]} files
 * @param {string[]} ignores
 * @param {{ network: boolean, platform: boolean, gpu: boolean }} refuse
 * @returns {import('eslint').Linter.Config}
 */
const restrict = (files, ignores, refuse) => ({
  files,
  ignores,
  rules: {
    'no-restricted-globals': [
      ERROR,
      ...(refuse.network ? network.map((name) => ({ name, message: NETWORK })) : []),
      ...(refuse.platform ? platform.map((name) => ({ name, message: PLATFORM })) : []),
    ],
    'no-restricted-properties': [
      ERROR,
      ...(refuse.network
        ? network.flatMap((property) =>
            holders.map((object) => ({ object, property, message: NETWORK })),
          )
        : []),
      ...(refuse.platform
        ? [
            ...[...platform, 'open'].flatMap((property) =>
              holders.map((object) => ({ object, property, message: PLATFORM })),
            ),
            { object: 'document', property: 'title', message: PLATFORM },
          ]
        : []),
      ...(refuse.gpu ? [{ object: 'navigator', property: 'gpu', message: GPU }] : []),
    ],
  },
})

export default defineConfig([
  // `src/api/generated/` is openapi-typescript's, made from the core's contract and never edited.
  globalIgnores([
    'dist/',
    'coverage/',
    'test-results/',
    'playwright-report/',
    'src/api/generated/',
  ]),
  js.configs.recommended,
  tseslint.configs.recommended,
  vue.configs['flat/recommended'],
  {
    files: ['**/*.vue'],
    languageOptions: { parserOptions: { parser: tseslint.parser } },
  },
  {
    files: ['**/*.{js,ts,vue}'],
    languageOptions: { ecmaVersion: 2023, sourceType: 'module' },
    rules: {
      eqeqeq: 'error',
      'no-console': 'error',
      // TypeScript knows what's defined; ESLint's own check doesn't know the DOM's types.
      'no-undef': 'off',
    },
  },
  {
    // A component in `ui/` is named for what it is: `Badge`, `Tooltip`.
    files: ['src/ui/**/*.vue', 'src/viewport/**/*.vue'],
    rules: { 'vue/multi-word-component-names': 'off' },
  },
  {
    files: ['src/**/*.{ts,vue}'],
    plugins: { tetera2: layers },
    rules: { 'tetera2/layers': ['error', { src }] },
  },
  {
    // A spec's builds come from its tags, through e2e/builds.ts's fixtures, which Playwright's
    // own `test` doesn't have.
    files: ['e2e/**/*.spec.ts'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          paths: [
            {
              name: '@playwright/test',
              importNames: ['test'],
              message: "Import `test` from './builds', whose fixtures run a spec in each build.",
            },
          ],
        },
      ],
    },
  },
  restrict(['src/**/*.{ts,vue}'], ['src/api/**', 'src/host/**', 'src/viewport/**'], {
    network: true,
    platform: true,
    gpu: true,
  }),
  restrict(['src/api/**/*.{ts,vue}'], [], { network: false, platform: true, gpu: true }),
  restrict(['src/host/**/*.{ts,vue}'], [], { network: true, platform: false, gpu: true }),
  restrict(['src/viewport/**/*.{ts,vue}'], [], { network: true, platform: true, gpu: false }),
  prettier,
])
