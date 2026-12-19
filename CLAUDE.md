# Working on tetera2

`tetera2` is the product repository of a three-tier application: the Vue UI (`web/`), the Tauri desktop shell (`desktop/`), the decisions that span the repositories (`docs/adr/`), and the end-to-end tests. The core, the renderer, the protocol, the extension SDK and the devices each have their own repository ([ADR-0003](docs/adr/0003-repositories-pins-and-deliverables.md)); this one uses their releases, pinned in `pins.toml`.

- **The architecture** is in [`docs/architecture.md`](docs/architecture.md), and its decisions in [`docs/adr/`](docs/adr/README.md).
- **The plan,** the milestones and each repository's work, is in [`docs/plan/`](docs/plan/README.md).
- **A decision that changes the architecture** gets an ADR first, in the template's format, with the status "Proposed" until the owner accepts it.

## Delivering a change

- **One branch and one pull request per change.** The owner approves every pull request before it is merged.
  - Never merge without that approval.
  - Never push to `main`, and never create a tag, without the owner's word.
  - **A phase of the plan** is one such change: the branch `c2.3-short-name`, the title `C2.3: <title>`, its description as [how phases work](docs/plan/README.md#how-phases-work) says.
- **A change across repositories lands bottom-up:** the protocol first, then the renderer or the core, then this repository's pins.
- **Nothing from a local checkout is committed:** no `[patch]` to a path in `Cargo.lock`, and no `file:` package in `web/package-lock.json`. The gate refuses both.

## Rules

- **Platforms.** Windows 11 on x86_64 only.
- **CI and releases run on the owner's machine,** not on GitHub ([ADR-0006](docs/adr/0006-local-ci-and-releases.md)). GitHub runs no workflow; don't add one.
- **Line endings.** The repository stores LF.
- **Unsafe code** is forbidden in the workspace (`unsafe_code = "forbid"`).
- **The web app's layers** ([ADR-0005](docs/adr/0005-the-web-app-its-layers-and-hosts.md)) are checked by ESLint: only `api/` uses the network, only `host/` the platform, only `viewport/` the GPU, and a feature never imports another.
- **Tests:**
  - wait for a condition, never a fixed time;
  - give each test its own folder and port: port 0, or a temporary directory.

## Dependencies

- **Licences** must be on deny.toml's list: MIT, Apache-2.0, BSD-2-Clause, BSD-3-Clause, ISC, Zlib, Unicode-3.0, CC0-1.0 or Unlicense. Anything else, MPL-2.0 included, needs the owner's decision, recorded under `exceptions` in deny.toml for the one crate that needs it.
- **Use versions at least two weeks old.**
  - npm: `npm install --before=<the date two weeks ago>`.
  - Cargo: `cargo update -p <crate> --precise <version>` back to the newest version old enough, for each crate that is newer.
  - An advisory that only a newer version fixes goes to the owner: wait, or take the newer version.
- **Name each new dependency** in the pull request, with what it is for.

## Checks

[ADR-0006](docs/adr/0006-local-ci-and-releases.md). The two commands run the same checks:

- **Before each commit,** on the working tree; it stops at the first failure:

  ```powershell
  cargo xtask gate
  ```

- **Before opening a pull request, and again on its last commit,** on a fresh clone of the commit, with a clean install and the end-to-end specs:

  ```powershell
  cargo xtask ci
  ```

  It checks the commit, not the working tree, so commit first. Paste its `summary.md`, from `target/ci/runs/`, into the pull request's description. A pull request is merged only with a passing summary for its head commit.

## Releases

[ADR-0006](docs/adr/0006-local-ci-and-releases.md). Only with the owner's word, at each step:

1. The owner tags the commit `v<version>`, the workspace's version in `Cargo.toml`.
2. Build and check the release on a fresh clone of the tag:

   ```powershell
   cargo xtask release v0.1.0
   ```

   Its deliverables and `SHA256SUMS` go to `dist/v0.1.0/`, and its summary to `target/ci/runs/`.
3. The owner pushes the tag and makes the GitHub release from those files, with the summary as its notes.
