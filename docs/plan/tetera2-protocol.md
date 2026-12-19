# tetera2-protocol: the plan

- Status: Draft
- Date: 2026-12-18

The data plane's contract: handles, chunk and stream headers, scene changes, the subscription's messages, the devices' capability schemas. Each comes with binary fixtures that the Rust crate and the TypeScript package are both tested against ([ADR-0002](../adr/0002-the-control-and-data-planes.md), decision 9). It depends on nothing. The core, the renderer and the devices depend on it, so a change to it lands first.

[The plan](README.md) says what each milestone is for, and [how phases work](README.md#how-phases-work). The ADRs named here are tetera2's, in [`docs/adr/`](../adr/README.md).

## The rules of the contract

- **Every binary message is self-describing:** a magic number, a format version, a kind and its lengths, so a reader refuses what it doesn't know instead of misreading it.
- **The subscription negotiates the protocol's version,** so a client and a core of different releases find out at once.
- **A released fixture never changes.** A new encoding gets a new version and new fixtures; readers keep decoding the old ones for as long as they're supported.
- **Additions within a minor version, breaks in a new one,** while it's 0.x.
- **No I/O in the Rust crate,** so the renderer can use it in wasm.

## Milestone 0: the scaffold

<a id="p0-1"></a>
### P0.1: The workspace, the package and the fixtures

**Goal.** A Rust crate and a TypeScript package that decode the same fixtures, under tetera2's rules.
**Depends on** nothing · **Estimate** 700 · **ADRs** 0002, 0003

**Scope**
- The crate, `tetera2-protocol`, with tetera2's toolchain, formatting, lints, licence list and `CLAUDE.md`.
- The package, `@tetera2/protocol`, in `ts/`: TypeScript 6, Vitest, ESLint, on Node 24, installed with `npm ci`.
- `fixtures/`: each fixture a binary file and a JSON file describing what it decodes to. Both sides' test harnesses read every fixture, starting with one trivial one.

**Try it.** `cargo test` and `npm --prefix ts test` both decode `fixtures/hello`.
**Tests.** The harnesses, each broken on purpose once by changing a byte.
**Review** starts at the fixture format: it's the contract's backbone.

<a id="p0-2"></a>
### P0.2: Local CI and releases

**Goal.** `cargo xtask gate`, `ci` and `release` run here as in tetera2 ([ADR-0006](../adr/0006-local-ci-and-releases.md)).
**Depends on** P0.1 · **Estimate** 1,700, most of it adapted from tetera2's xtask · **ADRs** 0006

**Scope**
- The gate: the Rust checks, then the package's lint, typecheck and tests.
- `release <tag>`: the crate is released by its tag; the package by `npm pack`, as `tetera2-protocol-<version>.tgz`, with `SHA256SUMS`.

**Try it.** `cargo xtask ci`; `cargo xtask release v0.0.0` in a scratch clone.
**Tests.** xtask's own, as tetera2's.
**Review** as a diff against tetera2's `xtask/` at the commit the pull request names.

## Milestone 2: a mesh on screen

<a id="p2-1"></a>
### P2.1: Handles, ids, versions and framing

**Goal.** The names every other message uses, and the rule every binary message follows.
**Depends on** P0.2 · **Estimate** 1,100 · **ADRs** 0002, decision 3

**Scope**
- `Handle`: BLAKE3's 32 bytes, written as 64 lowercase hex digits; `EntityId`; `Version`, a `u64` that only goes up.
- The frame header: magic, format version, kind, lengths; and the errors for each way a header can be wrong.

**Try it.** Each side decodes the fixtures, and refuses the broken ones with the same error.
**Tests.** Fixtures for every kind of error; round trips; property tests on the Rust side.
**Review** starts at the header's layout.

<a id="p2-2"></a>
### P2.2: Scene changes and the subscription's messages

**Goal.** What a change says, and how a client subscribes, resumes and resyncs.
**Depends on** P2.1 · **Estimate** 1,200 · **ADRs** 0002, decision 4

**Scope**
- Scene changes, as JSON: entity added, removed, transform changed, material changed, data changed. Each with its version, the session and command that made it, and handles to its data.
- `subscribe {topic, since, protocol}`, a batch of changes, a snapshot as a handle, `resync`, errors.
- Serde types in Rust; TypeScript types and a decoder that validates.

**Try it.** The fixtures of a short session: subscribe, three changes, a resync.
**Tests.** Each message's fixture on both sides; an unknown field kept, an unknown kind refused.
**Review** starts at the change type.

<a id="p2-3"></a>
### P2.3: The data WebSocket's frames

**Goal.** How a client asks for chunks, cancels them, and gets them back.
**Depends on** P2.2 · **Estimate** 800 · **ADRs** 0002, decision 5

**Scope.** A request with an id, a handle and a priority; a cancellation; a response with its id, a header and the bytes.
**Try it.** The fixtures of an exchange with a cancellation in it.
**Tests.** Both sides; a response for an unknown id refused.
**Review** starts at the response's header.

<a id="p2-4"></a>
### P2.4: The mesh codec

**Goal.** Know before the format is fixed whether meshopt's decoder runs in the renderer's wasm. **Spec-first:** an ADR of this repository, then the code.
**Depends on** P2.3 · **Estimate** 300, and the ADR · **ADRs** a new one here

**Scope**
- meshopt's decoder, which is C++, built for `wasm32-unknown-unknown`, decoding a fixture.
- If it can't be, a decoder in Rust for the same codec, or another codec; the ADR says which and why.

**Try it.** A fixture compressed natively and decoded in wasm, under Node.
**Tests.** The round trip, native and wasm.
**Review** starts at the ADR.

<a id="p2-5"></a>
### P2.5: Mesh chunks

**Goal.** A cluster of a mesh as the core writes it and the renderer reads it.
**Depends on** P2.4 · **Estimate** 1,300 · **ADRs** 0002, the one P2.4 wrote

**Scope.** A cluster's vertices and indices, compressed with the codec P2.4 chose, with its bounds and its level of detail.
**Try it.** The fixture of a small mesh in three clusters.
**Tests.** Round trips; a cluster whose indices point past its vertices refused.
**Review** starts at the chunk's header.

<a id="p2-6"></a>
### P2.6: Release 0.1.0

**Depends on** P2.5 · **Estimate** 100
**Scope.** The version, a CHANGELOG, the tag with the owner's word, and the release with the package's tarball.

## Milestones 3 to 6

Written out in full when the milestone before them ends.

| Phase | Title | Depends on | Estimate |
|---|---|---|---|
| P3.1 | Mesh chunks gain edges, for snapping and wide lines, and the ids of their parts, for picking | P2.6 | 700 |
| P3.2 | Release 0.2.0 | P3.1 | 100 |
| P4.1 | Dataset addresses by generation: `{id}@{gen}/{level}/{chunk}`, open and closed | P3.2 | 600 |
| P4.2 | Volume chunks: Zarr chunks as stored, their codec named, and the multiscale metadata | P4.1 | 900 |
| P4.3 | Point cloud octree nodes: quantised positions and their attributes | P4.1 | 900 |
| P4.4 | Image tiles, with their pyramid's metadata | P4.1 | 500 |
| P4.5 | Stream frames: sequence, settings counter, timestamp, kind; and the acknowledgement | P4.1 | 700 |
| P4.6 | Release 0.3.0 | P4.2 to P4.5 | 100 |
| P6.1 | The devices' capability schemas, a camera and a stage, and camera frames' pixel formats | P4.6 | 1,000 |
| P6.2 | `tetera2-shm`: named file mappings, with `SEC_COMMIT`. **Decision first:** unsafe code in this crate only | P6.1 | 1,200 |
| P6.3 | `tetera2-shm`: a ring of frames, its layout described as the other formats, with fixtures | P6.2 | 1,200 |
| P6.4 | Release 0.4.0 | P6.3 | 100 |

## Open

- **Scene changes as JSON or binary.** They're small, so JSON to begin with, with a binary form only if profiling asks for one.
- **Where `tetera2-shm` lives,** here or in a repository of its own.
