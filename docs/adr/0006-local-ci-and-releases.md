# ADR-0006: Local CI and releases: the checks and the builds run on the owner's machine

- Status: Proposed
- Date: 2026-12-18

## Context

- **The owner's GitHub Actions minutes don't cover tetera2's CI or its releases** (2026-12-18). Both need Windows, and a Windows runner uses minutes at twice a Linux runner's rate.
- **tetera2 runs on Windows 11 alone,** with Edge and WebView2. The owner's PC is such a machine, and it has the GPU that WebGPU needs; GitHub's runners have none.
- **Tetera keeps its gates local** (its ADR-0005): the larger gates run on a fresh clone of the commit, each leaves a summary with every step's log, and a pull request carries its summary. OScope's Actions stopped for billing.

## Decision

1. **GitHub runs no workflow,** neither CI nor releases. `.github/` is removed.
2. **Three commands, one list of checks:**

   | Command | When | Runs |
   |---|---|---|
   | `cargo xtask gate [--e2e]` | before each commit | every check on the working tree, its output on the terminal, stopping at the first failure |
   | `cargo xtask ci [<commit>]` | before a pull request, and on its last commit before merging | every check and the end-to-end specs, on a fresh clone of the commit (`HEAD` by default), after `npm ci` |
| `cargo xtask release <tag>` | once the owner has tagged a release | `ci`'s steps on a fresh clone of the tag, then the deliverables (decision 7) |

3. **The checks,** in the order a failure is cheapest to find (`xtask/src/gate.rs`): nothing from a local checkout in the lockfiles (ADR-0003); `cargo fmt`; clippy; the Rust tests; cargo-deny's errors; the web app's lint, typecheck, unit tests and both builds; no Tauri code in the browser build (ADR-0005); with `--e2e`, Playwright's specs.
4. **How `ci` and `release` run:**
   - **a fresh clone of the commit,** sharing the repository's objects, in the temporary folder: outside the repository, so that the working tree's `.cargo/config.toml` doesn't reach the commit's build. Uncommitted changes aren't included, and the summary says how many there were;
   - **the commit's own xtask runs the steps,** built first as step 00, so a commit is checked, and a release built, by its own xtask;
   - **each step writes its own log.** A failed step doesn't stop the others; a step whose needs failed is skipped, such as every web step when `npm ci` fails;
   - **its target folder,** `target/ci/target/`, is kept between runs, so a run starts warm;
   - **the summary,** `target/ci/runs/<UTC time>-<commit>/summary.md`, or `…-release-<tag>/` for a release: the commit, the ref, the working tree, when it started and how long it took, the tools' versions (rustc, cargo-deny, Node, npm, Edge), each step's result and time, and the end of each failed step's log.
5. **A pull request carries the `ci` summary of its last commit,** pasted into its description. The owner merges only a pull request whose summary passed, for its head commit.
6. **cargo-deny is a tool of the machine,** installed with `cargo install cargo-deny --version 0.20.2 --locked`. It fetches the advisory database on each run, so the checks need the network.
7. **A release's steps,** after `ci`'s, on a fresh clone of the tag:
   - **the tag names the workspace's version:** `v` and `Cargo.toml`'s `workspace.package.version`;
   - **the pinned releases are fetched** (ADR-0003), and **`contracts/core/` must be what the commit holds:** a pin and its contracts that disagree fail;
   - **only if every step so far passed,** `cargo xtask bundle` builds the desktop installer and the server bundle, and `SHA256SUMS` lists them;
   - the files are copied to `dist/<tag>/`.
8. **Publishing is the owner's.** xtask neither tags, pushes nor publishes. The owner tags the commit, runs `release`, then pushes the tag and makes the GitHub release from `dist/<tag>/`'s files, with the run's summary as its notes.

## Consequences

- **No minutes are used,** and the checks run where the app runs, with its GPU, Edge and WebView2.
- **Nothing but the summary enforces it.** A pull request without one, or with one for an older commit, isn't merged.
- **A run takes the machine for a few minutes.** The first builds everything into `target/ci/target/`, several GB beside the working tree's `target/`.
- **One run at a time:** two `ci` runs of one checkout share the clone and the target folder, and the end-to-end specs take port 8392, which a `gate --e2e` running at the same time would also want.
- **A release says how it was made:** its summary names the commit, the tools and every step's result, and the deliverables come from a clone of the tag, never from a working tree.
- **A release can't be built until the core has one,** as before: `bundle` refuses an unreleased core pin.
- **The installer is unsigned,** as it was on GitHub. The first bundle on a machine has Tauri download its NSIS tools.

## Alternatives considered

- **Releases on GitHub's runners,** as teta-wot's are. The same minutes, and a runner without a GPU.
- **A self-hosted GitHub runner on the owner's PC.** No minutes, and the checks appear on the pull request. But the runner runs whatever a workflow says, which a pull request from someone else can change, and it is a service to keep up.
- **Posting the run's result to GitHub as a commit status.** A check mark on the pull request, without minutes; it needs a token on the machine. Possible later, on top of this.
- **Running only what a change reaches,** as Tetera's quick and phase gates do. The whole gate takes a few minutes here; not yet worth it.
- **Shell scripts.** Untested, and Tetera found that they write CRLF and mangle escapes on Windows.
