# tetera2-protocol: the plan

- Status: Draft
- Date: 2026-12-18

The data plane's contract: handles, chunk and stream headers, scene changes, the subscription's messages, the devices' capability schemas. Each comes with binary fixtures that the Rust crate and the TypeScript package are both tested against ([ADR-0002](../adr/0002-the-control-and-data-planes.md), decision 9). It depends on nothing. The core, the renderer and the devices depend on it, so a change to it lands first. [The plan](README.md) says what each milestone is for.

## The scaffold

- **The Rust crate, `tetera2-protocol`:** the types, their encoding and decoding. No I/O, so the renderer can use it in wasm.
- **The TypeScript package, `@tetera2/protocol`,** in `ts/`: the decoders TypeScript still needs, such as stream headers for 2D previews and plots. The renderer does the rest in Rust.
- **`fixtures/`:** each a binary file and a JSON file describing what it decodes to. Both sides' tests decode every fixture, and encode the description back to the same bytes.
- **Releases:**
  - the crate by tag, `v<version>`;
  - the npm tarball, `tetera2-protocol-<version>.tgz`, and `SHA256SUMS`, as release assets;
  - built and checked on the owner's machine, as tetera2's are ([ADR-0006](../adr/0006-local-ci-and-releases.md)).
- **The same rules as tetera2,** with Node 24 for the TypeScript package.

## The rules of the contract

- **Every binary message is self-describing:** a magic number, a format version, a kind and its lengths, so a reader refuses what it doesn't know instead of misreading it.
- **The subscription negotiates the protocol's version,** so a client and a core of different releases find out at once.
- **A released fixture never changes.** A new encoding gets a new version and new fixtures; readers keep decoding the old ones for as long as they're supported.
- **Additions within a minor version, breaks in a new one,** while it's 0.x.

## Milestone 2: a mesh on screen (0.1.0)

- **Handles:** a content hash, BLAKE3's 32 bytes, written as 64 hex digits; entity ids; document versions, a `u64` that only goes up.
- **Scene changes:** entity added, removed, transform changed, material changed, data changed. Each carries its version, the session and command that made it, and handles to its data.
- **The subscription's messages:** `subscribe {topic, since, protocol}`, a batch of changes, a snapshot as a handle, `resync`, and errors.
- **The data WebSocket's frames:** a request with an id, a handle and a priority; a cancellation; a response with its id, a header and the bytes.
- **Mesh chunks:** a cluster's vertices and indices, compressed with meshopt's codecs, with its bounds and its level of detail.
  - **A risk:** meshopt's decoder is C++. It must build for `wasm32-unknown-unknown`, or the renderer needs a decoder in Rust. Checked first, before the format is fixed.

## Milestone 3: CAD-style interaction (0.2.0)

- **Mesh chunks gain edges,** for snapping and wide lines, and the ids of their parts, for picking.

## Milestone 4: big data, streamed (0.3.0)

- **Dataset addresses by generation:** `{id}@{gen}/{level}/{chunk}`, open and closed generations.
- **Volume chunks:** Zarr chunks as they are stored, with their codec named in the header, and the multiscale metadata.
- **Point cloud octree nodes:** quantised positions and their attributes.
- **Image tiles,** with their pyramid's metadata.
- **Stream frames:** a sequence number, a settings counter, a timestamp, a kind; and the client's acknowledgement.

## Milestone 6: live devices (0.4.0)

- **The devices' capability schemas,** as JSON Schemas: a camera, a stage. Each device's Thing Description refers to them.
- **Camera frames:** their pixel formats and headers.
- **Shared memory on Windows,** for frames between processes on one machine. A crate of its own here, `tetera2-shm`, since the core, the devices and the extensions all depend on this repository already:
  - named file mappings, with `SEC_COMMIT` so a mapping fails early when memory is short;
  - a ring of frames, its layout described as the other formats are, with fixtures;
  - **mapping memory needs unsafe code.** This crate would be the one place that has it, the owner's decision.

## Open

- **Scene changes as JSON or binary.** They're small, so JSON to begin with, with a binary form only if profiling asks for one.
- **Where `tetera2-shm` lives,** here or in a repository of its own.
