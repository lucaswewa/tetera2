# tetera2-devices: the plan

- Status: Draft
- Date: 2026-12-18

The device servers, each a teta-wot server of Things in a process of its own, so a vendor SDK that crashes doesn't take the core down. It publishes each server's binary ([ADR-0003](../adr/0003-repositories-pins-and-deliverables.md)). It depends on teta-wot and tetera2-protocol. [The plan](README.md) says what each milestone is for.

## The scaffold

- **A Rust workspace, one binary for each server:**
  - `tetera2-simulator`: a simulated camera and stage, for development and the end-to-end tests;
  - later, `tetera2-camera-<vendor>` and `tetera2-stage-<vendor>`, each with its SDK behind a feature of its own.
- **A crate shared by the servers,** `tetera2-device`: the ready line, the command line, and the Things' common properties.
- **The same rules as tetera2.** A vendor SDK's licence is the owner's decision, one SDK at a time, and none is in the default build.
- **Local CI and releases** as tetera2's ([ADR-0006](../adr/0006-local-ci-and-releases.md)). The release's assets, as ADR-0003 names them: `tetera2-simulator-<version>-x86_64-pc-windows-msvc.zip` and `SHA256SUMS`.

## Milestone 1: a core that starts (0.1.0)

- **The simulator,** with two Things:
  - `camera`: exposure, gain, the region of interest, `snap`;
  - `stage`: position, limits, `move_to`, `home`, `stop`.
- **Deterministic:** seeded noise and fixed patterns, so a test gets the same frames each run.
- **Started like the core:** `--managed` writes the same ready line on port 0 (ADR-0004), so tetera2's xtask starts both the same way.

**Done when:** tetera2 pins 0.1.0, and its end-to-end specs start it beside the core.

## Milestone 6: live devices (0.2.0)

- **The camera streams frames,** as a teta-wot binary stream, with tetera2-protocol's frame header: a sequence number, the settings counter, a timestamp, the pixel format.
- **On the same machine,** frames go through a shared-memory ring instead, from tetera2-protocol's `tetera2-shm`.
- **The stage's position is observed,** for telemetry.
- **Capability schemas:** each Thing's description refers to tetera2-protocol's schemas for a camera and a stage.
- **The controller lock** guards every action that moves or changes a device.
- **Faults to test against:** the simulator can drop its connection, slow down, or fail a call, and teta-wot marks the device faulted.

**An emergency stop is hardware's,** never this software's (ADR-0002, decision 1).

## Later: real devices

- **One server per vendor's device,** with its SDK behind a feature, its licence decided first.
- **Running as a Windows service** through teta-wot's `windows-service` feature, for a device that should outlive a session.
- **LabThings' Python devices** need nothing from this repository: the core is a client of any Thing.

## Open

- **Which real devices come first,** and their SDKs' licences.
