# The architecture

tetera2 is scientific software with CAD-style interaction over scientific data: meshes, volumes, images and point clouds. It has no B-rep kernel. It runs on Windows 11, as a desktop app, and the same UI runs in a browser against a remote core.

## Three tiers

```
┌──────────────────────── the page: WebView2, or Chrome and Edge ─────────────────────────┐
│  UI: Vue 3 (web/)                         │  Viewport: Rust + wgpu → wasm, on WebGPU     │
│  panels, tools, the feature history       │  in a Web Worker on an OffscreenCanvas       │
│  commands, queries, jobs, telemetry       │  scene changes, content chunks, streams      │
└──────────────┬────────────────────────────┴──────────────────┬──────────────────────────┘
               │ control plane: HTTP + WebSocket               │ data plane: by handle
┌──────────────┴───────────────────────────────────────────────┴──────────────────────────┐
│  Core: headless Rust (tetera2-core), served by teta-wot                                  │
│  the document as immutable snapshots, a journal of commands, a graph engine, jobs        │
└──────────────┬──────────────────────────────┬────────────────────────────────────────────┘
               │ WoT actions and properties   │ C ABI, Python, WASM components
           Devices (tetera2-devices)       Extensions (tetera2-ext-sdk)
```

- **The renderer runs in the page,** on the desktop and in the browser alike ([ADR-0001](adr/0001-three-tiers-and-the-renderer-in-the-page.md)). Quick feedback is drawn there, such as orbiting, hovering, snapping and previews. Exact results come from the core, as journaled commands computed in f64: measurements, committed transforms, registration.
- **Every change is a command,** applied in a transaction that publishes a new snapshot and a change. That gives undo, replay, provenance and recovery.
- **The camera, the selection and the layout belong to each client;** the document is shared.

## Two planes

| Class | Plane | What it carries | Guarantee |
|---|---|---|---|
| Command | control | changes to the document or the devices | applied once; the acknowledgement names the version it made |
| Query | control | reads | from one snapshot, which the result names |
| Job | control | long work | a handle at once; progress coalesced |
| Change | control | what each transaction did | reliable, in version order, resumable |
| Telemetry | control | latest values | coalesced to the client's rate |
| Content | data | mesh clusters, Zarr chunks, tiles | immutable, by content hash or generation; pulled |
| Stream | data | camera preview, live planes, plots | numbered, newest wins, paced by acknowledgement |

Control messages carry handles, never bulk bytes. The data plane never changes state. Bulk data never delays a control message. The rules, the subscription protocol and the tests that prove the split are in [ADR-0002](adr/0002-the-control-and-data-planes.md).

## The repositories

```
tetera2 ──→ tetera2-core ──→ teta-wot
   │             ├─────────→ tetera2-protocol
   │             └─────────→ tetera2-ext-sdk
   ├──────→ tetera2-render ─→ tetera2-protocol
   └──────→ tetera2-devices ─→ teta-wot, tetera2-protocol
```

tetera2, this repository, is the only one that sees everything, and nothing depends on it. It ships two things, both built from pinned releases ([ADR-0003](adr/0003-repositories-pins-and-deliverables.md)):

- **the desktop installer:** the desktop build of the UI in the Tauri shell, with the core's server as its sidecar ([ADR-0004](adr/0004-the-desktop-shell-and-the-core-sidecar.md));
- **the server bundle:** the core's server and the browser build, which it serves.

## In this repository

The web app's layers and its two hosts are in [ADR-0005](adr/0005-the-web-app-its-layers-and-hosts.md):

```
web/src/
  ui/         tokens and components, on Reka UI
  api/        the core's client: the connection, the version check, later the sockets and fences
  host/       the platform: browser.ts, desktop.ts (Tauri), settings
  viewport/   <Viewport>, and later the adapter to @tetera2/render
  features/   one folder per panel, tab or tool
  app/        the shell, the router, the strings, the session
```
