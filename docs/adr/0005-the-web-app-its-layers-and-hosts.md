# ADR-0005: The web app: its layers and its two hosts

- Status: Proposed
- Date: 2026-12-18

## Context

- **One UI runs in two hosts:** the desktop shell's WebView2 (ADR-0004), and a browser served by a remote core (ADR-0003).
- **An app's code drifts across its concerns** unless something holds it: a component that fetches, a feature that writes to storage, a page that builds a server's URL.
- **Tetera's app** (its ADR-0035) kept five layers by lint, with hash routes, a relative base and its checks as npm scripts. tetera2 follows the same shape, written fresh, and adds the viewport and the hosts.

## Decision

1. **The app is one npm package, `web/`,** on Node 24 or later, installed from its committed lock with `npm ci`. Packages are added with `npm install --before=<two weeks ago>` (CLAUDE.md).
2. **One app, two builds,** by Vite's mode:
   - `browser`, into `dist/browser/`, on port 8390 in development;
   - `desktop`, into `dist/desktop/`, on port 8391, the shell's `devUrl`.

   The build's host is a constant, `__TETERA2_HOST__`, so `host/index.ts` imports only that host's code. The browser build holds none of Tauri's, which the gate checks.
3. **Six layers, as folders of `src/`:**

   | Layer | Holds | May import |
   |---|---|---|
   | `ui/` | tokens and components, on Reka UI | itself |
   | `api/` | the core's client: the connection, the version check, later the sockets and fences | itself |
   | `host/` | the platform: `browser.ts`, `desktop.ts`, settings | itself |
   | `viewport/` | `<Viewport>`, later the adapter to `@tetera2/render` | itself, `ui/` |
   | `features/<name>/` | one panel, tab or tool each | `ui/`, `api/`, `host/`, `viewport/`, its own folder |
   | `app/` | the shell, the router, the strings, the session | everything |

   `src/main.ts` imports everything. An ESLint rule of the app's own, `tetera2/layers` (`web/eslint/layers.js`), refuses any other import.
4. **Packages kept to one place:** only `ui/` imports `reka-ui`; only `host/desktop.ts` imports `@tauri-apps/api`; only `viewport/` imports `@tetera2/render`.
5. **What only one layer may use,** refused elsewhere by ESLint:
   - only `api/` uses the network: `fetch`, `WebSocket`, `EventSource`, `XMLHttpRequest`, alone or through `window`, `globalThis` or `self`;
   - only `host/` uses the platform: `localStorage`, `sessionStorage`, `window.open`, `document.title`;
   - only `viewport/` uses `navigator.gpu`.
6. **A feature takes what it needs as props or arguments,** so its test hands it fakes.
7. **Hash routes and a relative base:** the server needs no route but the page, and the same build runs at a server's root or under a folder. Each view is its own chunk.
8. **State in Pinia,** a store per concern; **strings through vue-i18n,** by key, with the Composition API only, in English.
9. **TypeScript strict,** with `noUncheckedIndexedAccess`. `vue-tsc --build` checks four projects: the app, the configuration, the tests with the lint rule's JavaScript, and the end-to-end specs.
10. **The checks are npm scripts:** `lint` (ESLint, then Prettier's check), `format`, `typecheck`, `test` (Vitest, in happy-dom), `build` and `e2e` (Playwright, in the installed Edge, so no browser is downloaded). `cargo xtask gate` runs them after the Rust checks.
11. **Until tetera2-render has a release,** the viewport opens WebGPU, clears its canvas and reports the adapter and its limits, which the status panel shows (ADR-0001's first spike).

## Consequences

- **The browser build can't call Tauri by accident:** its host is chosen when it is built, and Tauri's package is kept to one file.
- **The typed client is generated** from the pinned core's OpenAPI document by openapi-typescript, and `api/` calls the core through it with openapi-fetch (T1.4). openapi-typescript asks for TypeScript 5, so an npm override gives it the app's TypeScript 6, which generates the same file.
- **Moving `ui/` into a package of its own** waits until another app shares it.

## Alternatives considered

- **Choosing the host at run time,** by looking for Tauri's globals. Both hosts' code would ship in both builds.
- **Two apps, or npm workspaces.** The web and desktop apps are the same UI with a different host.
- **Copying Tetera's lint rule.** Tetera's code is kept apart (its ADR-0002); this one is written fresh, and its tests are here.
