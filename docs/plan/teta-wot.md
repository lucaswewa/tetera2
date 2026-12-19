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

What tetera2 needs and teta-wot doesn't have yet are phases of teta-wot's own. They continue its numbering from U06, with the branch `u/uNN-short-name` and the pull request's title `UNN: <title>` on `lucaswewa/teta-wot`, as OScope's were. Each lands in teta-wot first and is released as a tag. The core then moves to that tag. [How phases work](README.md#how-phases-work) holds for them too, with teta-wot's own CHANGELOG and guide.

## Milestone 1

<a id="u07"></a>
### U07: CORS for chosen origins

**Goal.** A server allows the origins it names, and no others.
**Depends on** nothing · **Estimate** 500

**Scope.** An allow-list of origins in `HttpOptions`, for responses and preflights. Without one, every origin is mirrored with credentials, as today, so existing servers don't change.
**Try it.** The `custom-routes` example with an allow-list: a preflight from another origin gets no CORS headers.
**Tests.** Allowed, refused, and the default unchanged.
**Review** starts at the preflight's answer.

<a id="u08"></a>
### U08: Refusing unexpected `Host` headers

**Goal.** A server on loopback can't be reached through a hostname a web page controls (DNS rebinding).
**Depends on** U07 · **Estimate** 400

**Scope.** An optional list of accepted `Host` values. A server bound to loopback can accept only `127.0.0.1:<port>` and `localhost:<port>`. Anything else is answered with `421`.
**Try it.** `curl -H "Host: evil.example"` against an example on loopback.
**Tests.** Accepted, refused, and the default unchanged.
**Review** starts at where the check sits among the layers.

<a id="u09"></a>
### U09: Release v0.3.0

**Depends on** U08 · **Estimate** 100
**Scope.** The CHANGELOG's 0.3.0, the tag with the owner's word, the release.

## Later milestones

Written out in full when the milestone before them ends.

| Phase | Title | Milestone | Today | Estimate |
|---|---|---|---|---|
| U10 | Each client's rate for observed properties, so telemetry is coalesced to what it asked for (ADR-0002, decision 5) | 4 | The latest value, at the rate it changes | 700 |
| U11 | Release v0.4.0 | 4 | | 100 |
| U12 | A Rust client for remote Things, from their Thing Descriptions: properties and actions | 6 | An in-process client, for tests | 1,300 |
| U13 | The client: observation and binary streams | 6 | | 1,000 |
| U14 | Streams paced by acknowledgement: at most two frames unacknowledged, as Tetera's ADR-0019 has it. It could stay in the core instead, as C6.3 decides | 6 | The newest message replaces the one not yet taken, with no acknowledgement | 900 |
| U15 | Release v0.5.0 | 6 | | 100 |

## Open

- **teta-wot's CI and releases run on GitHub,** in `ci.yml` and `release.yml`, on Windows and Ubuntu. Moving them to the owner's machine, as tetera2's are, is the owner's decision.
