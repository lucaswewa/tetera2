# ADR-0002: The control and data planes

- Status: Proposed
- Date: 2026-12-18

## Context

- **Three tiers talk** (ADR-0001): the UI and the viewport in the page, the core behind HTTP and WebSocket, and the devices and extensions behind the core.
- **Tetera split control from media** (its ADR-0017), and its preview protocol (its ADR-0019) is a live stream: a self-describing header, at most two frames in flight, the newest frame wins.
- **tetera2 adds what Tetera didn't have:** a shared document that several clients edit, a renderer in the page that copies the scene, and remote clients. That is where a control and data split usually breaks.
- **WoT events can't resume:** a client that wasn't subscribed misses an event.

## Decision

1. **Three rules:**
   - control messages carry handles, never bulk bytes, and no base64 in JSON; a payload under 16 KB may be inlined to save a round trip;
   - the data plane never changes state: an upload only creates a blob, and a command then commits it, so the journal stays complete;
   - bulk data never delays a control message: separate connections, server queues and tasks, so a 200 MB chunk never sits in front of "stop stage". An emergency stop doesn't depend on software at all.
2. **Seven classes of traffic,** each with its own guarantees:

   | Class | Plane | Delivery and order | Under pressure | Kept |
   |---|---|---|---|---|
   | Command | control | applied once, even if retried (an idempotency key); the acknowledgement carries the version it made | a bounded queue, then `busy` | journaled |
   | Query | control | from any snapshot; the result names its version | | |
   | Job | control | a handle at once; start and finish reliable, progress coalesced | a priority queue | the job's record |
   | Change | control | reliable, no gaps, in version order | never dropped: a client too far behind is cut off and resyncs | the last N, to resume |
   | Telemetry | control | the latest value per key | coalesced to the client's rate | not kept |
   | Content | data | reliable; immutable, so in any order | pulled, with priorities and cancellation | while a retained version refers to it |
   | Stream | data | numbered; the newest wins while viewing | paced by acknowledgement | a ring buffer |

   The lossy classes are only for looking at. What is kept, such as recordings, is written by the core beside its source, never rebuilt from what a client received.
3. **Consistency between the planes:**
   - **the document has a version that only goes up,** carried by every change, query result and acknowledgement;
   - **a client fences on its own writes:** an acknowledgement saying `version: 42` counts as done only once the client has applied change 42, so the UI never snaps back;
   - **data is addressed immutably:** derived data by content hash (BLAKE3), `/data/{hash}`; datasets by generation, `/datasets/{id}@{gen}/{level}/{chunk}`. A dataset still being acquired has an open generation, not cached, whose new chunks are announced. A change only points at immutable data;
   - **the renderer swaps whole entities, never single chunks:** it draws A until B's coarsest level has arrived, then swaps and refines;
   - **every stream frame carries a settings counter,** so a client can tell frames made before a change from frames made after it.
4. **Subscribing to the document or the scene,** a route of its own: `subscribe {topic, since: v}`, the topic `doc` for the UI's stores or `scene` for the renderer.
   - Within the retained window, the server sends the changes after `v`; otherwise a snapshot, itself a content handle, then the changes.
   - A change carries its version, the session and command that made it, the entity operations, and handles to its data.
   - A client reconnects by subscribing again, `since` the last version it applied.
   - Each client's buffer is bounded (say 1,000 changes or 8 MB); past it the server closes with "resync".
5. **Flow control:**
   - content is pulled: visible coarse levels first, then visible fine levels, then prefetch, cancelling what left the view. Loopback has no TLS, so no HTTP/2, and browsers open about six HTTP/1.1 connections a host: chunks go over one data WebSocket with request ids, priorities and cancellation;
   - streams follow ADR-0019's rule: at most two frames unacknowledged, the newest wins, the quality steps down on a slow link;
   - telemetry is coalesced per key, at most at the rate the client asked for.
6. **Commands are teta-wot HTTP actions,** with the version fence, rather than messages on the control WebSocket: they stay in the Thing Descriptions and the OpenAPI document, and LabThings' Python client keeps working.
7. **Handles say nothing about where data is;** resolving one picks the transport:

   | | Same process | Same machine | Network |
   |---|---|---|---|
   | Control | typed calls, channels | named pipe or loopback WebSocket | HTTP + WebSocket |
   | Content | `Arc<[u8]>`, GPU buffers | shared memory (named file mappings) | data WebSocket or HTTP |
   | Stream | a ring of `Arc` frames | a shared-memory ring | binary WebSocket |

8. **Security and tracing span both planes:**
   - one session identity for both. Browsers can't set a WebSocket's headers, so a socket authenticates with a cookie or a token in its first message;
   - a content hash isn't a permission: every fetch is checked against the documents the session may read;
   - controlling an instrument needs the controller lock; viewing needs only read rights;
   - one id from click to chunk: a command's id flows into its jobs, changes, tracing spans and data;
   - metrics per plane: command latency, queue depth and each client's lag; bytes per second, fetch latency by priority, cancellations and cache hits; stream drops, frames in flight and paint latency.
9. **Who owns which contract:** the control plane's is the core's OpenAPI document and Thing Descriptions (`contracts/core/`); the data plane's is tetera2-protocol, with binary fixtures that both Rust and TypeScript are tested against. The data plane's client lives in tetera2-render, so TypeScript handles the control plane only.

## Consequences

- **The tests that prove the split holds:**
  - replay a document from its journal and the content store, and compare hashes;
  - throttle one client to 1 Mbit/s: the other clients and the command latency don't change;
  - download 2 GB while sending commands: the 99th percentile of command latency stays in budget;
  - kill the sockets mid-stream: the client resumes from its version without a reload;
  - deliver acknowledgements before their changes: the UI never shows the old state;
  - collect garbage: chunks the undo history refers to survive, the rest go.
- **Shared memory on Windows** needs named file mappings: Tetera's `tetera-shm` is built on `/dev/shm`. `CreateFileMapping` with `SEC_COMMIT` fails early when memory is short, and a security descriptor stands in for mode 0600.
- **Several clients at once:** a command carries the version it was based on, and the core refuses a stale one that touches entities changed since. Each session undoes only its own commands, while nothing later depends on them.

## Alternatives considered

- **Commands over the control WebSocket.** They would leave the Thing Descriptions and the OpenAPI document, and every WoT client with them.
- **WoT events for changes.** No resume: a client that reconnects would need a full reload.
- **One connection for everything.** A bulk chunk would sit in front of a command.
- **Mutable data addresses** (by id, level and coordinates, as Tetera's media routes). Not cacheable for ever, and a late fetch can get data the change didn't mean.
