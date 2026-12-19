# ADR-0003: The repositories, the pins and the two deliverables

- Status: Proposed
- Date: 2026-12-18

## Context

- **The web app and the desktop app live here;** every other component has a repository of its own.
- **The components have different rates of change and different builds:** the core may compile CUDA, the renderer compiles to wasm, the devices wrap vendor SDKs.
- **A browser may connect to a remote core of a different release** (ADR-0001), so versions must be explicit.

## Decision

1. **The repositories,** whose dependencies go one way:

   | Repository | Holds | Publishes | Depends on |
   |---|---|---|---|
   | tetera2 | the Vue app, the Tauri shell, the decisions that span the repositories, the end-to-end tests | the desktop installer, the server bundle | releases of all the others |
   | tetera2-core | the document, the journal, the graph engine, compute, jobs, storage, its Things, the server | the server, `openapi.json`, the Thing Descriptions | teta-wot, protocol, ext-sdk |
   | tetera2-render | the wgpu renderer, native and wasm, and the data plane's client | an npm tarball; a Rust crate by tag | protocol |
   | tetera2-protocol | the data plane's contract, with binary fixtures | a Rust crate by tag; an npm tarball | nothing |
   | tetera2-ext-sdk | the extension ABI, the Python SDK, the packaging tool | a Rust crate by tag; a Python wheel | nothing |
   | tetera2-devices | device servers as teta-wot Things: the simulator, camera, stage | their binaries | teta-wot, protocol |
   | teta-wot | the WoT framework | tags | nothing |

   tetera2 is the only one that sees everything, and nothing depends on it. The renderer never depends on the core.
2. **tetera2 never compiles the core.** It uses the core's release binary.
3. **`pins.toml` names the core and devices releases** this commit is built and tested against. `cargo xtask pin core <version>` sets one, then fetches it; `cargo xtask fetch` fetches them all again. A core upgrade is one pull request, whose diff of `contracts/core/` shows how the API changed.
4. **The release assets,** a contract between the repositories, at `https://github.com/<repository>/releases/download/v<version>/`:
   - the core: `tetera2-server-<version>-x86_64-pc-windows-msvc.zip`, holding `tetera2-server.exe`; `openapi.json`; `thing-descriptions.json`;
   - the devices: `tetera2-simulator-<version>-x86_64-pc-windows-msvc.zip`, holding `tetera2-simulator.exe`;
   - each release's `SHA256SUMS`, as `sha256sum` writes it, which `fetch` checks every file against.
5. **What `fetch` installs,** none of it committed but the contracts:
   - the core's server as the desktop app's sidecar, `desktop/binaries/tetera2-server-x86_64-pc-windows-msvc.exe`, the name Tauri's `externalBin` expects;
   - the contracts, into `contracts/core/`;
   - the simulator, into `target/xtask/devices/`.
6. **The npm packages,** `@tetera2/render` and `@tetera2/protocol`, are pinned in `web/package.json` as release tarball URLs, with the lockfile's integrity hash. No registry is needed.
7. **Two deliverables,** made by `cargo xtask release <tag>` on a fresh clone of the tag (ADR-0006), or by `cargo xtask bundle` from the working tree:
   - **the desktop installer** (NSIS): the desktop build of the UI, with the core's server as its sidecar (ADR-0004);
   - **the server bundle,** `tetera2-server-bundle-<version>.zip`: `tetera2-server.exe` and `web/`, the browser build, which the core serves with `--web-root web`. The core never depends on tetera2.
8. **End-to-end tests** run the pinned core with the pinned simulator, against both builds: the browser build with Playwright, and the desktop app through WebView2's remote-debugging port with Playwright's `connectOverCDP`.
9. **Working across repositories locally,** cloned side by side under one folder:
   - `cargo xtask dev --core ..\tetera2-core` builds and runs a checkout's core instead of the pinned one;
   - a renderer under work is installed for a while with `npm install ..\tetera2-render\pkg`;
   - Rust dependencies between component repositories use git tags, and a `[patch]` table in the parent folder's `.cargo\config.toml` works on two at once;
   - the gate refuses a lockfile holding anything from a local checkout, so none is committed;
   - a change across repositories lands bottom-up: the protocol, then the renderer or the core, then the pins here.

## Consequences

- **tetera2 builds without the core's dependencies,** CUDA included, and the desktop app runs the same binary as the remote server.
- **Until the core's first release** there is no sidecar: the desktop app starts without a core and says so, and `bundle` refuses.
- **The release assets' names are an interface.** Changing them is a change to two repositories, landed bottom-up.

## Alternatives considered

- **One repository for everything.** One build for wasm, CUDA, Tauri and the devices, and no release boundary to keep the contracts honest.
- **Git submodules.** The same pinning, without checksums or prebuilt binaries, and every clone builds everything.
- **The core as a library in the Tauri app.** tetera2 would compile the core, a crash in it would take the window down, and the desktop would run a different binary from the server.
