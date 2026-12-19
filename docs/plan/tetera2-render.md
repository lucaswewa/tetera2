# tetera2-render: the plan

- Status: Draft
- Date: 2026-12-18

The renderer: Rust on wgpu, with WGSL shaders, compiled to wasm and run in a Web Worker on an OffscreenCanvas, on WebGPU ([ADR-0001](../adr/0001-three-tiers-and-the-renderer-in-the-page.md)). It also owns the data plane's client: it subscribes to the scene and fetches the chunks itself. It publishes an npm tarball for the page and a Rust crate by tag for native use. It depends on tetera2-protocol and never on the core.

[The plan](README.md) says what each milestone is for, and [how phases work](README.md#how-phases-work). The ADRs named here are tetera2's, in [`docs/adr/`](../adr/README.md).

## The crates and the package

| Crate | Holds |
|---|---|
| `tetera2-render` | the renderer: the scene, the GPU resources cached by content hash, the passes. No platform code |
| `tetera2-render-web` | the wasm entry: the worker, the OffscreenCanvas surface, the scene subscription and the chunk fetcher |
| `tetera2-render-native` | a headless build, for golden images on WARP; later the escape hatch, in the core's process |

- **The npm package, `@tetera2/render`:** the wasm, the worker's script, its JavaScript glue and its `.d.ts`, built by wasm-bindgen's CLI at the version of the `wasm-bindgen` crate.
- **The interface is messages only** (ADR-0001, decision 3):
  - in: the core's endpoint, input events, camera commands, tool state;
  - out: picks, hover, frame statistics, errors.

  tetera2's `viewport/` is the only code that uses it (ADR-0005).

## Milestone 2: a mesh on screen

The scaffold and the first two phases come before the protocol's, since they need none of it ([the order](README.md#the-order-of-the-phases)).

<a id="r0-1"></a>
### R0.1: The workspace and its rules

**Goal.** The three crates and the package build, native and wasm, under tetera2's rules.
**Depends on** nothing · **Estimate** 600 · **ADRs** 0001, 0003

**Scope**
- The workspace, with tetera2's toolchain, formatting, lints, licence list and `CLAUDE.md`.
- `wasm32-unknown-unknown` in `rust-toolchain.toml`: a download, with the owner's word.
- The package's skeleton: `package.json`, the glue, the `.d.ts`.

**Try it.** `cargo build -p tetera2-render-web --target wasm32-unknown-unknown`, then the package's build.
**Tests.** The build itself; one unit test a crate.
**Review** starts at the workspace's `Cargo.toml` and the package's exports.

<a id="r0-2"></a>
### R0.2: Local CI and releases

**Goal.** `cargo xtask gate`, `ci` and `release` run here as in tetera2 ([ADR-0006](../adr/0006-local-ci-and-releases.md)), with the wasm build in them.
**Depends on** R0.1 · **Estimate** 1,900, most of it adapted from tetera2's xtask · **ADRs** 0006

**Scope**
- The gate: the Rust checks, native and wasm; wasm-bindgen; the package's lint and typecheck.
- A page of the repository's own, served by xtask on port 0, where Playwright drives the worker in Edge.
- `release <tag>`: the crate by its tag; the package as `tetera2-render-<version>.tgz`, with `SHA256SUMS`.

**Try it.** `cargo xtask ci`; `cargo xtask page` opens the page.
**Tests.** xtask's own, as tetera2's.
**Review** as a diff against tetera2's `xtask/` at the commit the pull request names; then the wasm steps, which are new.

<a id="r2-1"></a>
### R2.1: The worker and its surface

**Goal.** The worker draws with WebGPU on an OffscreenCanvas, and keeps drawing through resizes and a lost device.
**Depends on** R0.2 · **Estimate** 1,300 · **ADRs** 0001, decision 2

**Scope**
- The worker: a wgpu device on WebGPU, an OffscreenCanvas surface; a clear and a test triangle.
- Resizing with the canvas and its device pixel ratio.
- Recovering from a lost device.
- The message API's first messages: start, resize, stop, errors.

**Try it.** `cargo xtask page`: the triangle, which stays sharp when the window is resized or zoomed.
**Tests.** Playwright on the page: the worker starts and draws (a pixel read back), survives a resize, and reports a lost device.
**Review** starts at the worker's message loop.

<a id="r2-2"></a>
### R2.2: Golden images on WARP

**Goal.** The renderer's output is checked without a GPU, as images.
**Depends on** R2.1 · **Estimate** 900 · **ADRs** 0001, decision 3

**Scope**
- `tetera2-render-native` draws a scene offscreen on wgpu's DX12 backend, with its fallback adapter: WARP.
- Images compared within a tolerance against committed ones, and a command that writes them again on purpose.

**Try it.** `cargo test -p tetera2-render-native`; change the triangle's colour, and it fails with the difference saved beside it.
**Tests.** The comparison, broken on purpose once.
**Review** starts at the tolerance.

<a id="r2-3"></a>
### R2.3: The scene client

**Goal.** The worker follows the core's scene: it applies changes in order, and resumes after a lost connection.
**Depends on** R2.2, [P2.6](tetera2-protocol.md#p2-6), [C2.9](tetera2-core.md#c2-9) · **Estimate** 1,200 · **ADRs** 0002, decision 4

**Scope**
- `subscribe {topic: "scene", since}` over a WebSocket, authenticated in its first message.
- Changes applied in version order, a resync handled, a reconnection resumed from the last version applied.
- The scene's state in the worker, with no GPU work yet.

**Try it.** The page against a core: import a mesh with `curl`, and the page's log shows the entity.
**Tests.** Against the pinned core: changes in order; killed sockets resumed without a resync; a resync rebuilds the scene.
**Review** starts at the version check before a change is applied.

<a id="r2-4"></a>
### R2.4: The chunk fetcher and the GPU cache

**Goal.** Chunks are fetched by priority, cancelled when no longer needed, and uploaded once.
**Depends on** R2.3 · **Estimate** 1,200 · **ADRs** 0002, decision 5

**Scope**
- The data WebSocket: requests with priorities, cancellations.
- GPU buffers keyed by content hash.
- Chunks decoded in the worker, with protocol's decoders.

**Try it.** The page's statistics: chunks requested, received, cancelled, cached.
**Tests.** A chunk two entities share is fetched and uploaded once; a cancelled request is never decoded.
**Review** starts at the cache's keys and lifetimes.

<a id="r2-5"></a>
### R2.5: Meshes

**Goal.** Meshes drawn lit, without jitter far from the origin, and only when something changes.
**Depends on** R2.4 · **Estimate** 1,500 · **ADRs** 0001

**Scope**
- A lit mesh pass; depth in reversed Z; positions relative to the camera in f32.
- Drawing on demand.
- Frame statistics: frame time, triangles drawn, bytes on the GPU.

**Try it.** An imported mesh in the page; the statistics stay at zero frames while nothing changes.
**Tests.** Golden images of fixture meshes, one of them a million units from the origin.
**Review** starts at the camera-relative transform.

<a id="r2-6"></a>
### R2.6: Orbit, pan and zoom

**Goal.** The page's input moves the camera, and the page has the typed API it will use.
**Depends on** R2.5 · **Estimate** 900 · **ADRs** 0001, decision 3

**Scope**
- Pointer, wheel and key events, forwarded by the page, turned into orbit, pan and zoom.
- Camera commands: fit to the scene, standard views.
- The package's `.d.ts` complete for milestone 2.

**Try it.** Orbit the imported mesh in the page; double-click fits it.
**Tests.** Playwright drives the input and checks the camera's state; golden images of the standard views.
**Review** starts at the `.d.ts`: it's tetera2's interface.

<a id="r2-7"></a>
### R2.7: Release 0.1.0

**Depends on** R2.6 · **Estimate** 100
**Scope.** The version, a CHANGELOG, the tag with the owner's word, and the release with the package's tarball.

<a id="r2-8"></a>
### R2.8: Spike 2, the renderer's performance

**Goal.** Know how far milestone 2's renderer is from 10 million triangles and 50 million points at 120 Hz, before milestone 3 adds more to draw.
**Depends on** R2.7, [T2.8](tetera2.md#t2-8) · **Estimate** 400 · **ADRs** 0001

**Scope**
- A generated scene of each size, on the page.
- Frame times while orbiting, and picking's latency once it exists, in WebView2 and in Chrome.
- The numbers recorded in tetera2's ADR-0001, in a tetera2 pull request of their own.

**Try it.** `cargo xtask page --bench`.
**Review** starts at how the frame time is measured.

## Milestones 3 to 7

Written out in full when the milestone before them ends.

| Phase | Title | Depends on | Estimate |
|---|---|---|---|
| R3.1 | Picking from an object-ID buffer, read back asynchronously; hover on every mouse move | R2.8, P3.2 | 1,300 |
| R3.2 | Selection: highlight, outline, box selection | R3.1 | 1,000 |
| R3.3 | Snapping to vertices, edges and surface points, from depth readback | R3.2 | 1,300 |
| R3.4 | Section planes, and previews of gizmo drags | R3.3 | 1,200 |
| R3.5 | Wide edges and silhouettes | R3.4 | 900 |
| R3.6 | Labels with glyphon, if it builds for wasm; instancing and culling | R3.5 | 1,400 |
| R3.7 | Order-independent transparency; release 0.2.0 | R3.6 | 1,000 |
| R4.1 | Levels of detail: visible coarse, visible fine, prefetch; cancelling what leaves the view | R3.7, P4.6 | 1,200 |
| R4.2 | The swap rule: an entity drawn as A until B's coarsest level arrives | R4.1 | 600 |
| R4.3 | Volumes: ray-casting through multiscale bricks, with transfer functions | R4.2 | 1,800 |
| R4.4 | Point clouds: octree nodes by screen-space error | R4.2 | 1,500 |
| R4.5 | Images with colour maps, from tiled pyramids | R4.2 | 900 |
| R4.6 | A GPU memory budget, with the least recently seen chunks evicted; release 0.3.0 | R4.3, R4.4, R4.5 | 800 |
| R4.7 | Spike 3: streaming a 2 GB OME-Zarr volume and a large point cloud, over loopback and 1 GbE | R4.6, C4.10 | 400 |
| R6.1 | Live streams in the viewport, such as volume planes, told apart by their settings counter | R4.7, P6.4 | 1,100 |
| R6.2 | Acknowledgements after painting | R6.1 | 500 |
| R6.3 | Release 0.4.0 | R6.2 | 100 |
| R7.1 | A declarative scene API for extensions: points, lines, meshes, volumes, images, labels | R6.3 | 1,300 |
| R7.2 | Interactive tools that extensions add, with their previews | R7.1 | 1,200 |
| R7.3 | Release 0.5.0 | R7.2 | 100 |

## Open

- **Several viewports in one page:** one worker each, or one worker drawing them all.
- **The escape hatch:** when to run `tetera2-render-native` in the core's process under a transparent WebView2, and how input reaches it.
