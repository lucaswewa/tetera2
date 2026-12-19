# tetera2: the plan

- Status: Draft
- Date: 2026-12-18

This repository holds the Vue app, built for the browser and the desktop, the Tauri shell, the decisions that span the repositories and the end-to-end tests. It ships the desktop installer and the server bundle, built from pinned releases ([ADR-0003](../adr/0003-repositories-pins-and-deliverables.md)). [The plan](README.md) says what each milestone is for.

## Done: the scaffold (milestone 0)

- **web/:** both builds; the six layers and their ESLint rule ([ADR-0005](../adr/0005-the-web-app-its-layers-and-hosts.md)); the connection and the version check in `api/`; the WebGPU probe in `viewport/`; a status panel.
- **desktop/:** the Tauri shell, the sidecar's contract and `core_endpoint` ([ADR-0004](../adr/0004-the-desktop-shell-and-the-core-sidecar.md)).
- **xtask:** `gate`, `ci`, `release`, `dev`, `fetch`, `pin`, `bundle` ([ADR-0006](../adr/0006-local-ci-and-releases.md)).

## Milestone 1: a core that starts

Needs core 0.1.0 and devices 0.1.0.

- **Pin them:** `cargo xtask pin core 0.1.0` and `pin devices 0.1.0`. The first real use of `fetch` and its checksums.
- **The end-to-end specs run the pinned core and the simulator.** `gate --e2e` starts both with the ready-line contract, each on port 0 with a temporary folder, and stops them after the specs.
  - The browser build, served by the core with `--web-root`, as the server bundle serves it.
  - The desktop app, through WebView2's remote-debugging port, with Playwright's `connectOverCDP`.
- **The status panel shows "Core connected"** with the core's version, in both builds, and a clear message for a core outside the supported range.
- **The core's client is generated** from `contracts/core/openapi.json`, and `pin` regenerates it. A tool to choose, such as openapi-typescript (MIT).
- **A crash of the core is noticed:** the page says so, and the shell restarts the core on exit code 75 (ADR-0004's future work).
- **The first release, v0.1.0,** with the owner's word at each step. The first that runs `tauri build` to the end; the first bundle on this machine has Tauri download its NSIS tools.
- **The second WebGPU answer,** on an Intel integrated GPU, recorded in ADR-0001.

**Done when:** the installer, on a clean Windows 11 account, starts its core and shows "Core connected, 0.1.0"; the server bundle does the same in Edge and Chrome; `cargo xtask ci` runs every spec against the pinned core.

## Milestone 2: a mesh on screen

Needs protocol 0.1, core 0.2 and render 0.1.

- **api/:**
  - the `doc` subscription: `subscribe {topic: "doc", since}`, resuming from the last version applied, and a full resync when the core says so;
  - the stores apply changes in version order;
  - commands as teta-wot actions, each with an idempotency key and the version it was based on;
  - the fence: a command counts as done only once its acknowledgement's version has been applied.
- **viewport/:** the adapter to `@tetera2/render`, pinned in `package.json` as a release tarball. `<Viewport>` hands its canvas to the render worker as an OffscreenCanvas, with the core's endpoint, and forwards input to it.
- **features/:**
  - `import`: a file goes up as a blob, then an `import` command commits it (ADR-0002, rule 2), in both builds;
  - `scene`: the document's entities as a tree, with visibility.
- **app/:** dockview-vue for the dock layout, saved per client. A dependency to name in its pull request.
- **ADR-0002's tests, on the UI's side:** acknowledgements delivered before their changes never show the old state; killed sockets resume without a reload.

**Done when:** a PLY or STL file imported in one client appears in every other, orbits smoothly, and survives a restart of the core's sockets.

## Milestone 3: CAD-style interaction

- **Tools,** each a feature: select (click and box), measure (distance, angle, area, volume), transform (with a gizmo), section (planes).
- **Quick feedback in the renderer, results from the core** (ADR-0001, decision 4): the tool shows the renderer's preview while dragging, and the core's f64 value once committed.
- **Session state:** the selection, the camera and the active tool belong to the client, in Pinia stores, never in the document.
- **Undo and redo** of the session's own commands, with the core's reason when one can't be undone.
- **Property panels generated from the commands' JSON Schemas,** so a new operation needs no UI code.
- **Shortcuts and strings:** every tool has a shortcut and every string is in `app/strings.ts`.

## Milestone 4: big data, streamed

- **Panels for volumes, point clouds and images:** colour maps, transfer functions, the level of detail loaded.
- **The renderer's frame statistics** in an overlay, and the data plane's metrics in the status panel: bytes per second, cache hits, cancellations.

## Milestone 5: the operation history

- **The graph in Vue Flow:** each operation a node, with typed ports. Editing a parameter recomputes what is downstream; stale and running nodes are shown.
- **Jobs:** progress, coalesced, and cancellation, from the core's job handles.

## Milestone 6: live devices

- **Device panels:** the camera's settings and live preview, the stage's position and moves, from the devices' Thing Descriptions.
- **The controller lock:** who holds it, and asking for it.
- **Live plots in uPlot,** from telemetry at the rate the panel asks for.
- **Streams are acknowledged after they're painted,** so the core paces them (ADR-0002, decision 5).

## Milestone 7: extensions

- **Declarative panels:** an extension's panels are JSON, drawn by `ui/` components, with no code of the extension's in the page.
- **Iframe panels** only with a permission the user grants, talking to the core through a bus of their own.
- **The manifest's commands, menus, toolbars and shortcuts** appear in the app.
- **Installing a `.tetx`** through the core.

## Milestone 8: several clients, remote

- **Signing in** to a remote core, and a session identity for both planes.
- **Viewing and controlling:** the UI shows what the session may do, and asks for the controller lock before any device action.
- **Stale commands:** the core's refusal names what changed, and the UI offers to retry on the new version.
- **Others' presence:** who else is connected to the document.

## Open

- **Signing the installer, and updating the app** (ADR-0004).
- **Firefox:** tested before it's promised (ADR-0001, decision 7).
- **The licence** of tetera2.
