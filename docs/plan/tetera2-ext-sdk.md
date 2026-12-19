# tetera2-ext-sdk: the plan

- Status: Draft
- Date: 2026-12-18

The SDK for extensions: the manifest, the C ABI with its header, the Python SDK, the WIT world for WASM components, the `.tetx` packaging tool, and samples. It publishes a Rust crate by tag and a Python wheel ([ADR-0003](../adr/0003-repositories-pins-and-deliverables.md)). It depends on nothing. The host side, which loads and runs extensions, is the core's ([its plan](tetera2-core.md), milestone 7). [The plan](README.md) says what each milestone is for.

**It starts after milestone 5,** once the graph engine has fixed what an operation is: its ports, its parameters and their schemas. The manifest describes operations in exactly those terms.

## The scaffold

- **The repository:**

  | Folder | Holds |
  |---|---|
  | `crates/tetera2-ext` | the manifest's types, and the C ABI's types and a macro that exports an extension written in Rust |
  | `include/` | `tetera2_ext.h`, the C ABI's header, generated from the crate and checked to be current |
  | `wit/` | the WIT world, `tetera2:ext`, for WASM components |
  | `python/` | the Python SDK, `tetera2-ext`, a pure-Python wheel |
  | `crates/tetx` | the packaging tool: a manifest and its payloads into a `.tetx` |
  | `samples/` | one extension of each kind |

- **Unsafe code:** a C ABI can't be written without it. Here it's confined to the crate's FFI module, documented case by case. It is a different rule from tetera2's, and the owner's decision.
- **Local CI and releases** as tetera2's ([ADR-0006](../adr/0006-local-ci-and-releases.md)), with the Python SDK's tests in a virtual environment.

## Milestone 7: extensions (0.1.0)

- **The manifest,** JSON, with a schema of its own:
  - the extension's id, version and kind: `c-abi`, `python` or `wasm`;
  - its operations: their typed ports and parameters described by JSON Schemas, as the graph engine has them;
  - what it adds to the UI: declarative panels, commands, menus, toolbars, shortcuts;
  - the permissions it asks for, such as an iframe panel.
- **The C ABI:**
  - versioned C structs, and no Rust types across the boundary;
  - buffers owned by the host, lent to the call;
  - errors as codes and messages, never a panic across the boundary.
- **Python:** a worker process; control as JSON over a pipe, data in shared memory, as Python's `multiprocessing.shared_memory` maps it on Windows.
- **WASM:** a component implementing the WIT world. The host limits its memory and its time.
- **`.tetx`:** a zip holding the manifest, a payload for `x86_64-pc-windows-msvc`, and their checksums.
- **The samples:** a C ABI threshold, a Python filter on NumPy, a WASM statistic. Each installs, appears in the graph, and runs.

## Open

- **Signing `.tetx` packages,** and who an extension's publisher is.
- **The Python versions** supported.
- **Generating the header:** cbindgen is MPL-2.0, as a tool rather than a dependency of the build. That is the owner's decision, or the header is written by hand and checked against the crate.
