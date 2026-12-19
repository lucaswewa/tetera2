# tetera2-render: the plan

- Status: Draft
- Date: 2026-12-18

The renderer: Rust on wgpu, with WGSL shaders, compiled to wasm and run in a Web Worker on an OffscreenCanvas, on WebGPU ([ADR-0001](../adr/0001-three-tiers-and-the-renderer-in-the-page.md)). It also owns the data plane's client: it subscribes to the scene and fetches the chunks itself. It publishes an npm tarball for the page and a Rust crate by tag for native use. It depends on tetera2-protocol and never on the core. [The plan](README.md) says what each milestone is for.

## The scaffold

- **A Rust workspace:**

  | Crate | Holds |
  |---|---|
  | `tetera2-render` | the renderer: the scene, the GPU resources cached by content hash, the passes. No platform code |
  | `tetera2-render-web` | the wasm entry: the worker, the OffscreenCanvas surface, the scene subscription and the chunk fetcher |
  | `tetera2-render-native` | a headless build, for golden images on WARP; later the escape hatch, in the core's process |

- **The npm package, `@tetera2/render`:** the wasm, the worker's script, its JavaScript glue and its `.d.ts`, built by wasm-bindgen's CLI at the version of the `wasm-bindgen` crate. Released as `tetera2-render-<version>.tgz` with `SHA256SUMS`.
- **The interface is messages only** (ADR-0001, decision 3):
  - in: the core's endpoint, input events, camera commands, tool state;
  - out: picks, hover, frame statistics, errors.

  tetera2's `viewport/` is the only code that uses it (ADR-0005).
- **The same rules as tetera2,** with the `wasm32-unknown-unknown` target added to `rust-toolchain.toml`: a download, with the owner's word.
- **Local CI and releases** as tetera2's ([ADR-0006](../adr/0006-local-ci-and-releases.md)), with two more kinds of test:
  - **golden images,** drawn natively on WARP, Windows' software GPU, through wgpu's DX12 backend and its fallback adapter, compared within a tolerance;
  - **a page of its own,** served by its xtask, where Playwright checks in Edge that the worker starts, draws and answers a pick.

## Milestone 2: a mesh on screen (0.1.0)

- **The worker:** WebGPU on an OffscreenCanvas, resized with the canvas and its device pixel ratio, and recovering from a lost device.
- **The data plane's client:**
  - it subscribes to `scene`, applies changes in version order, and resumes from the last version applied;
  - it fetches chunks over the data WebSocket by priority, and cancels those no longer needed.
- **The GPU cache:** buffers keyed by content hash, so a chunk is uploaded once whatever refers to it.
- **Meshes:** lit, with depth in reversed Z and positions relative to the camera in f32, so nothing jitters far from the origin.
- **Orbit, pan and zoom,** from the input the page forwards.
- **Drawing on demand:** a frame only when the scene, the camera or the view changes.
- **Frame statistics:** frame time, triangles drawn, bytes on the GPU.
- **Then spike 2:** 10 million triangles and 50 million points at 120 Hz, and picking's latency, in WebView2 and in Chrome. The result goes into ADR-0001.

## Milestone 3: CAD-style interaction (0.2.0)

- **Picking from an object-ID buffer,** read back asynchronously, fast enough to hover on every mouse move.
- **Selection:** highlight, outline, box selection.
- **Snapping** to vertices, edges and surface points, from depth readback and the chunk's copy on the CPU.
- **Section planes,** and previews of gizmo drags.
- **Wide edges and silhouettes.**
- **Labels** pinned to geometry, with glyphon, if it builds for wasm.
- **Instancing and culling** for large models; order-independent transparency.

## Milestone 4: big data, streamed (0.3.0)

- **Levels of detail:** visible coarse levels first, then visible fine levels, then prefetch, cancelling what leaves the view.
- **The swap rule:** an entity whose data changes from A to B is drawn as A until B's coarsest level arrives (ADR-0002, decision 3).
- **Volumes:** ray-casting through multiscale bricks, with transfer functions, within the adapter's 3D-texture limit of 2,048 a side.
- **Point clouds:** an octree's nodes by screen-space error, as Potree draws them.
- **Images** with colour maps, from tiled pyramids.
- **A GPU memory budget,** with the least recently seen chunks evicted.
- **Then spike 3:** a 2 GB OME-Zarr volume and a large point cloud, over loopback and over 1 GbE: the time to the first frame and to full resolution.

## Milestone 6: live devices (0.4.0)

- **Live streams in the viewport,** such as volume planes, with frames from before a settings change told apart from those after it.
- **Acknowledgements after painting,** so the core paces the stream.

## Milestone 7: extensions (0.5.0)

- **A declarative scene API for extensions:** points, lines, meshes, volumes, images, labels. Never raw render passes. Rerun's `re_renderer` is a design reference.
- **Interactive tools** that extensions add, with their previews drawn here.

## Open

- **Several viewports in one page:** one worker each, or one worker drawing them all.
- **The escape hatch:** when to run `tetera2-render-native` in the core's process under a transparent WebView2, and how input reaches it.
