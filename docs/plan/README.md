# The plan

- Status: Draft
- Date: 2026-12-18

This plan says what tetera2 is built from and in what order, across its repositories. The decisions it builds on are the ADRs ([the index](../adr/README.md)); the architecture is on [one page](../architecture.md). Where this plan names a library or a format that no ADR has decided, it is a proposal: the repository that first uses it records the choice, in an ADR of its own when it changes the architecture.

Each repository has its own plan:

| Repository | Plan | Its first release |
|---|---|---|
| tetera2 | [the web app and the desktop shell](tetera2.md) | milestone 1 |
| tetera2-protocol | [the data plane's contract](tetera2-protocol.md) | milestone 2 |
| tetera2-core | [the headless core and its server](tetera2-core.md) | milestone 1 |
| tetera2-render | [the renderer, in the page](tetera2-render.md) | milestone 2 |
| tetera2-devices | [the device servers](tetera2-devices.md) | milestone 1 |
| tetera2-ext-sdk | [the extension SDK](tetera2-ext-sdk.md) | milestone 7 |
| teta-wot | [what tetera2 needs from it](teta-wot.md) | as needed |

The component repositories are empty so far. Until one has docs of its own, its plan is kept here.

## The stack

| Tier | Choice | Decided in |
|---|---|---|
| **Desktop shell** | Tauri 2 on WebView2: the window, the installer, later the updater and native dialogs. It starts the core as a sidecar | [ADR-0004](../adr/0004-the-desktop-shell-and-the-core-sidecar.md) |
| **UI** | Vue 3, TypeScript, Vite, Pinia, Reka UI, vue-i18n, vue-router. Later: dockview-vue for docking panels, Vue Flow for the operation graph, uPlot for live plots | [ADR-0005](../adr/0005-the-web-app-its-layers-and-hosts.md); the later three are proposals |
| **Viewport** | A renderer of the project's own, in Rust on wgpu with WGSL shaders, compiled to wasm, in a Web Worker on an OffscreenCanvas, on WebGPU. It also builds natively, for golden images on WARP | [ADR-0001](../adr/0001-three-tiers-and-the-renderer-in-the-page.md) |
| **Core** | Headless Rust: the document as immutable snapshots changed by one writer in transactions, a journal of commands, a graph engine, jobs. tokio for I/O, rayon for compute | ADR-0001 |
| **Bus** | teta-wot in every deployment: commands are HTTP actions with a version fence; changes have a subscription route of their own; content and streams go over their own WebSockets | [ADR-0002](../adr/0002-the-control-and-data-planes.md) |
| **Data plane** | Handles, chunk and stream headers, scene changes, in tetera2-protocol, with binary fixtures for Rust and TypeScript | ADR-0002, [ADR-0003](../adr/0003-repositories-pins-and-deliverables.md) |
| **Geometry and data** | parry3d-f64 (ray casts, distances, hulls), meshopt (simplification, compression), fast-surface-nets (isosurfaces), kiddo (k-d trees, ICP), faer or nalgebra (fitting, registration), zarrs and ndarray, BLAKE3 for content hashes | proposals |
| **File formats** | PLY, STL, OBJ, glTF; E57, LAS/LAZ; OME-TIFF, OME-Zarr | proposals |
| **Devices** | teta-wot Things, each vendor SDK in a process of its own, so a crash doesn't take the core down | ADR-0003 |
| **Extensions** | Three kinds: a C ABI (trusted and fast), Python in a worker process over shared memory, and WASM components (wasmtime and WIT, sandboxed). Packaged as `.tetx` | proposal |

**Licences to settle** before the code that needs them, each the owner's decision (CLAUDE.md):

- **imbl,** for the document's persistent maps, is MPL-2.0. Without it, each entity is shared through an `Arc` and copied on write, which needs no dependency. The [core's plan](tetera2-core.md) starts without it.
- **wasmtime** is `Apache-2.0 WITH LLVM-exception`, which isn't on deny.toml's list as written.
- **Vendor SDKs** for cameras and stages are proprietary. Each stays behind a feature of its own device server, out of the default build.
- **The project's own licence** is still open, for tetera2 and for every component.

## The milestones

Each milestone ends with releases, made bottom-up: the protocol, then the renderer or the core and the devices, then a tetera2 release that pins them. A milestone is done when its "done when" holds in `cargo xtask ci` of every repository it touched, and in tetera2's end-to-end specs.

| # | Milestone | Repositories, bottom-up | Done when |
|---|---|---|---|
| 0 | **The scaffold** | tetera2 | Done, 2026-12-18. Both builds, the desktop shell, local CI and releases. WebGPU in WebView2 on NVIDIA |
| 1 | **A core that starts** | devices, core, tetera2 | The installer starts the pinned core as its sidecar; both builds show "Core connected, 0.1.0"; the end-to-end specs run the pinned core and the simulator; tetera2 v0.1.0 is released |
| 2 | **A mesh on screen** | protocol, core, render, tetera2 | A PLY or STL file is imported by a command, appears in every connected client, orbits on demand in the page, and survives a reconnect without a reload |
| 3 | **CAD-style interaction** | protocol, render, core, tetera2 | Hover, select, box-select, snap, section, transform and measure on a mesh; the measurement comes from the core in f64; undo and redo per session |
| 4 | **Big data, streamed** | protocol, core, render, tetera2 | A 2 GB OME-Zarr volume, a large point cloud and an image pyramid load by level of detail, coarse first, over loopback and over 1 GbE |
| 5 | **The operation history** | core, tetera2 | filter, segment, isosurface and measure as a graph: change an upstream step and only what is downstream recomputes, cached by hash |
| 6 | **Live devices** | protocol, devices, core, tetera2 | The simulator's camera streams a live preview to the page, paced by acknowledgement; the stage moves under the controller lock; telemetry is coalesced; a recording is written by the core |
| 7 | **Extensions** | ext-sdk, core, tetera2 | One sample of each kind (C ABI, Python, WASM) adds an operation to the graph, with a panel generated from its schema, installed from a `.tetx` |
| 8 | **Several clients, remote** | core, tetera2 | A browser and the desktop app edit one remote core over TLS; viewers can't control devices; ADR-0002's tests pass |

Milestones 4 to 8 depend on 2 and 3, but not much on each other. Their order can change once 3 is done.

## The spikes

ADR-0001 names three. Each runs as soon as the code it measures exists, and its numbers go into that ADR, as WebGPU's first answer did.

1. **WebGPU in WebView2.**
   - Done on the owner's NVIDIA (Lovelace) machine: WebGPU in the page and in a worker, with OffscreenCanvas.
   - Still to do: an Intel integrated GPU, with the same limits.
2. **The renderer's performance,** after milestone 2: orbit 10 million triangles and 50 million points at 120 Hz, and measure how fast picking answers, in WebView2 and in Chrome. Before milestone 3 adds more to draw.
3. **Streaming,** during milestone 4: a 2 GB OME-Zarr volume and a large point cloud, over loopback and over 1 GbE. Measure the time to the first frame and to full resolution.

## ADR-0002's tests, by milestone

The split between the planes is proved as it is built, not at the end:

| Test | Milestone |
|---|---|
| The fence: acknowledgements delivered before their changes; the UI never shows the old state | 2 |
| Reconnecting: sockets killed mid-stream; the client resumes from its version without a reload | 2 |
| Replay: a document rebuilt from its journal and the content store has the same hashes | 2, again at 5 |
| A slow client: one client throttled to 1 Mbit/s; the others and the command latency don't change | 4 |
| Bulk against control: 2 GB downloaded while commands are sent; the 99th percentile of command latency stays in budget | 4 |
| Garbage collection: chunks the undo history refers to survive; the rest go | 4 |

## Working across the repositories

ADR-0003, decision 9:

- the repositories are cloned side by side under `C:\repos\`;
- a change across them lands bottom-up, one pull request per repository;
- Rust dependencies between them use git tags; a `[patch]` table in `C:\repos\.cargo\config.toml` works on two at once, and nothing from a local checkout is ever committed;
- every repository runs its checks and releases on the owner's machine, as tetera2 does ([ADR-0006](../adr/0006-local-ci-and-releases.md)), with the same toolchain (1.98.1, MSVC), the same licence list and the same two-week rule for dependencies.
