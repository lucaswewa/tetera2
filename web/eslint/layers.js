// The app's layers (ADR-0005): which folder of `src/` may import which, and which packages
// only one place may import. An ESLint plugin of the app's own, with one rule,
// `tetera2/layers`.

import path from 'node:path'

/**
 * What each layer may import from the app. For `features`, `features` means the importing
 * feature's own folder: one feature never imports another.
 * @type {Record<string, string[]>}
 */
export const MAY_IMPORT = {
  ui: ['ui'],
  api: ['api'],
  host: ['host'],
  viewport: ['viewport', 'ui'],
  features: ['ui', 'api', 'host', 'viewport', 'features'],
  app: ['ui', 'api', 'host', 'viewport', 'features', 'app'],
  // `src/main.ts` and the other files at the top of `src/`.
  root: ['ui', 'api', 'host', 'viewport', 'features', 'app', 'root'],
}

/**
 * Packages only one place may import, by package: a folder of `src/`, ending in `/`, or a file.
 * @type {Record<string, string>}
 */
export const ONLY_IN = {
  'reka-ui': 'ui/',
  // Only `api/` uses the network; openapi-fetch is its typed client (T1.4).
  'openapi-fetch': 'api/',
  // The subscription's messages, which `api/` reads; it passes their types on (T2.1).
  '@tetera2/protocol': 'api/',
  // The browser build must hold none of Tauri's code (the gate checks it).
  '@tauri-apps/api': 'host/desktop.ts',
  // The renderer, from tetera2-render, once it has a release.
  '@tetera2/render': 'viewport/',
}

/**
 * The layer a file is in, and for a feature its name; undefined outside `src/`.
 * @param {string} file an absolute path
 * @param {string} src the absolute path of `src/`
 * @returns {{ layer: string, feature?: string } | undefined}
 */
export function layerOf(file, src) {
  const rel = path.relative(src, file)
  if (rel.startsWith('..') || path.isAbsolute(rel)) return undefined
  const [layer, feature, ...rest] = rel.split(path.sep)
  if (layer === undefined) return undefined
  // A layer's folder itself, as `../api` names its index, is in the layer; another file at the
  // top of `src/` is in the root.
  if (feature === undefined) return layer in MAY_IMPORT ? { layer } : { layer: 'root' }
  if (!(layer in MAY_IMPORT)) return undefined
  return layer === 'features' && (rest.length > 0 || !feature.includes('.'))
    ? { layer, feature }
    : { layer }
}

/**
 * A package's name from what an import names: `vue`, `@tauri-apps/api`.
 * @param {string} spec
 */
function packageOf(spec) {
  const parts = spec.split('/')
  return spec.startsWith('@') ? parts.slice(0, 2).join('/') : parts[0]
}

/**
 * Why the file `from` may not import `spec`, or undefined if it may.
 * @param {string} from the importing file, absolute
 * @param {string} spec what it imports, as written
 * @param {string} src the absolute path of `src/`
 * @returns {string | undefined}
 */
export function refusal(from, spec, src) {
  const here = layerOf(from, src)
  if (here === undefined) return undefined
  const isApp = spec.startsWith('.') || spec.startsWith('@/')
  if (!isApp) {
    const name = packageOf(spec) ?? spec
    const only = ONLY_IN[name]
    if (only === undefined) return undefined
    const rel = path.relative(src, from).split(path.sep).join('/')
    const allowed = only.endsWith('/') ? rel.startsWith(only) : rel === only
    return allowed ? undefined : `only \`${only}\` may import \`${name}\``
  }
  const target = spec.startsWith('@/')
    ? path.join(src, spec.slice(2))
    : path.resolve(path.dirname(from), spec)
  const there = layerOf(target, src)
  if (there === undefined) return undefined
  if (!(MAY_IMPORT[here.layer] ?? []).includes(there.layer)) {
    return `\`${here.layer}/\` may not import from \`${there.layer}/\``
  }
  if (here.layer === 'features' && there.layer === 'features' && here.feature !== there.feature) {
    return `a feature may not import another: \`${here.feature}\` imports \`${there.feature}\``
  }
  return undefined
}

/** @type {import('eslint').Rule.RuleModule} */
const rule = {
  meta: {
    type: 'problem',
    docs: { description: "The app's layers: which folder of `src/` may import which" },
    schema: [{ type: 'object', properties: { src: { type: 'string' } }, required: ['src'] }],
  },
  create(context) {
    const { src } = context.options[0]
    /** @param {any} node an import, an export from another module, or `import()` */
    const check = (node) => {
      const source = node.source
      if (source?.type !== 'Literal' || typeof source.value !== 'string') return
      const why = refusal(context.filename, source.value, src)
      if (why !== undefined) context.report({ node, message: `Layers (ADR-0005): ${why}.` })
    }
    return {
      ImportDeclaration: check,
      ExportNamedDeclaration: check,
      ExportAllDeclaration: check,
      ImportExpression: check,
    }
  },
}

export default { rules: { layers: rule } }
