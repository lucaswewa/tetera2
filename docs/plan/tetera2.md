# tetera2: the plan

- Status: Draft
- Date: 2026-12-18

This repository holds the Vue app, built for the browser and the desktop, the Tauri shell, the decisions that span the repositories and the end-to-end tests. It ships the desktop installer and the server bundle, built from pinned releases ([ADR-0003](../adr/0003-repositories-pins-and-deliverables.md)).

[The plan](README.md) says what each milestone is for, and [how phases work](README.md#how-phases-work).

## Milestone 0: the scaffold, done

Merged as [lucaswewa/tetera2#1](https://github.com/lucaswewa/tetera2/pull/1), before phases had IDs:

- **web/:** both builds; the six layers and their ESLint rule ([ADR-0005](../adr/0005-the-web-app-its-layers-and-hosts.md)); the connection and the version check in `api/`; the WebGPU probe in `viewport/`; a status panel.
- **desktop/:** the Tauri shell, the sidecar's contract and `core_endpoint` ([ADR-0004](../adr/0004-the-desktop-shell-and-the-core-sidecar.md)).
- **xtask:** `gate`, `ci`, `release`, `dev`, `fetch`, `pin`, `bundle` ([ADR-0006](../adr/0006-local-ci-and-releases.md)).

## Milestone 1: a core that starts

<a id="t1-1"></a>
### T1.1: The pins, and the specs against a real core

**Goal.** The end-to-end specs run against the pinned core and simulator, not against no core.
**Depends on** [C2.9](tetera2-core.md#c2-9), [D1.3](tetera2-devices.md#d1-3) · **Estimate** 1,000 · **ADRs** 0003, 0004

**Scope**
- `cargo xtask pin core 0.2.0` and `pin devices 0.1.0`: the first real use of `fetch` and its checksums. Core 0.2.0, not 0.1.0, which has no tag: the owner's choice, on 2026-12-19, as 0.2.0 was out before T1.1 began.
- `gate --e2e` starts the core and the simulator with the ready-line contract, each on port 0 with a temporary folder, and stops them after the specs.
- The specs reach the core through `TETERA2_CORE_URL` and its token.

**Try it.** `cargo xtask gate --e2e`: the log shows both ready lines, then the specs, then both stopped.
**Tests.** A spec that the status panel says "Core connected"; one that a core which never writes its ready line fails the run within its time limit.
**Review** starts at how xtask starts and stops the two servers.

<a id="t1-2"></a>
### T1.2: The browser build, served by the core

**Goal.** The server bundle's browser build works, served by the core as a user gets it.
**Depends on** T1.1 · **Estimate** 700 · **ADRs** 0003, 0004, decision 8

**Scope**
- The browser build finds the core at its own origin when the core serves it with `--web-root`.
- The status panel: "Core connected" and its version; a clear message for a core outside the supported range, naming both.
- The specs run against the core serving the build.

**Try it.** `cargo xtask bundle`'s browser build, served by the pinned core, in Edge and Chrome.
**Tests.** A spec in each case: connected; too old; too new.
**Review** starts at how `api/` picks the core's URL in each build.

<a id="t1-3"></a>
### T1.3: The desktop app's specs

**Goal.** The desktop app is tested end to end, as the browser build is.
**Depends on** T1.2 · **Estimate** 900 · **ADRs** 0003, decision 8

**Scope**
- xtask starts the desktop app with WebView2's remote-debugging port, on a port of its own.
- Playwright connects with `connectOverCDP` and runs the specs both builds share.

**Try it.** `cargo xtask gate --e2e` shows the shared specs run twice, browser and desktop.
**Tests.** The shared specs; one that the sidecar is stopped when the window closes.
**Review** starts at how a spec says which builds it runs in.

<a id="t1-4"></a>
### T1.4: The generated client

**Goal.** Calls to the core are typed from its own contract, and can't drift from it.
**Depends on** T1.3 · **Estimate** 900 · **ADRs** 0003, 0005

**Scope**
- TypeScript generated from `contracts/core/openapi.json`, committed, with a gate step that fails when it's stale. The tool to name in the pull request, such as openapi-typescript (MIT).
- `pin` regenerates it.
- `api/` calls the `system` Thing through it.

**Try it.** Change a type in `contracts/core/`: the typecheck fails where the app used it.
**Tests.** The stale check, broken on purpose once.
**Review** starts at `api/`'s use of the generated types.

<a id="t1-5"></a>
### T1.5: When the core stops

**Goal.** The app notices a core that crashed, and the shell restarts one that asks to be (ADR-0004's future work).
**Depends on** T1.4 · **Estimate** 900 · **ADRs** 0004

**Scope**
- The page checks the core while it runs, not only when it starts, and says when it's gone.
- The shell restarts the sidecar on exit code 75, and the page reconnects with the new endpoint.

**Try it.** `cargo xtask dev`, then end the core's process: the page says so. A core that exits with 75 comes back.
**Tests.** Both, in the desktop specs.
**Review** starts at the shell's restart and its limit on attempts.

<a id="t1-6"></a>
### T1.6: WebGPU on an Intel integrated GPU

**Goal.** The second answer to spike 1, recorded in ADR-0001.
**Depends on** nothing · **Estimate** under 100, docs mostly

**Scope.** The status panel's WebGPU probe in the desktop app and in Edge, on an Intel integrated GPU: the adapter, the limits, a worker with an OffscreenCanvas. The numbers in ADR-0001.
**Try it.** The installer or `cargo xtask dev` on that machine.

<a id="t1-7"></a>
### T1.7: Release v0.1.0

**Goal.** The first release, made and checked end to end for the first time.
**Depends on** T1.5 · **Estimate** 100

**Scope**
- The tag with the owner's word, then `cargo xtask release v0.1.0`. The first that runs `tauri build` to the end; the first bundle on this machine has Tauri download its NSIS tools, with the owner's word. The owner gave it on 2026-12-20, for a trial bundle before the tag.
- serde_json 1.0.157, which fixes three advisories, and deny.toml's three ignores for it dropped, before the tag: the owner's choice, on 2026-12-20, over tagging with the ignores. Taken that day, 13 days old, by the owner's word, as CLAUDE.md allows for an advisory that only a newer version fixes.
- CHANGELOG.md, with what 0.1.0 holds and its known limits, as the core's and the simulator's have.
- The installer tried on a clean Windows 11 account.

**Try it.** The installer starts its core and shows "Core connected, 0.2.0"; the server bundle does the same in Edge and Chrome.

## Milestone 2: a mesh on screen

<a id="t2-1"></a>
### T2.1: The document's subscription

**Goal.** The UI's stores follow the document as it changes, and resume after a lost connection.
**Depends on** T1.7, [C2.9](tetera2-core.md#c2-9) · **Estimate** 1,300 · **ADRs** 0002, decision 4; 0005

**Scope**
- `api/`: `subscribe {topic: "doc", since}`, authenticated in the socket's first message; changes applied in version order; a resync; a reconnection resumed from the last version applied.
- A Pinia store of the document's entities, fed only by changes.

**Try it.** Import a mesh with `curl`: the store's entities, shown on a development page, follow.
**Tests.** Unit tests on recorded changes; a spec against the core that kills the socket and resumes.
**Review** starts at the version check before a change is applied.

<a id="t2-2"></a>
### T2.2: Commands and the fence

**Goal.** A command the UI sends counts as done only once its change is applied, so the UI never snaps back.
**Depends on** T2.1 · **Estimate** 1,000 · **ADRs** 0002, decisions 3 and 6

**Scope**
- Commands as the core's actions, through the generated client, each with an idempotency key and the version it was based on.
- The fence: an acknowledgement naming version 42 resolves when change 42 has been applied.
- Retrying a command whose acknowledgement was lost, with the same key.

**Try it.** A development page sends a command and shows its states: sent, acknowledged, applied.
**Tests.** Unit: acknowledgements before their changes, after them, and lost.
**Review** starts at the fence.

<a id="t2-3"></a>
### T2.3: The viewport and the renderer

**Goal.** `<Viewport>` runs `@tetera2/render`'s worker on its canvas, in both builds.
**Depends on** T2.2, [R2.7](tetera2-render.md#r2-7) · **Estimate** 1,000 · **ADRs** 0001, 0005

**Scope**
- `@tetera2/render` pinned in `package.json` as its release tarball, with its integrity hash.
- `viewport/`: the canvas handed to the worker as an OffscreenCanvas, with the core's endpoint; input forwarded; the worker's errors shown.
- The content security policy allows the worker and its wasm, as ADR-0004 has it.

**Try it.** An imported mesh orbits in both builds.
**Tests.** A spec in each build: the viewport draws (a pixel read back) and follows an orbit.
**Review** starts at the adapter: it's the only code that knows the renderer's messages.

<a id="t2-4"></a>
### T2.4: The dock layout

**Goal.** Panels dock around the viewport, and the layout is kept per client.
**Depends on** T2.3 · **Estimate** 800 · **ADRs** 0005

**Scope**
- dockview-vue in `app/`, a dependency to name in the pull request.
- The viewport in the centre; the status panel as the first docked panel.
- The layout saved through `host/`'s settings, per client.

**Try it.** Move the status panel, reload: it stays where it was.
**Tests.** A spec in each build that the layout survives a reload.
**Review** starts at how a feature registers its panel.

<a id="t2-5"></a>
### T2.5: Importing a file

**Goal.** A user imports a mesh from the UI, in either build.
**Depends on** T2.4 · **Estimate** 900 · **ADRs** 0002, rule 2

**Scope**
- `features/import/`: a file chosen in the page goes up as a blob; then an `import` command commits it.
- The job's progress and its failure, with the core's reason.

**Try it.** Import a PLY from the toolbar: it appears in the viewport.
**Tests.** Specs: a good file in each build; a broken one shows its reason and changes nothing.
**Review** starts at the two steps, upload then command.

<a id="t2-6"></a>
### T2.6: The scene tree

**Goal.** The document's entities as a tree, where they're shown and hidden.
**Depends on** T2.5 · **Estimate** 800 · **ADRs** 0005

**Scope.** `features/scene/`: the entities from the store; visibility, as a command; selection in the tree, as session state.
**Try it.** Hide an entity in one client: it's hidden in the other client too.
**Tests.** Unit and a spec with two clients.
**Review** starts at what is a command and what is session state.

<a id="t2-7"></a>
### T2.7: ADR-0002's tests on the UI's side

**Goal.** The fence and the reconnection proved against a real core, as ADR-0002 asks.
**Depends on** T2.6 · **Estimate** 700 · **ADRs** 0002

**Scope.** Specs that delay the core's changes behind their acknowledgements, and that kill the sockets mid-stream. A way for tests to do both, through a proxy of the tests' own.
**Try it.** `cargo xtask gate --e2e`.
**Tests.** Both, broken on purpose once: without the fence, the old state shows.
**Review** starts at the proxy.

<a id="t2-8"></a>
### T2.8: Release v0.2.0

**Depends on** T2.7 · **Estimate** 100
**Scope.** The pins on core 0.2.0 and render 0.1.0, the tag with the owner's word, and `cargo xtask release v0.2.0`.

## Milestones 3 to 8

Written out in full when the milestone before them ends.

| Phase | Title | Depends on | Estimate |
|---|---|---|---|
| T3.1 | Session state: the selection, the camera and the active tool, in stores | T2.8, R3.7, C3.4 | 700 |
| T3.2 | The select tool: click and box | T3.1 | 800 |
| T3.3 | The measure tool: the renderer's preview, the core's f64 result | T3.2 | 1,100 |
| T3.4 | The transform tool, with a gizmo | T3.3 | 1,100 |
| T3.5 | The section tool | T3.4 | 800 |
| T3.6 | Undo and redo, with the core's reason when one can't be; property panels generated from schemas | T3.5 | 1,300 |
| T3.7 | Shortcuts for every tool; release v0.3.0 | T3.6 | 600 |
| T4.1 | Panels for volumes, point clouds and images: colour maps, transfer functions, the level of detail loaded | T3.7, R4.6, C4.10 | 1,400 |
| T4.2 | The renderer's frame statistics, and the data plane's metrics | T4.1 | 700 |
| T4.3 | Release v0.4.0 | T4.2 | 100 |
| T5.1 | The operation graph in Vue Flow: nodes, typed ports, stale and running nodes | T4.3, C5.6 | 1,500 |
| T5.2 | Jobs: progress and cancellation | T5.1 | 700 |
| T5.3 | Release v0.5.0 | T5.2 | 100 |
| T6.1 | Device panels from the devices' Thing Descriptions | T5.3, C6.5 | 1,200 |
| T6.2 | The camera's live preview, acknowledged after painting | T6.1, R6.3 | 900 |
| T6.3 | The controller lock: who holds it, and asking for it | T6.2 | 600 |
| T6.4 | Live plots in uPlot, at the rate the panel asks for | T6.3 | 800 |
| T6.5 | Release v0.6.0 | T6.4 | 100 |
| T7.1 | Declarative panels, drawn by `ui/` from an extension's JSON | T6.5, C7.5 | 1,300 |
| T7.2 | Iframe panels, only with a permission the user grants | T7.1 | 1,000 |
| T7.3 | The manifest's commands, menus, toolbars and shortcuts | T7.2 | 900 |
| T7.4 | Installing a `.tetx` through the core | T7.3 | 600 |
| T7.5 | Release v0.7.0 | T7.4 | 100 |
| T8.1 | Signing in to a remote core | T7.5, C8.4 | 900 |
| T8.2 | Viewing and controlling: what the session may do | T8.1 | 700 |
| T8.3 | Stale commands: the refusal, and retrying on the new version | T8.2 | 700 |
| T8.4 | Others' presence on the document | T8.3 | 600 |
| T8.5 | Release v0.8.0 | T8.4 | 100 |

## Open

- **Signing the installer, and updating the app** (ADR-0004).
- **Firefox:** tested before it's promised (ADR-0001, decision 7).
- **The licence** of tetera2.
