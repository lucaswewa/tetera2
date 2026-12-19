# tetera2-ext-sdk: the plan

- Status: Draft
- Date: 2026-12-18

The SDK for extensions: the manifest, the C ABI with its header, the Python SDK, the WIT world for WASM components, the `.tetx` packaging tool, and samples. It publishes a Rust crate by tag and a Python wheel ([ADR-0003](../adr/0003-repositories-pins-and-deliverables.md)). It depends on nothing. The host side, which loads and runs extensions, is the core's ([its plan](tetera2-core.md), milestone 7).

[The plan](README.md) says what each milestone is for, and [how phases work](README.md#how-phases-work).

**It starts after milestone 5,** once the graph engine has fixed what an operation is: its ports, its parameters and their schemas. The manifest describes operations in exactly those terms.

## The repository

| Folder | Holds |
|---|---|
| `crates/tetera2-ext` | the manifest's types, and the C ABI's types and a macro that exports an extension written in Rust |
| `include/` | `tetera2_ext.h`, the C ABI's header, generated from the crate and checked to be current |
| `wit/` | the WIT world, `tetera2:ext`, for WASM components |
| `python/` | the Python SDK, `tetera2-ext`, a pure-Python wheel |
| `crates/tetx` | the packaging tool: a manifest and its payloads into a `.tetx` |
| `samples/` | one extension of each kind |

**Unsafe code:** a C ABI can't be written without it. Here it's confined to the crate's FFI module, documented case by case. It is a different rule from tetera2's, and the owner's decision.

## Milestone 7: extensions

Written out in full when milestone 6 ends.

| Phase | Title | Depends on | Estimate |
|---|---|---|---|
| X0.1 | The workspace and its rules. **Decision first:** unsafe code, in the FFI module only | C5.6 | 600 |
| X0.2 | Local CI and releases, adapted from tetera2's xtask, with the Python SDK's tests in a virtual environment | X0.1 | 1,800 |
| X7.1 | The manifest and its JSON Schema: the kind; operations with typed ports and parameters, as the graph engine has them; UI contributions; permissions | X0.2 | 1,100 |
| X7.2 | The C ABI: versioned C structs, buffers lent by the host, errors as codes and messages, never a panic across; the header and its stale check | X7.1 | 1,500 |
| X7.3 | The WIT world for WASM components, and a component built against it | X7.1 | 900 |
| X7.4 | The Python SDK: a worker's control over a pipe, data in shared memory | X7.1 | 1,200 |
| X7.5 | `tetx`: a manifest and its payload for `x86_64-pc-windows-msvc` into a `.tetx`, with their checksums | X7.1 | 800 |
| X7.6 | The samples: a C ABI threshold, a Python filter on NumPy, a WASM statistic | X7.2 to X7.5 | 1,000 |
| X7.7 | Release 0.1.0: the crate by tag, the wheel | X7.6 | 100 |

## Open

- **Signing `.tetx` packages,** and who an extension's publisher is.
- **The Python versions** supported.
- **Generating the header:** cbindgen is MPL-2.0, as a tool rather than a dependency of the build. That is the owner's decision, or the header is written by hand and checked against the crate.
