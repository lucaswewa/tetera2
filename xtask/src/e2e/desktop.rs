//! The desktop app, for the specs (ADR-0003, decision 8): built with its page inside, as a
//! release has it, and started with WebView2's remote-debugging port, which Playwright connects
//! to with `connectOverCDP`.
//!
//! - **Its own folder,** in the run's: `LOCALAPPDATA` points there, so its sidecar keeps its data
//!   root and its token there, and so does `WEBVIEW2_USER_DATA_FOLDER`, for WebView2.
//! - **Its own port:** `--remote-debugging-port=0`, through
//!   `WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS`. WebView2 picks a free port, and writes it to
//!   `DevToolsActivePort` in its user data folder.
//! - **The pinned core** as its sidecar, through `TETERA2_CORE_BIN`, by way of xtask's stand-in
//!   ([`super::restarting`]), which asks to be started again when the core ends other than by
//!   being asked to stop.
//! - **Ready** once both are there: the debugging port, and its sidecar's token.
//! - **Closed as a user closes it:** `taskkill` without `/F` sends its window `WM_CLOSE`. Then it
//!   must exit with code 0, and its sidecar must stop, removing its token.

use std::path::{Path, PathBuf};
use std::process::{Command, ExitStatus};
use std::thread;
use std::time::{Duration, Instant};

use super::{Process, restarting, wait_for_exit};
use crate::exec;

/// The desktop app's crate, and its program.
const PACKAGE: &str = "tetera2-desktop";

/// How often a condition is looked at again.
const POLL: Duration = Duration::from_millis(50);

/// Builds the desktop app, from the desktop build already in `web/dist/desktop/`, with its page
/// inside, as `tauri build` does, but in Cargo's debug profile and without an installer.
pub fn build(root: &Path) -> Result<PathBuf, String> {
    exec::run(
        Command::new("cargo").current_dir(root).args([
            "build",
            "--locked",
            "--package",
            PACKAGE,
            "--features",
            "tauri/custom-protocol",
        ]),
        "the desktop app, with its page inside",
    )?;
    let exe = exec::target_dir(root)
        .join("debug")
        .join(format!("{PACKAGE}.exe"));
    if exe.is_file() {
        Ok(exe)
    } else {
        Err(format!("the build made no {}", exe.display()))
    }
}

/// The desktop app, running. If it's dropped while still running, it's killed.
pub struct DesktopApp {
    process: Process,
    /// Where its sidecar writes its token.
    pub tokens: PathBuf,
    /// The file that, while it exists, holds back the stand-in's request to be started again.
    pub hold: PathBuf,
    /// WebView2's debugging endpoint: `http://127.0.0.1:<port>`.
    pub cdp: String,
}

impl DesktopApp {
    /// Starts `exe` with `core` as its sidecar, keeping everything in `folder`, and waits up to
    /// `within` for its debugging port and its sidecar's token.
    pub fn start(exe: &Path, core: &Path, folder: &Path, within: Duration) -> Result<Self, String> {
        let local = folder.join("local");
        let webview = folder.join("webview2");
        let hold = folder.join("hold");
        let stand_in =
            std::env::current_exe().map_err(|e| format!("xtask's own path, its stand-in: {e}"))?;
        let mut command = Command::new(exe);
        command
            .env("TETERA2_CORE_BIN", stand_in)
            .env(restarting::CORE, core)
            .env(restarting::HOLD, &hold)
            // A core that's already running would come first (`desktop/src/sidecar.rs`).
            .env_remove("TETERA2_CORE_URL")
            .env_remove("TETERA2_CORE_TOKEN")
            .env("LOCALAPPDATA", &local)
            .env("WEBVIEW2_USER_DATA_FOLDER", &webview)
            .env(
                "WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS",
                "--remote-debugging-port=0",
            );
        let child = command
            .spawn()
            .map_err(|e| format!("couldn't start the desktop app, {}: {e}", exe.display()))?;
        let mut app = Self {
            process: Process { child, stdin: None },
            tokens: local.join("tetera2").join("tokens"),
            hold,
            cdp: String::new(),
        };

        let port_file = webview.join("EBWebView").join("DevToolsActivePort");
        let deadline = Instant::now() + within;
        let port = loop {
            let port = std::fs::read_to_string(&port_file)
                .ok()
                .and_then(|text| devtools_port(&text));
            if let (Some(port), false) = (port, sidecars(&app.tokens).is_empty()) {
                break port;
            }
            if let Some(status) = app.exited()? {
                return Err(format!("the desktop app stopped as it started: {status}"));
            }
            if Instant::now() >= deadline {
                return Err(format!(
                    "the desktop app had no debugging port and no core within {} s, so it was \
                     stopped",
                    within.as_secs()
                ));
            }
            thread::sleep(POLL);
        };
        app.cdp = format!("http://127.0.0.1:{port}");
        println!(
            "==> the desktop app: WebView2's debugging port {port}; its core, pid {}",
            join(&sidecars(&app.tokens))
        );
        Ok(app)
    }

    /// Closes its window, then waits up to `within` for it to exit with code 0, and for its
    /// sidecar to stop and remove its token. Fails if it stopped by itself first.
    pub fn close(mut self, within: Duration) -> Result<(), String> {
        if let Some(status) = self.exited()? {
            return Err(format!("the desktop app stopped by itself: {status}"));
        }
        let cores = sidecars(&self.tokens);
        let closed = Command::new("taskkill")
            .args(["/PID", &self.process.child.id().to_string()])
            .output()
            .map_err(|e| format!("couldn't run taskkill: {e}"))?;
        if !closed.status.success() {
            return Err(format!(
                "couldn't close the desktop app's window: {}",
                String::from_utf8_lossy(&closed.stderr).trim()
            ));
        }
        let deadline = Instant::now() + within;
        match wait_for_exit(&mut self.process.child, within)? {
            Some(status) if status.success() => {}
            Some(status) => return Err(format!("the desktop app exited with {status}")),
            None => {
                return Err(format!(
                    "the desktop app didn't exit within {} s of its window closing, so it was \
                     killed",
                    within.as_secs()
                ));
            }
        }
        loop {
            let left = sidecars(&self.tokens);
            let running = cores
                .iter()
                .copied()
                .filter(|&pid| running(pid).unwrap_or(true))
                .collect::<Vec<_>>();
            if left.is_empty() && running.is_empty() {
                break;
            }
            if Instant::now() >= deadline {
                return Err(format!(
                    "the desktop app exited, but its core didn't stop within {} s of its window \
                     closing: still running, {}; tokens left, {}",
                    within.as_secs(),
                    join(&running),
                    join(&left)
                ));
            }
            thread::sleep(POLL);
        }
        println!(
            "==> the desktop app's window was closed: it exited with code 0, and its core, pid \
             {}, stopped and removed its token",
            join(&cores)
        );
        Ok(())
    }

    fn exited(&mut self) -> Result<Option<ExitStatus>, String> {
        self.process.child.try_wait().map_err(|e| e.to_string())
    }
}

/// The port in WebView2's `DevToolsActivePort`: its first line, once it's written.
fn devtools_port(text: &str) -> Option<u16> {
    let port: u16 = text.lines().next()?.trim().parse().ok()?;
    (port != 0).then_some(port)
}

/// The process IDs of the sidecars whose tokens are in `tokens`: `core-<pid>.token`, as the core
/// names them.
fn sidecars(tokens: &Path) -> Vec<u32> {
    let mut pids: Vec<u32> = std::fs::read_dir(tokens)
        .into_iter()
        .flatten()
        .filter_map(Result::ok)
        .filter_map(|entry| {
            let name = entry.file_name();
            let name = name.to_str()?;
            name.strip_prefix("core-")?
                .strip_suffix(".token")?
                .parse()
                .ok()
        })
        .collect();
    pids.sort_unstable();
    pids
}

/// Whether a process with ID `pid` is running, as `tasklist` sees it.
fn running(pid: u32) -> Result<bool, String> {
    let listed = Command::new("tasklist")
        .args(["/FI", &format!("PID eq {pid}"), "/FO", "CSV", "/NH"])
        .output()
        .map_err(|e| format!("couldn't run tasklist: {e}"))?;
    // A process is listed as `"name","<pid>",…`; none, as a message in the system's language.
    Ok(String::from_utf8_lossy(&listed.stdout).contains(&format!(",\"{pid}\",")))
}

fn join(pids: &[u32]) -> String {
    if pids.is_empty() {
        return "none".into();
    }
    pids.iter()
        .map(u32::to_string)
        .collect::<Vec<_>>()
        .join(", ")
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn the_debugging_port_is_read_once_its_written() {
        let written = "53655\n/devtools/browser/0ee37047-9825-4e2c-9a69-887496461763";
        assert_eq!(devtools_port(written), Some(53655));
        assert_eq!(devtools_port(""), None);
        assert_eq!(devtools_port("536"), Some(536));
        assert_eq!(devtools_port("0\n/devtools"), None);
        assert_eq!(devtools_port("port\n"), None);
    }

    #[test]
    fn sidecars_are_found_by_their_tokens() {
        let tokens =
            std::env::temp_dir().join(format!("tetera2-xtask-tokens-{}", std::process::id()));
        assert!(sidecars(&tokens).is_empty(), "no folder, no sidecars");
        std::fs::create_dir_all(&tokens).unwrap();
        for name in [
            "core-9.token",
            "core-123.token",
            "core-x.token",
            "notes.txt",
        ] {
            std::fs::write(tokens.join(name), "").unwrap();
        }
        assert_eq!(sidecars(&tokens), [9, 123]);
        std::fs::remove_dir_all(&tokens).unwrap();
    }

    #[test]
    fn a_process_is_running_until_it_exits() {
        let mut child = Command::new("powershell")
            .args([
                "-NoProfile",
                "-NonInteractive",
                "-Command",
                "Start-Sleep 120",
            ])
            .spawn()
            .unwrap();
        assert!(running(child.id()).unwrap());
        child.kill().unwrap();
        child.wait().unwrap();
        assert!(!running(child.id()).unwrap());
    }

    #[test]
    fn an_app_that_stopped_by_itself_fails_the_run() {
        let mut child = Command::new("powershell")
            .args(["-NoProfile", "-NonInteractive", "-Command", "exit 5"])
            .spawn()
            .unwrap();
        child.wait().unwrap();
        let app = DesktopApp {
            process: Process { child, stdin: None },
            tokens: PathBuf::from("nowhere"),
            hold: PathBuf::from("nowhere"),
            cdp: String::new(),
        };
        let why = app.close(Duration::from_secs(10)).unwrap_err();
        assert!(why.contains("stopped by itself"), "{why}");
        assert!(why.contains('5'), "{why}");
    }
}
