# tetera2-devices: the plan

- Status: Draft
- Date: 2026-12-18

The device servers, each a teta-wot server of Things in a process of its own, so a vendor SDK that crashes doesn't take the core down. It publishes each server's binary ([ADR-0003](../adr/0003-repositories-pins-and-deliverables.md)). It depends on teta-wot and tetera2-protocol.

[The plan](README.md) says what each milestone is for, and [how phases work](README.md#how-phases-work). The ADRs named here are tetera2's, in [`docs/adr/`](../adr/README.md).

## The crates

- **One binary for each server:**
  - `tetera2-simulator`: a simulated camera and stage, for development and the end-to-end tests;
  - later, `tetera2-camera-<vendor>` and `tetera2-stage-<vendor>`, each with its SDK behind a feature of its own.
- **`tetera2-device`,** shared by the servers: the ready line, the command line, the Things' common properties.
- **A vendor SDK's licence** is the owner's decision, one SDK at a time, and none is in the default build.

## Milestone 0: the scaffold

<a id="d0-1"></a>
### D0.1: The workspace and its rules

**Goal.** An empty workspace that builds, under tetera2's rules.
**Depends on** nothing · **Estimate** 500 · **ADRs** 0003

**Scope.** The workspace with tetera2's toolchain, formatting, lints, licence list and `CLAUDE.md`; `tetera2-simulator`, a binary that prints its version; a README.
**Try it.** `cargo run -p tetera2-simulator -- --version`.
**Review** starts at `CLAUDE.md` and `deny.toml`, against tetera2's.

<a id="d0-2"></a>
### D0.2: Local CI and releases

**Goal.** `cargo xtask gate`, `ci` and `release` run here as in tetera2 ([ADR-0006](../adr/0006-local-ci-and-releases.md)).
**Depends on** D0.1 · **Estimate** 1,700, most of it adapted from tetera2's xtask · **ADRs** 0006

**Scope.** xtask's `steps`, `gate`, `ci` and `release`, from tetera2's, without the web app's steps. `release <tag>` writes `tetera2-simulator-<version>-x86_64-pc-windows-msvc.zip` and `SHA256SUMS`, as ADR-0003 names them.
**Try it.** `cargo xtask ci`; `cargo xtask release v0.0.0` in a scratch clone.
**Review** as a diff against tetera2's `xtask/` at the commit the pull request names.

## Milestone 1: a core that starts

<a id="d1-1"></a>
### D1.1: Started like the core

**Goal.** Every device server starts the way the core does, so tetera2's xtask starts them all alike.
**Depends on** D0.2 · **Estimate** 700 · **ADRs** 0004

**Scope.** `tetera2-device`: `--managed` with ADR-0004's ready line on `127.0.0.1:0`, a token file, stopping when stdin closes; `--listen` otherwise. The simulator uses it, with no Things yet.
**Try it.** `cargo run -p tetera2-simulator -- --managed` prints its ready line.
**Tests.** As the core's C1.1: the binary started by the test, its ready line, stopped by closing stdin.
**Review** starts at what it shares with the core's managed mode, which is the same contract written twice.

<a id="d1-2"></a>
### D1.2: The simulated camera and stage

**Goal.** Two Things that behave like a camera and a stage, the same way on every run.
**Depends on** D1.1 · **Estimate** 1,400 · **ADRs** 0002

**Scope**
- `camera`: exposure, gain, the region of interest, `snap`, which returns a Blob.
- `stage`: position, limits, `move_to`, `home`, `stop`; moves take simulated time and can be cancelled.
- Seeded noise and fixed patterns, so a test gets the same frames each run.

**Try it.** `curl` `move_to`, watch `position` on teta-wot's docs page at `/docs`, then `snap`.
**Tests.** Moves within and past the limits, cancelled; frames identical for one seed.
**Review** starts at the stage's simulated motion.

<a id="d1-3"></a>
### D1.3: Release 0.1.0

**Depends on** D1.2 · **Estimate** 100
**Scope.** The version, a CHANGELOG, the tag with the owner's word, the release.
**Try it.** In tetera2, `cargo xtask pin devices 0.1.0`.

## Milestone 6: live devices

Written out in full when milestone 5 ends.

| Phase | Title | Depends on | Estimate |
|---|---|---|---|
| D6.1 | The camera streams frames as a teta-wot binary stream, with protocol's frame header | D1.3, P6.4 | 1,000 |
| D6.2 | Frames through a shared-memory ring, from protocol's `tetera2-shm`, on one machine | D6.1 | 900 |
| D6.3 | The stage's position observed, and both Things' capability schemas | D6.2 | 700 |
| D6.4 | The controller lock on every action that moves or changes a device; faults to test against: a dropped connection, a slow device, a failed call | D6.3 | 1,000 |
| D6.5 | Release 0.2.0 | D6.4 | 100 |

**An emergency stop is hardware's,** never this software's (ADR-0002, decision 1).

## Later: real devices

- **One server per vendor's device,** with its SDK behind a feature, its licence decided first.
- **Running as a Windows service** through teta-wot's `windows-service` feature, for a device that should outlive a session.
- **LabThings' Python devices** need nothing from this repository: the core is a client of any Thing.

## Open

- **Which real devices come first,** and their SDKs' licences.
