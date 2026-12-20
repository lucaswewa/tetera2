# tetera2

An experiment in architecture for scientific software with CAD-style interaction: orbit, pick, snap, measure and edit over meshes, volumes, images and point clouds, with a modern UI.

Three tiers ([ADR-0001](docs/adr/0001-three-tiers-and-the-renderer-in-the-page.md)):

- **a headless Rust core**, in [tetera2-core](https://github.com/lucaswewa/tetera2-core), served over HTTP and WebSocket by [teta-wot](https://github.com/lucaswewa/teta-wot);
- **a GPU viewport**, a Rust and wgpu renderer compiled to WebAssembly and drawing with WebGPU in the page, in [tetera2-render](https://github.com/lucaswewa/tetera2-render);
- **a Vue 3 UI**, here.

This repository is the product: the UI, the desktop app, the decisions that span the repositories, and the end-to-end tests. It builds what ships from pinned releases of the others, and never compiles the core ([ADR-0003](docs/adr/0003-repositories-pins-and-deliverables.md)). [docs/architecture.md](docs/architecture.md) shows how the pieces fit.

## What's here

```
web/            the Vue app, built twice: for the browser and for the desktop shell
desktop/        the Tauri 2 shell, which starts the core as its sidecar
contracts/core/ the pinned core's OpenAPI document and Thing Descriptions
pins.toml       the core and devices releases this commit is built and tested against
CHANGELOG.md    what each release holds, and its known limits
xtask/          the gate, pinning and fetching releases, the dev loop, release bundles
docs/           the architecture, its decisions (docs/adr/), and the plan for every repository (docs/plan/)
```

## Setting up

Windows 11 on x86_64 only (CLAUDE.md).

1. **Visual Studio 2022's C++ build tools**, with the Windows SDK: Rust's MSVC toolchain links with them.
2. **Rust through rustup, on the MSVC host.** The repository pins its toolchain (`rust-toolchain.toml`), but a toolchain file can't name a host, so rustup's default host decides it:

   ```powershell
   rustup set default-host x86_64-pc-windows-msvc
   ```

   Tauri needs MSVC: a GNU default host gives a GNU toolchain, which can't build the desktop app.
3. **Node 24 or later,** with npm. Then install the web app's packages from the lock:

   ```powershell
   cd web; npm ci
   ```

4. **cargo-deny,** which the checks run:

   ```powershell
   cargo install cargo-deny --version 0.20.2 --locked
   ```

5. **WebView2 and Edge** come with Windows 11. The end-to-end tests run in the installed Edge, so Playwright downloads no browser.

## Working on it

| | |
|---|---|
| `cargo xtask gate` | every check, on the working tree: formatting, clippy, the Rust tests, cargo-deny, then whether the web app's generated client matches `contracts/core/`, its lint, typecheck, tests and both builds. `--e2e` adds the end-to-end specs, as `cargo xtask e2e` runs them. Run it before each commit |
| `cargo xtask ci` | CI, on this machine ([ADR-0006](docs/adr/0006-local-ci-and-releases.md)): every check and the end-to-end specs, on a fresh clone of the last commit after `npm ci`. Its summary, in `target/ci/runs/`, goes in the pull request |
| `cargo xtask e2e` | the end-to-end specs, Playwright's, in each build their tags name: the browser build in Edge, served by the pinned core from a server bundle, as a user runs it; and the desktop app, through its window's WebView2 and its debugging port, with the pinned core as its sidecar, through a stand-in that asks to be started again when the core ends. Also the pinned simulator. Each has a temporary folder of its own, and is stopped after: the desktop app by closing its window, after which its sidecar must stop. `cargo xtask fetch` first |
| `cargo xtask dev` | the desktop app on Vite's dev server, against the pinned core |
| `cargo xtask dev --core ..\tetera2-core` | the same, against a checkout of the core, built first |
| `cd web; npm run dev` | the browser build on Vite's dev server, at <http://localhost:8390>. Set `VITE_TETERA2_CORE_URL` to a core's URL |
| `cargo xtask pin core 0.2.0` | pin a core release, download it, check its SHA-256, update `contracts/core/` and generate the web app's client from it again |
| `cd web; npm run generate` | the web app's client, `src/api/generated/core.ts`, generated from `contracts/core/openapi.json` |
| `cargo xtask fetch` | download the pinned releases again |
| `cargo xtask bundle` | the desktop installer and the server bundle of the working tree, into `dist/`, keeping each release's `dist/<tag>/`. `--server` makes the server bundle alone, without `tauri build`. The first build downloads Tauri's NSIS tools into `%LOCALAPPDATA%\tauri\` |
| `cargo xtask release v0.1.0` | a release, on this machine: `ci`'s checks on a fresh clone of the tag, then the installer, the server bundle and `SHA256SUMS`, into `dist/v0.1.0/`, for the owner to publish |

## Status

Milestone 1, a core that starts, ends with release 0.1.0 ([CHANGELOG.md](CHANGELOG.md)). `pins.toml` pins tetera2-core 0.2.0 and tetera2-devices 0.1.0.

- **The desktop app** starts the pinned core as its sidecar, follows it, and starts it again when it asks.
- **The server bundle** runs with `tetera2-server.exe --listen 127.0.0.1:5000 --web-root web`, from its folder, and serves the browser build to Edge and Chrome.
- **The end-to-end specs** run both builds against the pinned core, and the simulator.
- **The viewport only opens WebGPU and clears its canvas,** until tetera2-render has a release; what it finds is shown in the status panel. That answered ADR-0001's first question, on the NVIDIA and on the Intel GPU: WebView2 and Edge have WebGPU, in the page and in a worker.

Milestone 2, a mesh on screen, has begun:

- **The document** is followed on the core's subscription, into a store, and resumed from its last version when the socket is lost ([T2.1](docs/plan/tetera2.md#t2-1)). A development page, `#/dev/document`, shows the store's entities and jobs.
- **Commands** go to the core's actions through the generated client, each with a key and the version it was based on, and count as done once the page has applied the change they made. One whose answer is lost is sent again with its key, and the core applies it once ([T2.2](docs/plan/tetera2.md#t2-2)). The development page adds markers, and shows each command's states.

Next is [T2.3](docs/plan/tetera2.md#t2-3), the viewport and the renderer, once tetera2-render has released 0.1.0 ([R2.7](docs/plan/tetera2-render.md#r2-7)).
