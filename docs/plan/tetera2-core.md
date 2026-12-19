# tetera2-core: the plan

- Status: Draft
- Date: 2026-12-18

The headless core: the document, the journal, the graph engine, compute, jobs and storage, served by teta-wot. It publishes the server, `tetera2-server.exe`, with the control plane's contract, `openapi.json` and `thing-descriptions.json` ([ADR-0003](../adr/0003-repositories-pins-and-deliverables.md)). It depends on teta-wot, tetera2-protocol and tetera2-ext-sdk, each by git tag.

[The plan](README.md) says what each milestone is for, and [how phases work](README.md#how-phases-work). The ADRs named here are tetera2's, in [`docs/adr/`](../adr/README.md).

## The crates

Layered: each depends only on those below it, and the server is the only binary.

| Crate | Holds | From |
|---|---|---|
| `tetera2-server` | the binary: the command line, `--managed`, `--web-root`, the routes of its own | C0.1 |
| `tetera2-things` | the teta-wot Things: `system`, `document`, `jobs`, later the devices' clients | C1.2 |
| `tetera2-graph` | the graph engine: operations, ports, parameters, recomputation | C5.1 |
| `tetera2-io` | the file formats, to and from the document | C2.8 |
| `tetera2-compute` | the algorithms, on rayon | C3.1 |
| `tetera2-document` | entities, snapshots, versions, transactions, the journal, sessions and undo | C2.2 |
| `tetera2-content` | the content store: BLAKE3 handles, memory and disk, references, garbage collection | C2.1 |

## Milestone 0: the scaffold

<a id="c0-1"></a>
### C0.1: The workspace and its rules

**Goal.** An empty core that builds, under the same rules as tetera2.
**Depends on** nothing · **Estimate** 500 · **ADRs** 0003

**Scope**
- The workspace: `tetera2-server`, a binary that prints its version, and its `Cargo.toml`, `rust-toolchain.toml` (1.98.1, MSVC), `rustfmt.toml`, `.gitattributes` (LF), `unsafe_code = "forbid"`.
- `deny.toml` with tetera2's licence list; `CLAUDE.md` with tetera2's rules for delivering a change, dependencies and tests; a README.

**Try it.** `cargo run -p tetera2-server -- --version`.
**Tests.** One: the version printed is the crate's.
**Review** starts at `CLAUDE.md` and `deny.toml`, against tetera2's.

<a id="c0-2"></a>
### C0.2: Local CI and releases

**Goal.** `cargo xtask gate`, `ci` and `release` run here as they do in tetera2 ([ADR-0006](../adr/0006-local-ci-and-releases.md)).
**Depends on** C0.1 · **Estimate** 1,800, most of it adapted from tetera2's xtask · **ADRs** 0006

**Scope**
- xtask's `steps`, `gate`, `ci` and `release`, from tetera2's, without the web app's steps.
- `release <tag>` builds the server in release mode and writes the assets ADR-0003 names: `tetera2-server-<version>-x86_64-pc-windows-msvc.zip`, `SHA256SUMS`. The contracts join them in C1.3.

**Try it.** `cargo xtask ci` on the branch's commit; `cargo xtask release v0.0.0` on a tag in a scratch clone, never this repository's.
**Tests.** xtask's own, as tetera2's; a release whose tag isn't the workspace's version fails.
**Review** as a diff against tetera2's `xtask/` at the commit the pull request names.

## Milestone 1: a core that starts

<a id="c1-1"></a>
### C1.1: The managed mode

**Goal.** The server starts as the desktop app's sidecar under ADR-0004's contract.
**Depends on** C0.2 · **Estimate** 1,300 · **ADRs** 0004

**Scope**
- `tetera2-server --managed`: listens on `127.0.0.1:0` through teta-wot's `serve_with_listener`, and writes the ready line within 30 seconds, `{"ready": true, "version", "port", "pid", "token"}`.
- The token: a fresh random secret in a file under `%LOCALAPPDATA%\tetera2\`, whose inherited permissions limit it to the account and administrators.
- Closing stdin stops the server gracefully; exit code 75 asks for a restart.
- Without `--managed`: `--listen <address>`, for a server on the network.

**Try it.** `cargo run -p tetera2-server -- --managed` prints the ready line; `curl` the port; close stdin with Ctrl+Z and Enter, and it stops.
**Tests.** The binary started by the test: the ready line parsed, the port answering, the token file readable, stopped by closing stdin within 5 seconds.
**Review** starts at the ready line's code and its test.

<a id="c1-2"></a>
### C1.2: The system Thing, the token, CORS and the web root

**Goal.** The core answers tetera2's version check, and only the clients it should.
**Depends on** C1.1, [U09](teta-wot.md#u09) · **Estimate** 1,000 · **ADRs** 0004, 0005

**Scope**
- The `system` Thing, `api_version` `0.1.0`: the API's version, which changes only when the API does.
- The token required as a bearer token, through teta-wot's `Security`.
- CORS for `http://tauri.localhost` and the server's own origin only, and refusing an unexpected `Host`, through teta-wot v0.3.0.
- `--web-root <folder>` serves a folder at `/`, for the server bundle's browser build.

**Try it.** `GET /system/api_version` with and without the token; a request with `Origin: http://example.com` gets no CORS headers.
**Tests.** The token refused and accepted; CORS for each origin; the web root's files served, and nothing outside it.
**Review** starts at the router's setup: which layers, in which order.

<a id="c1-3"></a>
### C1.3: The contracts, written by the server

**Goal.** `openapi.json` and `thing-descriptions.json` come from the server itself, so they can't drift from it.
**Depends on** C1.2 · **Estimate** 500 · **ADRs** 0003

**Scope**
- `tetera2-server --print-openapi` and `--print-thing-descriptions`.
- The contracts committed in `contracts/`, and a gate step that fails when they're stale.
- `release` adds both to its assets.

**Try it.** Rename a property of `system`: the gate fails until `cargo xtask contracts` writes them again.
**Tests.** The stale check, broken on purpose once.
**Review** starts at the committed contracts.

<a id="c1-4"></a>
### C1.4: Release 0.1.0

**Goal.** The first release, which tetera2 can pin.
**Depends on** C1.3 · **Estimate** 100

**Scope.** The version, a CHANGELOG, then the tag with the owner's word, `cargo xtask release v0.1.0`, and the GitHub release from `dist/v0.1.0/`.
**Try it.** In tetera2, `cargo xtask pin core 0.1.0` fetches it and checks its checksums.

## Milestone 2: a mesh on screen

<a id="c2-1"></a>
### C2.1: The content store

**Goal.** Bulk data lives under immutable handles, and only the sessions that may read it get it.
**Depends on** C1.4, [P2.6](tetera2-protocol.md#p2-6) · **Estimate** 1,300 · **ADRs** 0002

**Scope**
- `tetera2-content`: blobs named by BLAKE3 (protocol's `Handle`), in memory and on disk under a data root.
- `GET /data/{hash}`, cached as immutable.
- Every fetch checked against the documents the session may read: a hash isn't a permission.

**Try it.** A test route puts a blob; `curl` gets it by its hash, and another session's token is refused.
**Tests.** A blob survives a restart; a wrong hash is refused; the read check, broken on purpose once.
**Review** starts at the read check.

<a id="c2-2"></a>
### C2.2: The document

**Goal.** A document of entities, changed only by one writer, read as immutable snapshots.
**Depends on** C2.1 · **Estimate** 1,500 · **ADRs** 0001, 0002

**Scope**
- `tetera2-document`: entities, each with an id, a kind, a transform in f64, a material and handles to its data.
- A snapshot per version, shared by the readers. Each entity in an `Arc`, copied on write, so a transaction copies only what it changes. Not imbl, which is MPL-2.0.
- One writer task, which applies transactions in order and is the only code that makes a version.

**Try it.** A test program applies a hundred transactions from several tasks and prints the versions and the entities.
**Tests.** Versions only go up; a reader's snapshot never changes under it; property tests of transactions.
**Review** starts at the writer and the snapshot type.

<a id="c2-3"></a>
### C2.3: Commands as actions

**Goal.** Clients change the document through teta-wot actions that are applied once and say which version they made.
**Depends on** C2.2 · **Estimate** 1,200 · **ADRs** 0002, decisions 2 and 6

**Scope**
- The `document` Thing: one action per command, its input a JSON Schema in the Thing Description.
- An idempotency key on each command, kept for a bounded window, and the version it was based on.
- The acknowledgement carries the version the command made.
- A bounded queue, which refuses with `busy` past it.

**Try it.** `curl` a command twice with one key: one change, the same acknowledgement both times.
**Tests.** Idempotency; `busy` under a flood; the acknowledgement's version matches the snapshot's.
**Review** starts at the action's handler and the queue.

<a id="c2-4"></a>
### C2.4: The journal and replay

**Goal.** Every command is on disk before it's acknowledged, and replaying the journal rebuilds the document.
**Depends on** C2.3 · **Estimate** 1,000 · **ADRs** 0002

**Scope**
- An append-only journal: each command, with its id, session and base version, as JSON lines.
- Replay at start-up.

**Try it.** Apply commands, kill the server, start it: the same version and entities.
**Tests.** ADR-0002's replay test: the rebuilt document's hashes are the original's; a torn last line is reported, not replayed.
**Review** starts at the write-before-acknowledge order.

<a id="c2-5"></a>
### C2.5: The subscription

**Goal.** Clients follow the document or the scene as it changes, and resume where they left off.
**Depends on** C2.4 · **Estimate** 1,500 · **ADRs** 0002, decision 4

**Scope**
- A WebSocket route of the core's own: `subscribe {topic, since, protocol}`, the topic `doc` or `scene`.
- The changes after `since` when they're still retained; otherwise a snapshot, as a content handle, then the changes.
- Each client's buffer bounded at 1,000 changes or 8 MB, then "resync".

**Try it.** `websocat` subscribes, a command is applied, the change arrives; reconnect with `since`, and only the later changes come.
**Tests.** Resuming within the window and beyond it; the overflowing client sent "resync" while the others aren't touched; killed sockets resumed.
**Review** starts at the per-client buffer.

<a id="c2-6"></a>
### C2.6: The data WebSocket

**Goal.** Chunks travel on a connection of their own, by priority, and can be cancelled.
**Depends on** C2.5 · **Estimate** 1,000 · **ADRs** 0002, decisions 1 and 5

**Scope**
- protocol's request, cancellation and response frames, over one WebSocket a client.
- A queue a connection, highest priority first; a cancelled request never sent.
- Its own tasks, apart from the control plane's.

**Try it.** A small client in `examples/` asks for ten blobs at mixed priorities and cancels two.
**Tests.** Order by priority; cancellation; a 200 MB transfer doesn't delay a command (a first look at ADR-0002's test).
**Review** starts at the queue.

<a id="c2-7"></a>
### C2.7: Uploads and the first jobs

**Goal.** A client can put a file into the core, and long work answers at once with a handle.
**Depends on** C2.6 · **Estimate** 900 · **ADRs** 0002, rule 2

**Scope**
- An upload route that creates a blob and nothing else.
- The `jobs` Thing: a handle at once, reliable start and finish, as changes. Priorities, progress and cancellation come in C4.1.

**Try it.** Upload a file with `curl`: its handle comes back, and the document hasn't changed.
**Tests.** An upload never changes the document; a job's finish is never missed by a subscriber.
**Review** starts at the upload route.

<a id="c2-8"></a>
### C2.8: Importing meshes

**Goal.** `import` turns an uploaded PLY, STL or OBJ into a mesh entity whose chunks the renderer can fetch.
**Depends on** C2.7 · **Estimate** 1,500 · **ADRs** 0002

**Scope**
- `tetera2-io`: the three formats.
- Meshes split into clusters and compressed with protocol's mesh chunks.
- The `import` command, run as a job, committing the entity when it's done.

**Try it.** Upload a PLY, then `import` it: the scene subscription shows the entity, and its chunks are fetchable.
**Tests.** Each format's fixtures; a broken file fails the job with a reason and changes nothing.
**Review** starts at the commit of the imported entity.

<a id="c2-9"></a>
### C2.9: Release 0.2.0

**Depends on** C2.8 · **Estimate** 100
**Scope.** `api_version` 0.2.0, the CHANGELOG, the tag with the owner's word, the release.

## Milestones 3 to 8

Written out in full when the milestone before them ends.

| Phase | Title | Depends on | Estimate |
|---|---|---|---|
| C3.1 | Measurements in f64 with units: distance, angle, area, volume, with parry3d-f64 | C2.9, P3.2 | 1,200 |
| C3.2 | Transforms committed, and undo and redo per session | C3.1 | 1,400 |
| C3.3 | Stale commands refused, with what changed | C3.2 | 700 |
| C3.4 | Release 0.3.0 | C3.3 | 100 |
| C4.1 | Jobs: priorities, coalesced progress, cancellation, rayon apart from the control plane | C3.4 | 1,300 |
| C4.2 | Datasets by generation, open and closed | C4.1, P4.6 | 1,200 |
| C4.3 | Volumes from OME-Zarr | C4.2 | 1,500 |
| C4.4 | Volumes from OME-TIFF, into multiscale chunks | C4.3 | 1,000 |
| C4.5 | Point clouds from E57, LAS and LAZ, into an octree | C4.2 | 1,800 |
| C4.6 | Image pyramids | C4.2 | 900 |
| C4.7 | Garbage collection, with what undo needs kept | C4.6 | 900 |
| C4.8 | Telemetry at each client's rate; metrics per plane; one id from command to chunk | C4.7, U11 | 1,100 |
| C4.9 | ADR-0002's load tests: a slow client, bulk against control | C4.8 | 900 |
| C4.10 | Release 0.4.0 | C4.9 | 100 |
| C5.1 | The graph engine: operations, typed ports, parameters by JSON Schema, every problem reported | C4.10 | 1,800 |
| C5.2 | Incremental recomputation, cached by hash; replay again | C5.1 | 1,400 |
| C5.3 | Operations: filter and segment | C5.2 | 1,300 |
| C5.4 | Operations: isosurface (fast-surface-nets) and measure | C5.3 | 1,200 |
| C5.5 | Stable references to parts of an entity | C5.4 | 1,200 |
| C5.6 | Release 0.5.0 | C5.5 | 100 |
| C6.1 | The devices as clients | C5.6, U15, D6.5 | 1,100 |
| C6.2 | Frames from the devices: shared memory on one machine, binary WebSocket across | C6.1, P6.4 | 1,400 |
| C6.3 | Live streams to clients, paced by acknowledgement, with settings counters | C6.2 | 1,200 |
| C6.4 | Recordings beside their source, and the controller lock | C6.3 | 1,200 |
| C6.5 | Release 0.6.0 | C6.4 | 100 |
| C7.1 | Extensions: the manifest, the registry, operations as graph nodes | C6.5, X7.7 | 1,200 |
| C7.2 | WASM components under wasmtime. **Decision first:** wasmtime's licence | C7.1 | 1,500 |
| C7.3 | Python worker extensions, over a pipe and shared memory | C7.1 | 1,400 |
| C7.4 | C ABI extensions, in a host process of their own | C7.1 | 1,500 |
| C7.5 | Release 0.7.0 | C7.2, C7.3, C7.4 | 100 |
| C8.1 | TLS and sessions for a core on the network | C7.5 | 900 |
| C8.2 | Authorisation: viewing and controlling | C8.1 | 1,000 |
| C8.3 | ADR-0002's tests against a remote core with several clients | C8.2 | 800 |
| C8.4 | Release 0.8.0 | C8.3 | 100 |

## Open

- **Where the core runs data-heavy GPU compute,** CUDA through cudarc, and when the renderer's native escape hatch is needed (ADR-0001, decision 3).
- **The token file's permissions:** the inherited ones also let administrators read it. An explicit security descriptor would need unsafe code, or a crate that wraps it.
- **The journal's format:** JSON lines to begin with; a binary one if it's too slow.
- **A shared xtask:** each repository adapts tetera2's. A crate of their own, if keeping five copies alike proves costly.
