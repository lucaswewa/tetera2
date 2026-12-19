# teta-wot: what tetera2 needs from it

- Status: Draft
- Date: 2026-12-18

teta-wot is the framework every tetera2 server is built on: the core and the device servers. It exists, at v0.2.0, and already has most of what tetera2 needs:

- Things as Rust structs, their Thing Descriptions and the OpenAPI document;
- serving on any listener, so a server can pick its own port;
- bearer credentials, an `Authenticator` and an `Authorizer`, and WebSockets that authenticate with their first message;
- an application's own axum routes, merged in front of the Things', for the core's subscription and data WebSockets;
- binary WebSocket streams, each client getting its own, the newest message replacing one not yet taken;
- an optional global lock, for the controller lock;
- TLS with HTTP/2.

What tetera2 needs and teta-wot doesn't have yet, by the milestone that first needs it. Each lands in teta-wot first, released as a tag, and the core then moves to that tag (a change across repositories lands bottom-up). The core can bridge any of them with code of its own until then.

| Need | Milestone | Today |
|---|---|---|
| **CORS for chosen origins only.** The core allows `http://tauri.localhost` and its own origin, nothing else | 1 | Every origin is mirrored, with credentials |
| **Refusing an unexpected `Host` header** on a server bound to loopback, against DNS rebinding | 1 | No check |
| **Each client's rate for observed properties,** so telemetry is coalesced to what the client asked for (ADR-0002, decision 5) | 4 | The latest value, at the rate it changes |
| **A Rust client for remote Things,** from their Thing Descriptions, for the core to use the device servers | 6 | An in-process client, for tests |
| **Streams paced by acknowledgement:** at most two frames unacknowledged, as Tetera's ADR-0019 has it | 6 | The newest message replaces the one not yet taken, with no acknowledgement. Could stay in the core instead |

## Open

- **teta-wot's CI and releases run on GitHub,** in `ci.yml` and `release.yml`, on Windows and Ubuntu. Moving them to the owner's machine, as tetera2's are, is the owner's decision.
