# ADR-0001: Three tiers, and the renderer in the page

- Status: Proposed
- Date: 2026-12-18

## Context

- **The goal is CAD-style interaction over scientific data:** meshes, volumes, images and point clouds, which are orbited, picked, snapped to, measured, sectioned and edited. It isn't parametric solid modelling, so there is no B-rep kernel.
- **Windows 11 only,** on x86_64. Its webview, WebView2, is Chromium, the same engine as Chrome and Edge.
- **The same UI must run in a browser against a remote core.** So whatever draws the 3D must be able to run inside a web page.
- **Extensibility** in the UI, the algorithms, the hardware and the workflows.
- **What exists:** teta-wot serves Things over HTTP and WebSocket. Tetera's app is Vue 3 and draws in the browser with VTK.js and OpenSeadragon, which copy every mesh and volume into JavaScript.

## Decision

1. **Three tiers:**
   - **the core,** headless Rust (tetera2-core). The document is a series of immutable snapshots, changed only by a single writer in transactions. Every change is a serialisable command, journaled, which gives undo, replay, provenance and recovery. Long work runs as jobs;
   - **the viewport,** a renderer of the project's own in Rust on wgpu, with WGSL shaders, compiled to WebAssembly (tetera2-render);
   - **the UI,** Vue 3 and TypeScript, here in `web/` (ADR-0005).
2. **The renderer runs in the page, in both builds,** drawing with WebGPU in a Web Worker on an OffscreenCanvas, so heavy UI updates never stall the 3D. It draws only when something changes.
3. **The renderer's interface is messages only.** In: scene changes, content chunks, input and camera commands. Out: picks and frame statistics. The same crate then also builds natively:
   - for golden-image tests in CI, on Windows' software GPU (WARP);
   - as an escape hatch, in the core's process under a transparent WebView2, for the day a local workload outgrows streaming, such as GPU compute results shown every frame.
4. **Quick feedback in the renderer, exact results in the core.**
   - In the renderer, with no round trip: orbit, pan and zoom; hover from an object-ID buffer; snapping to vertices, edges and surfaces from depth readback; previews of gizmo drags and section planes; box selection.
   - In the core, as journaled commands in f64: final measurements, committed transforms, registration, segmentation, recomputation.
5. **The feature tree is the operation history:** the core's graph engine runs over the data (filter, segment, isosurface, measure), and recomputes what is downstream of a change.
6. **Each client has its own session state,** the camera, the selection and the layout. The document is shared.
7. **Chrome and Edge are the supported browsers.** Firefox is tested before it is promised.

## Consequences

- **One renderer, hosted one way,** and one DOM: HTML floats over the 3D, `backdrop-filter` works, labels stay with their geometry, and nothing forwards input or relies on transparency.
- **The data is copied into the page.** It never shares GPU memory with the core's compute, so the data plane needs a good streaming path (ADR-0002). The browser needs that path anyway, and the desktop uses it over loopback.
- **WebGPU is a precondition.** wgpu's WebGL2 fallback has no compute shaders, so there is none. The first spike answers whether WebView2 has WebGPU, on an NVIDIA machine and on an Intel integrated GPU, with the limits that matter (the largest buffer, storage binding and 3D texture), and whether OffscreenCanvas works in a worker. The scaffold's viewport probes this and shows it in the status panel.
  - **First answer, 2026-12-18,** on the owner's NVIDIA (Lovelace) machine: WebView2 (Edge 159) has WebGPU, with a largest buffer of 2,048 MiB, a largest storage binding of 2,047 MiB and 3D textures up to 2,048 a side. A worker has WebGPU too, and an OffscreenCanvas there gives a `webgpu` context.
  - **Second answer, 2026-12-18,** on the same machine's Intel integrated GPU, a UHD Graphics 770 (Gen12 LP, driver 32.0.101.7088). The answer is the same in the desktop app (WebView2, Edge 159) and in Edge 159:
    - **The adapter** is `intel gen-12lp`.
    - **Its limits are the NVIDIA's:** a largest buffer of 2,048 MiB, a largest storage binding of 2,047 MiB and 3D textures up to 2,048 a side. Chromium buckets the limits it gives a page, so these are what a page may use, not what each GPU has.
    - **A worker** has WebGPU, an OffscreenCanvas there gives a `webgpu` context, and a clear draws on it.
  - **The page doesn't choose the GPU.** WebGPU gets the adapter that the browser's GPU process runs on, so the viewport's `powerPreference` doesn't pick between two GPUs.
    - With the GPU process on the NVIDIA, forcing low power (`--use-webgpu-power-preference=force-low-power`) leaves the page with no adapter at all.
    - With the GPU process on the Intel GPU, the viewport's request for high performance gets the Intel GPU.
    - To test the Intel GPU on this machine, `--use-adapter-luid=0,<its LUID's low part, from edge://gpu>` moves the GPU process onto it: on Edge's command line, and for WebView2 through `WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS`.
    - So on a machine with two GPUs, the renderer draws on the GPU the browser picks for its GPU process, here the NVIDIA by default, not on the one the viewport asks for.
- **The spikes that follow:** orbit 10 million triangles and 50 million points at 120 Hz, with picking, in WebView2 and in Chrome; stream a 2 GB OME-Zarr volume and a large point cloud, over loopback and over 1 GbE, measuring the time to the first frame and to full resolution.

## Alternatives considered

- **A native wgpu surface under a transparent webview.** Input must be forwarded, the HTML can't blur the 3D, and labels pinned to geometry trail a frame. The browser needs an in-page renderer anyway, which would make two ways to host it.
- **A native viewport window in a hole in the webview.** Any HTML menu or tooltip that crosses it is hidden behind it.
- **VTK.js or three.js in the page,** as Tetera does. Not a renderer of the project's own, and every mesh and volume is copied into JavaScript.
- **A fully native UI,** such as Slint or Dioxus Native. Neither runs the same UI in a browser.
