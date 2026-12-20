# ADR-0004: The desktop shell and the core's sidecar

- Status: Proposed
- Date: 2026-12-18

## Context

- **The desktop app is the browser's UI with a local core** (ADR-0001). It needs a window, an installer, and a core it starts and stops.
- **The core is a separate binary** (ADR-0003), the same one a remote server runs.
- **OScope's ADR-0015** set a contract for a desktop shell and its core: a managed mode, one ready line, and a token file. OScope later dropped its desktop app (its ADR-0063), a choice of scope there; tetera2 keeps one.

## Decision

1. **Tauri 2 on WebView2,** one window, bundled as an NSIS installer. The page is the desktop build of `web/` (ADR-0005).
2. **The core runs as the app's sidecar,** started as `tetera2-server --managed`:
   - it listens on 127.0.0.1, on a port it picks;
   - within 30 seconds it writes one line to stdout, `{"ready": true, "version": "<v>", "port": <port>, "pid": <pid>, "token": "<path>"}`. Anything else, `ready` false or port 0, is refused;
   - the token file is readable only by the account the server runs as, and the shell reads it once;
   - closing its stdin asks it to stop. After 5 seconds the shell kills it;
   - exit code 75 asks for a restart. The shell starts it again, at most 3 times in 60 seconds, so a core that fails as it starts doesn't start again and again. Any other exit leaves it stopped, and `core_endpoint` says why.
3. **Where the shell finds the core,** in order:
   - `TETERA2_CORE_URL`, with `TETERA2_CORE_TOKEN`: a core already running, used as it is;
   - `TETERA2_CORE_BIN`: a server binary to start, as `cargo xtask dev` gives it;
   - `tetera2-server.exe` beside the app's executable: the installed sidecar.

   An empty variable counts as unset. With none of them, the app starts without a core.
4. **The page asks the shell where the core is** through one command, `core_endpoint`, which returns `{url, token}`. It waits up to 45 seconds while the sidecar starts. From then on the page talks to the core directly, over HTTP and WebSocket, exactly as the browser build does. Tauri's IPC is never the bus.
5. **The window's capabilities are `core:default` only.** Dialogs, the updater and the like are added when a feature needs them, each named.
6. **The content security policy:**
   - `default-src 'self'`;
   - `script-src 'self' 'wasm-unsafe-eval'`, for the renderer's wasm;
   - `style-src 'self' 'unsafe-inline'`;
   - `img-src 'self' data: blob: http://127.0.0.1:*`;
   - `connect-src 'self' ipc: http://ipc.localhost http://127.0.0.1:* ws://127.0.0.1:*`;
   - `worker-src 'self' blob:`, for the render worker.
7. **What the core must do for the desktop page:** allow its origin, `http://tauri.localhost`, through CORS, and accept the token as a bearer token.
8. **The version handshake,** in both builds: the core reports its API version as the `system` Thing's `api_version` property, `GET /system/api_version`, a JSON string. The UI supports a range, at least `min` and below `below`, and refuses any other core with a message naming both. A browser may meet a remote core of another release.

## Consequences

- **The desktop app and the server run the same binary,** and a crash of the core leaves the window up. The page checks the core every 2 seconds, in both builds, and says when it stops answering. It then asks its host again, every 2 seconds, so in the desktop app it finds a core the shell started again, on its new port and with its new token (T1.5).
- **The sidecar's token never reaches a command line or another process's environment;** only the page gets it, through `core_endpoint`. `TETERA2_CORE_TOKEN` is for development, against a core started by hand.
- **Signing the installer and updating the app** are still open.

## Alternatives considered

- **The core in the app's process.** tetera2 would compile it, and its crash would take the window down (ADR-0003).
- **Tauri's IPC as the bus.** The browser build has none, so there would be two transports to keep alike.
- **A fixed port.** It collides with another instance or another program; the ready line costs little.
