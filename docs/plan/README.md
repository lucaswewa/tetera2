# The plan

- Status: Draft
- Date: 2026-12-18

This plan says what tetera2 is built from and in what order, across its repositories. The decisions it builds on are the ADRs ([the index](../adr/README.md)); the architecture is on [one page](../architecture.md). Where this plan names a library or a format that no ADR has decided, it is a proposal: the repository that first uses it records the choice, in an ADR of its own when it changes the architecture.

Each repository has its own plan, broken into phases that are each one pull request ([how phases work](#how-phases-work)):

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

## How phases work

- **A phase is one concern, in one repository, on one branch with one pull request.** It's sized so the owner can review it in one sitting.
- **Its ID** is a letter for the repository, the milestone, and the phase's number in it:
  - the letters: `T` tetera2, `P` tetera2-protocol, `C` tetera2-core, `R` tetera2-render, `D` tetera2-devices, `X` tetera2-ext-sdk;
  - milestone 0 is a repository's scaffold, so `C0.1` is the core's first phase, and `C2.3` its third of milestone 2;
  - teta-wot's phases continue its own numbering, from `U07`;
  - a split adds a letter: `C2.3b`.
- **The branch** is `c2.3-short-name`, and the pull request's title `C2.3: <title>`, as teta-wot's `U05: Pluggable authentication` was.
- **Each spec says:**
  - its goal, what it depends on (phases of any repository), its first estimate, and the ADRs it follows;
  - its scope;
  - how to try it;
  - its tests;
  - where a review starts.
- **The first estimate** is in hand-written lines, to the nearest hundred: source, tests, comments and blank lines, but not lock files, generated files or docs.
  - **A phase aims at 1,500 lines or fewer;** one estimated over 2,000 is split before it starts.
  - OScope's look-backs: fixed budgets didn't fit its phases, estimates did. Its median phase was about 1,400 lines in its second milestone, 2,250 in its first.
- **When a phase starts,** a second estimate in three parts (code, tests, glue) goes in its pull request's description, before the code. The owner is asked first when it is over 2,500, or a third over the first.
- **Code adapted from another repository,** such as tetera2's xtask, is reviewed as a diff against its source, whose commit the pull request names.
- **The pull request's description holds:**
  - the phase's ID, and a link to its spec;
  - the second estimate, and the size measured;
  - how to try it;
  - any deviation from the spec;
  - the local CI summary of its head commit;
  - each new dependency, with what it's for.
- **A decision that changes the architecture** gets an ADR in that pull request, or before it.
  - A phase marked **decision first** waits for the owner's decision.
  - A phase marked **spec-first** writes its ADR or its behaviour spec before its code, and its review starts there.
- **A release is a phase of its own,** small, after a repository's last phase in a milestone. Its tag is the owner's word, as ever.
- **Specs in full for milestones 0 to 2.** Later milestones have a table of their phases, written out in full when the milestone before them ends, so that they start from what was learnt.
- **One phase at a time,** in the order below; the next starts from an up-to-date `main`.

## The order of the phases

Bottom-up: a phase comes after every phase it depends on.

| Milestone | Phases, in order | Phases | First estimates |
|---|---|---:|---:|
| 1 | [U07](teta-wot.md#u07), [U08](teta-wot.md#u08), [U09](teta-wot.md#u09); [D0.1](tetera2-devices.md#d0-1), [D0.2](tetera2-devices.md#d0-2), [D1.1](tetera2-devices.md#d1-1), [D1.2](tetera2-devices.md#d1-2), [D1.3](tetera2-devices.md#d1-3); [C0.1](tetera2-core.md#c0-1), [C0.2](tetera2-core.md#c0-2), [C1.1](tetera2-core.md#c1-1), [C1.2](tetera2-core.md#c1-2), [C1.3](tetera2-core.md#c1-3), [C1.4](tetera2-core.md#c1-4); [T1.1](tetera2.md#t1-1), [T1.2](tetera2.md#t1-2), [T1.3](tetera2.md#t1-3), [T1.4](tetera2.md#t1-4), [T1.5](tetera2.md#t1-5), [T1.6](tetera2.md#t1-6), [T1.7](tetera2.md#t1-7) | 21 | 15,200 |
| 2 | [R0.1](tetera2-render.md#r0-1), [R0.2](tetera2-render.md#r0-2), [R2.1](tetera2-render.md#r2-1), [R2.2](tetera2-render.md#r2-2); [P0.1](tetera2-protocol.md#p0-1), [P0.2](tetera2-protocol.md#p0-2), [P2.1](tetera2-protocol.md#p2-1), [P2.2](tetera2-protocol.md#p2-2), [P2.3](tetera2-protocol.md#p2-3), [P2.4](tetera2-protocol.md#p2-4), [P2.5](tetera2-protocol.md#p2-5), [P2.6](tetera2-protocol.md#p2-6); [C2.1](tetera2-core.md#c2-1) to [C2.9](tetera2-core.md#c2-9); [R2.3](tetera2-render.md#r2-3) to [R2.7](tetera2-render.md#r2-7); [T2.1](tetera2.md#t2-1) to [T2.8](tetera2.md#t2-8); [R2.8](tetera2-render.md#r2-8), spike 2 | 35 | 33,800 |
| 3 | P3.1, P3.2; C3.1 to C3.4; R3.1 to R3.7; T3.1 to T3.7 | 20 | 18,700 |
| 4 | U10, U11; P4.1 to P4.6; C4.1 to C4.10; R4.1 to R4.7, with spike 3 in R4.7; T4.1 to T4.3 | 28 | 24,600 |
| 5 | C5.1 to C5.6; T5.1 to T5.3 | 9 | 9,300 |
| 6 | U12 to U15; P6.1 to P6.4; D6.1 to D6.5; C6.1 to C6.5; R6.1 to R6.3; T6.1 to T6.5 | 26 | 20,800 |
| 7 | X0.1, X0.2, X7.1 to X7.7; C7.1 to C7.5; R7.1 to R7.3; T7.1 to T7.5 | 22 | 21,200 |
| 8 | C8.1 to C8.4; T8.1 to T8.5 | 9 | 5,800 |

In all, 170 phases and about 150,000 lines by their first estimates. Those of milestones 3 to 8 are rougher, as their specs aren't written yet.

The render scaffold and its first two phases come first in milestone 2: they need no protocol, and they show early whether WebGPU in a worker draws as spike 1 says it can.

## The spikes

ADR-0001 names three. Each runs as soon as the code it measures exists, and its numbers go into that ADR, as WebGPU's first answer did.

1. **WebGPU in WebView2.**
   - Done on the owner's NVIDIA (Lovelace) machine: WebGPU in the page and in a worker, with OffscreenCanvas.
   - Done on an Intel integrated GPU, in [T1.6](tetera2.md#t1-6): the same machine's UHD Graphics 770, with the same limits, in the desktop app and in Edge.
2. **The renderer's performance,** at the end of milestone 2, in [R2.8](tetera2-render.md#r2-8): orbit 10 million triangles and 50 million points at 120 Hz, and measure how fast picking answers, in WebView2 and in Chrome. Before milestone 3 adds more to draw.
3. **Streaming,** in milestone 4's R4.7: a 2 GB OME-Zarr volume and a large point cloud, over loopback and over 1 GbE. Measure the time to the first frame and to full resolution.

## ADR-0002's tests, by milestone

The split between the planes is proved as it is built, not at the end:

| Test | Milestone |
|---|---|
| The fence: acknowledgements delivered before their changes; the UI never shows the old state | 2: [T2.7](tetera2.md#t2-7) |
| Reconnecting: sockets killed mid-stream; the client resumes from its version without a reload | 2: [C2.5](tetera2-core.md#c2-5), [R2.3](tetera2-render.md#r2-3), [T2.7](tetera2.md#t2-7) |
| Replay: a document rebuilt from its journal and the content store has the same hashes | 2: [C2.4](tetera2-core.md#c2-4); again in 5: C5.2 |
| A slow client: one client throttled to 1 Mbit/s; the others and the command latency don't change | 4: C4.9 |
| Bulk against control: 2 GB downloaded while commands are sent; the 99th percentile of command latency stays in budget | 4: C4.9 |
| Garbage collection: chunks the undo history refers to survive; the rest go | 4: C4.7 |

## Working across the repositories

ADR-0003, decision 9:

- the repositories are cloned side by side under `C:\repos\`;
- a change across them lands bottom-up, one pull request per repository;
- Rust dependencies between them use git tags; a `[patch]` table in `C:\repos\.cargo\config.toml` works on two at once, and nothing from a local checkout is ever committed;
- every repository runs its checks and releases on the owner's machine, as tetera2 does ([ADR-0006](../adr/0006-local-ci-and-releases.md)), with the same toolchain (1.98.1, MSVC), the same licence list and the same two-week rule for dependencies.
