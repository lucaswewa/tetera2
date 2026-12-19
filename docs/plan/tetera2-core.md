# tetera2-core: the plan

- Status: Draft
- Date: 2026-12-18

The headless core: the document, the journal, the graph engine, compute, jobs and storage, served by teta-wot. It publishes the server, `tetera2-server.exe`, with the control plane's contract, `openapi.json` and `thing-descriptions.json` ([ADR-0003](../adr/0003-repositories-pins-and-deliverables.md)). It depends on teta-wot, tetera2-protocol and tetera2-ext-sdk, each by git tag. [The plan](README.md) says what each milestone is for.

## The scaffold

- **A Rust workspace of layered crates.** Each depends only on those below it; the server is the only binary:

  | Crate | Holds | From |
  |---|---|---|
  | `tetera2-server` | the binary: the command line, `--managed`, `--web-root`, the routes of its own | milestone 1 |
  | `tetera2-things` | the teta-wot Things: `system`, `document`, `jobs`, later the devices' clients | milestone 1 |
  | `tetera2-graph` | the graph engine: operations, ports, parameters, recomputation | milestone 5 |
  | `tetera2-io` | the file formats, to and from the document | milestone 2 |
  | `tetera2-compute` | the algorithms, on rayon | milestone 3 |
  | `tetera2-document` | entities, snapshots, versions, transactions, the journal, sessions and undo | milestone 2 |
  | `tetera2-content` | the content store: BLAKE3 handles, memory and disk, references, garbage collection | milestone 2 |

- **The same rules as tetera2:** Rust 1.98.1 on MSVC, `unsafe_code = "forbid"`, the licence list, the two-week rule, LF, one branch and one pull request a change.
- **Local CI and releases** as tetera2's ([ADR-0006](../adr/0006-local-ci-and-releases.md)): `cargo xtask gate`, `ci` and `release`, its xtask adapted from tetera2's.
- **The release's assets,** as ADR-0003 names them: `tetera2-server-<version>-x86_64-pc-windows-msvc.zip`, `openapi.json`, `thing-descriptions.json`, `SHA256SUMS`. The server writes the two contracts itself, so they can't drift from it.

## Milestone 1: a core that starts (0.1.0)

- **`tetera2-server --managed`,** ADR-0004's contract:
  - it listens on `127.0.0.1:0`, through teta-wot's `serve_with_listener`;
  - it writes the ready line within 30 seconds: `{"ready": true, "version", "port", "pid", "token"}`;
  - the token is a fresh random secret in a file under `%LOCALAPPDATA%\tetera2\`, whose inherited permissions already limit it to the account. No unsafe code is needed to set them;
  - the token is required as a bearer token, through teta-wot's `Security`;
  - closing stdin stops it gracefully; exit code 75 asks for a restart.
- **`--web-root <folder>`** serves the browser build at `/`, for the server bundle.
- **CORS** allows only `http://tauri.localhost` and the server's own origin. teta-wot mirrors every origin today: a layer of the core's own until teta-wot has an allow-list ([teta-wot's plan](teta-wot.md)).
- **The `system` Thing,** with `api_version`, `0.1.0`: the API's version, which changes only when the API does.
- **The release v0.1.0,** made on the owner's machine.

**Done when:** tetera2 pins 0.1.0, and its end-to-end specs connect to it in both builds.

## Milestone 2: a mesh on screen (0.2.0)

- **The document:**
  - entities, each with an id, a kind, a transform in f64, a material and handles to its data;
  - a snapshot per version, an immutable value shared by the readers. Each entity is held in an `Arc` and copied on write, so a transaction copies only what it changes. imbl would share more, but it's MPL-2.0 (the plan's licences);
  - one writer: a task that applies transactions in order, and the only code that makes a version.
- **Commands are teta-wot actions** (ADR-0002, decision 6):
  - each carries an idempotency key, kept for a bounded window, and the version it was based on;
  - its acknowledgement carries the version it made;
  - the queue is bounded, and refuses with `busy` past it.
- **The journal:** every command, with its id, session and base version, appended to disk before it's acknowledged. Replaying it rebuilds the document.
- **The content store:**
  - blobs named by BLAKE3, kept in memory and on disk, served at `/data/{hash}` and over the data WebSocket;
  - an upload creates a blob and nothing else (ADR-0002, rule 2);
  - every fetch is checked against the documents the session may read: a hash isn't a permission.
- **Importing meshes:** PLY, STL and OBJ, split into clusters and compressed with meshopt, by a job.
- **Two routes of its own,** merged into teta-wot's router:
  - the subscription: `subscribe {topic, since}`, the changes after `since` or a snapshot then the changes; each client's buffer bounded at 1,000 changes or 8 MB, then "resync";
  - the data WebSocket: requests with ids and priorities, and cancellation.
- **Tests:** replay rebuilds the same hashes; acknowledgements always name the version their change carries; a client resumes from `since`; an overflowing client is sent "resync".

## Milestone 3: CAD-style interaction (0.3.0)

- **Measurements** as commands, in f64 with units: distance, angle, area, volume, with parry3d-f64.
- **Transforms,** committed as commands from the renderer's previews.
- **Undo and redo per session:** a session undoes only its own commands, while nothing later depends on them, and says why when it can't.
- **Stale commands:** a command based on an old version is refused if it touches an entity changed since, with what changed.

## Milestone 4: big data, streamed (0.4.0)

- **Datasets by generation,** `/datasets/{id}@{gen}/{level}/{chunk}`. An open generation isn't cached, and its new chunks are announced in changes.
- **Formats:**
  - volumes from OME-Zarr (zarrs) and OME-TIFF, into multiscale chunks;
  - point clouds from E57, LAS and LAZ, into an octree with quantised positions;
  - images into tiled pyramids.
- **Jobs:** a handle at once, start and finish reliable, progress coalesced, cancellation, a priority queue. CPU-heavy work on rayon, never on the tasks that serve the control plane.
- **Garbage collection:** content no retained version refers to goes, undo history included.
- **Telemetry,** coalesced per key to each client's rate.
- **Metrics per plane,** with tracing, and one id from the command to its chunks.
- **ADR-0002's tests:** a client throttled to 1 Mbit/s changes nothing for the others; 2 GB downloaded while commands are sent keeps their 99th percentile in budget; garbage collection keeps what undo needs.

## Milestone 5: the operation history (0.5.0)

- **The graph engine:** operations with typed ports and parameters described by JSON Schemas, as Tetera's recipes are; validation that reports every problem, not the first.
- **Incremental:** a change recomputes only what is downstream, and results are cached by the hashes of their parameters and inputs.
- **The first operations:** filter, segment, isosurface (fast-surface-nets) and measure.
- **Stable references** to parts of an entity, such as a face or a region, kept in the core's own layer as the graph recomputes.
- **Replay** again: a document rebuilt from its journal recomputes to the same hashes.

## Milestone 6: live devices (0.6.0)

- **The core is a client of the devices' Things.** It needs a Rust client for remote Things, which teta-wot doesn't have yet ([teta-wot's plan](teta-wot.md)).
- **Frames from a device on the same machine** come through shared memory, from tetera2-protocol's crate for it, and from a remote one over a binary WebSocket.
- **Live streams to clients,** paced by their acknowledgements: at most two frames unacknowledged, the newest wins, and each frame carries its settings counter.
- **Recordings** are written by the core beside their source, never rebuilt from what a client received.
- **The controller lock:** device actions need it, viewing doesn't.

## Milestone 7: extensions (0.7.0)

- **WASM components** run in the core's process, under wasmtime, with limits on memory and time. wasmtime's licence needs the owner's decision first.
- **C ABI extensions run in a host process of their own,** built from tetera2-ext-sdk, which may use unsafe code. The core keeps `unsafe_code = "forbid"`, and a crash in an extension leaves the core up.
- **Python extensions** run in worker processes, with control over a pipe and data in shared memory.
- **Each extension's operations** become nodes of the graph, and its panels and commands reach the UI from its manifest.

## Milestone 8: several clients, remote (0.8.0)

- **TLS,** through teta-wot's `tls` feature, for a core on the network.
- **Authentication and authorisation:** an `Authenticator` for the sessions, an `Authorizer` that tells viewing from controlling.
- **ADR-0002's tests** all pass against a remote core with several clients.

## Open

- **Where the core runs data-heavy GPU compute,** CUDA through cudarc, and when the renderer's native escape hatch is needed (ADR-0001, decision 3).
- **The token file's permissions:** the inherited ones also let administrators read it; an explicit security descriptor would need unsafe code or a crate that wraps it.
- **The journal's format:** JSON lines to begin with; a binary one if it's too slow.
