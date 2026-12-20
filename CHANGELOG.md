# Changelog

All notable changes to `tetera2`, the desktop app and the server bundle, are recorded here, in the format of [Keep a Changelog](https://keepachangelog.com/en/1.1.0/). Versions follow [Semantic Versioning](https://semver.org/).

## [Unreleased]

## [0.1.0] - 2026-12-21

The first release, milestone 1's: a core that starts. The desktop app starts the core as its sidecar and shows that it's connected; the server bundle serves the same page from the core, to a browser. Both are built from tetera2-core 0.2.0, as `pins.toml` pins it ([ADR-0003](docs/adr/0003-repositories-pins-and-deliverables.md)). Its assets are `tetera2_0.1.0_x64-setup.exe`, the desktop app's installer; `tetera2-server-bundle-0.1.0.zip`, the server bundle; and `SHA256SUMS`. It runs on Windows 11 on x86_64 only.

### Added

- **The desktop app,** a Tauri 2 shell on WebView2, which its installer installs for the current user.
  - **It starts the core as its sidecar** ([ADR-0004](docs/adr/0004-the-desktop-shell-and-the-core-sidecar.md)): `tetera2-server.exe --managed`, beside the app. The core serves on 127.0.0.1, on a port it picks, and says where in its ready line, with the path of its token. The page asks the shell for both, through `core_endpoint`.
  - **The core stops with the app:** the shell holds the core's stdin open, and closing the window closes it.
  - **A core that exits with code 75 is started again,** at most 3 times in 60 s. Any other exit leaves it stopped, and the page says why, with its exit code.
  - **The core keeps its data** in its default data root, `%LOCALAPPDATA%\tetera2\data\`.
  - **`TETERA2_CORE_URL`,** with `TETERA2_CORE_TOKEN`, points the app at a core already running, and **`TETERA2_CORE_BIN`** at another server to start.
- **The server bundle,** for a browser: `tetera2-server.exe`, tetera2-core 0.2.0's server, and `web\`, the page's browser build. From its folder, `tetera2-server.exe --listen 127.0.0.1:5000 --web-root web` serves it at <http://127.0.0.1:5000/>, for Edge or Chrome. The page finds the core at its own origin.
- **The status panel,** the app's one screen so far ([ADR-0005](docs/adr/0005-the-web-app-its-layers-and-hosts.md)):
  - **the host:** the desktop app, or a browser;
  - **the core:** "Connected, API 0.2.0"; an API too old or too new for this app, which takes 0.2.x; "Not reachable", with why, such as a server that isn't a tetera2 core; or "Stopped answering";
  - **WebGPU:** the adapter and its limits, or "Unavailable", with why.
- **The page follows its core.** It checks it every 2 s, says "Stopped answering" when it doesn't answer, and finds it again when it does: in the desktop app, a core the shell started again, on its new port and with its new token.
- **The core's API is called through a client generated from its own contract,** `contracts/core/openapi.json`, so a change in the contract fails the web app's typecheck where the app relies on it.
- **Local CI and releases** ([ADR-0006](docs/adr/0006-local-ci-and-releases.md)), on the owner's machine:
  - **`cargo xtask gate`** runs the checks on the working tree, and **`cargo xtask ci`** on a fresh clone of a commit, with the end-to-end specs: the browser build in Edge, served by the pinned core, and the desktop app through its window's WebView2.
  - **`cargo xtask release v<version>`** runs them on a fresh clone of a tag, then builds the installer, the server bundle and `SHA256SUMS` into `dist/<tag>/`.

### Known limits

- **Nothing is drawn yet:** the viewport only opens WebGPU and clears its canvas, until tetera2-render has a release (milestone 2).
- **One copy of the desktop app at a time has a core.** The core keeps one journal per data root, so a second copy's core stops as it starts, with exit code 1. The second app's page says "Not reachable": the server exited before its ready line.
- **The installer isn't signed.** Windows may warn before it runs a downloaded copy.
- **The app and the core's data share a folder:** the installer puts the app in `%LOCALAPPDATA%\tetera2\`, where the core keeps its data, in `data\`, and its tokens, in `tokens\`. Uninstalling removes the app's files and keeps the core's data, and with it the folder. The uninstaller's "Delete the application data" removes only WebView2's, in `%LOCALAPPDATA%\com.github.lucaswewa.tetera2\`.
- **The server bundle asks for no token:** with `--listen`, whoever can reach its address can use its core, until tetera2's sessions (C8.1). Keep it on 127.0.0.1, or on a network you trust.
- **A core that is ended,** rather than stopped, leaves its token file in `%LOCALAPPDATA%\tetera2\tokens\`.
- **A core that hangs,** rather than ending, is said to have stopped answering only after 10 s, the time the page waits for an answer.

### Licences

- **The desktop app includes four crates under MPL-2.0,** which Tauri needs, unmodified: [cssparser 0.38.0](https://crates.io/crates/cssparser/0.38.0), [dtoa-short 0.3.5](https://crates.io/crates/dtoa-short/0.3.5), [selectors 0.41.0](https://crates.io/crates/selectors/0.41.0) and [option-ext 0.2.0](https://crates.io/crates/option-ext/0.2.0). Their source is on crates.io, at those links. The app's other crates are under licences on `deny.toml`'s list, which the checks hold it to.

[Unreleased]: https://github.com/lucaswewa/tetera2/compare/v0.1.0...HEAD
[0.1.0]: https://github.com/lucaswewa/tetera2/releases/tag/v0.1.0
