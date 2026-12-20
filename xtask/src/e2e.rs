//! `e2e`: the end-to-end specs, against the pinned core and simulator (ADR-0004).
//!
//! Each server starts as the desktop app starts the core, by the ready-line contract:
//! - with `--managed`, it listens on 127.0.0.1, on a port of its own choosing;
//! - once ready, it writes one JSON line on stdout;
//! - it stops when its stdin closes.
//!
//! Each run has a temporary folder of its own:
//! - the core keeps its data root and its token there;
//! - the simulator keeps its token there.
//!
//! The specs reach the servers through `TETERA2_CORE_URL`, with `TETERA2_CORE_TOKEN`, and
//! `TETERA2_SIMULATOR_URL`. Then both servers are stopped, and the folder is removed.

use std::io::{BufRead, BufReader};
use std::path::{Path, PathBuf};
use std::process::{Child, ChildStdin, Command, ExitStatus, Stdio};
use std::sync::mpsc::{self, RecvTimeoutError};
use std::thread;
use std::time::{Duration, Instant};

use serde::Deserialize;

use crate::exec;
use crate::fetch;

/// How long a server has to write its ready line: the time the desktop app gives the core.
const READY_WITHIN: Duration = Duration::from_secs(30);

/// How long a server has to stop once its stdin closes. After that, it's killed.
const STOP_WITHIN: Duration = Duration::from_secs(10);

/// Starts the pinned core and simulator, runs the specs against them, then stops both.
pub fn run(root: &Path) -> Result<(), String> {
    let (core_version, core_bin) = pinned(root, "core")?;
    let (simulator_version, simulator_bin) = pinned(root, "devices")?;
    let folder = Folder::new()?;

    let mut core = Command::new(core_bin);
    core.arg("--managed")
        .arg("--data-root")
        .arg(folder.path.join("core-data"))
        // The core writes its token to %LOCALAPPDATA%\tetera2\tokens\, so this run's folder
        // stands in for %LOCALAPPDATA%.
        .env("LOCALAPPDATA", folder.path.join("core-local"));
    let core = Server::start("core", core, READY_WITHIN)?;
    core.expect_version(&core_version)?;

    let mut simulator = Command::new(simulator_bin);
    simulator
        .arg("--managed")
        .arg("--token-dir")
        .arg(folder.path.join("simulator-tokens"));
    let simulator = Server::start("simulator", simulator, READY_WITHIN)?;
    simulator.expect_version(&simulator_version)?;

    let token = std::fs::read_to_string(&core.ready.token)
        .map_err(|e| format!("the core's token, {}: {e}", core.ready.token.display()))?;
    let mut specs = exec::npm();
    specs
        .current_dir(root.join("web"))
        .args(["run", "e2e"])
        .env("TETERA2_CORE_URL", core.url())
        .env("TETERA2_CORE_TOKEN", token.trim())
        .env("TETERA2_SIMULATOR_URL", simulator.url());
    let specs = exec::run(&mut specs, "the end-to-end specs");

    let stopped = [core.stop(STOP_WITHIN), simulator.stop(STOP_WITHIN)];
    specs?;
    stopped.into_iter().collect()
}

/// The pinned version of `name`, and its program, as `cargo xtask fetch` installs it.
fn pinned(root: &Path, name: &str) -> Result<(String, PathBuf), String> {
    let pins = fetch::read_pins(root)?;
    let pin = pins
        .get(name)
        .ok_or_else(|| format!("pins.toml has no `{name}`"))?;
    if !pin.released() {
        return Err(format!(
            "{name} isn't pinned to a release: `cargo xtask pin {name} <version>`"
        ));
    }
    let bin = fetch::installed(root, name);
    if !bin.is_file() {
        return Err(format!(
            "{name} {} isn't fetched, {} is missing: `cargo xtask fetch`",
            pin.version,
            bin.display()
        ));
    }
    Ok((pin.version.clone(), bin))
}

/// The line a managed server writes on stdout once it's ready. The desktop app reads the same
/// line (`desktop/src/sidecar.rs`).
#[derive(Debug, Clone, PartialEq, Eq, Deserialize)]
pub struct Ready {
    /// Always true: a line that says otherwise is refused.
    pub ready: bool,
    /// The server's version.
    pub version: String,
    /// The port it listens on, on 127.0.0.1.
    pub port: u16,
    /// Its process ID.
    pub pid: u32,
    /// The absolute path of its token.
    pub token: PathBuf,
}

/// Reads a ready line, refusing anything that isn't one.
pub fn parse_ready(line: &str) -> Result<Ready, String> {
    let ready: Ready = serde_json::from_str(line.trim())
        .map_err(|e| format!("the first line isn't a ready line: {e}"))?;
    if !ready.ready {
        return Err("the ready line says it isn't ready".into());
    }
    if ready.port == 0 {
        return Err("the ready line gives port 0".into());
    }
    Ok(ready)
}

/// A server started by the ready-line contract. If it's dropped while still running, it's
/// killed.
pub struct Server {
    name: String,
    process: Process,
    pub ready: Ready,
}

impl Server {
    /// Starts `command` and waits up to `within` for its ready line. A server that writes none
    /// in time is killed.
    pub fn start(name: &str, mut command: Command, within: Duration) -> Result<Self, String> {
        command
            .stdin(Stdio::piped())
            .stdout(Stdio::piped())
            .stderr(Stdio::inherit());
        let mut child = command.spawn().map_err(|e| {
            format!(
                "couldn't start the {name}, {}: {e}",
                command.get_program().to_string_lossy()
            )
        })?;
        let stdin = child.stdin.take();
        let stdout = child.stdout.take();
        let mut process = Process { child, stdin };
        let stdout = stdout.ok_or_else(|| format!("the {name}'s stdout wasn't piped"))?;

        let (tx, rx) = mpsc::channel();
        let who = name.to_owned();
        thread::spawn(move || {
            let mut lines = BufReader::new(stdout).lines();
            let _ = tx.send(lines.next());
            // Nothing else should come. Anything that does goes to the log, rather than filling
            // the pipe until the server blocks.
            for line in lines.map_while(Result::ok) {
                println!("{who}, on stdout: {line}");
            }
        });
        let line = match rx.recv_timeout(within) {
            Ok(Some(Ok(line))) => line,
            Ok(Some(Err(e))) => return Err(format!("the {name}'s stdout: {e}")),
            Ok(None) | Err(RecvTimeoutError::Disconnected) => {
                let status = match wait_for_exit(&mut process.child, STOP_WITHIN)? {
                    Some(status) => status.to_string(),
                    None => "it closed its stdout".to_owned(),
                };
                return Err(format!(
                    "the {name} stopped before writing its ready line: {status}"
                ));
            }
            Err(RecvTimeoutError::Timeout) => {
                return Err(format!(
                    "the {name} wrote no ready line within {} s, so it was stopped",
                    within.as_secs()
                ));
            }
        };
        println!("==> the {name}'s ready line: {}", line.trim());
        let ready = parse_ready(&line).map_err(|e| format!("the {name}: {e}"))?;
        Ok(Self {
            name: name.into(),
            process,
            ready,
        })
    }

    /// Where the server answers.
    pub fn url(&self) -> String {
        format!("http://127.0.0.1:{}", self.ready.port)
    }

    /// Fails if the server isn't the pinned release: an older fetch is still installed.
    pub fn expect_version(&self, pinned: &str) -> Result<(), String> {
        if self.ready.version == pinned {
            Ok(())
        } else {
            Err(format!(
                "the {} is {}, but {pinned} is pinned: `cargo xtask fetch`",
                self.name, self.ready.version
            ))
        }
    }

    /// Closes the server's stdin, which asks it to stop, and waits up to `within` for it to
    /// exit. Fails unless it exits with code 0.
    pub fn stop(mut self, within: Duration) -> Result<(), String> {
        drop(self.process.stdin.take());
        match wait_for_exit(&mut self.process.child, within)? {
            Some(status) if status.success() => {
                println!("==> the {} stopped: {status}", self.name);
                Ok(())
            }
            Some(status) => Err(format!("the {} stopped with {status}", self.name)),
            None => Err(format!(
                "the {} didn't stop within {} s of its stdin closing, so it was killed",
                self.name,
                within.as_secs()
            )),
        }
    }
}

/// A server's process. Dropping it kills the server if it's still running.
struct Process {
    child: Child,
    /// Held open for as long as the server is wanted: closing it asks the server to stop.
    stdin: Option<ChildStdin>,
}

impl Drop for Process {
    fn drop(&mut self) {
        if matches!(self.child.try_wait(), Ok(None)) {
            let _ = self.child.kill();
            let _ = self.child.wait();
        }
    }
}

/// Waits up to `within` for `child` to exit, and returns its status, or `None` if it's still
/// running.
fn wait_for_exit(child: &mut Child, within: Duration) -> Result<Option<ExitStatus>, String> {
    let deadline = Instant::now() + within;
    loop {
        if let Some(status) = child.try_wait().map_err(|e| e.to_string())? {
            return Ok(Some(status));
        }
        if Instant::now() >= deadline {
            return Ok(None);
        }
        thread::sleep(Duration::from_millis(50));
    }
}

/// A run's own temporary folder, removed when the run ends.
struct Folder {
    path: PathBuf,
}

impl Folder {
    fn new() -> Result<Self, String> {
        let path = std::env::temp_dir().join(format!("tetera2-e2e-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&path);
        std::fs::create_dir_all(&path).map_err(|e| format!("{}: {e}", path.display()))?;
        Ok(Self { path })
    }
}

impl Drop for Folder {
    fn drop(&mut self) {
        let _ = std::fs::remove_dir_all(&self.path);
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    /// A stand-in for a server: PowerShell, running `script`.
    fn powershell(script: &str) -> Command {
        let mut command = Command::new("powershell");
        command.args(["-NoProfile", "-NonInteractive", "-Command", script]);
        command
    }

    const READY: &str = r#"{"ready": true, "version": "0.2.0", "port": 53647, "pid": 14316, "token": "C:\\tokens\\core-14316.token"}"#;

    #[test]
    fn a_ready_line_is_read() {
        let ready = parse_ready(READY).unwrap();
        assert_eq!(ready.version, "0.2.0");
        assert_eq!(ready.port, 53647);
        assert_eq!(ready.token, PathBuf::from(r"C:\tokens\core-14316.token"));
    }

    #[test]
    fn anything_but_a_ready_line_is_refused() {
        assert!(parse_ready("listening on 127.0.0.1:53647").is_err());
        assert!(parse_ready(&READY.replace("true", "false")).is_err());
        assert!(parse_ready(&READY.replace("53647", "0")).is_err());
        assert!(parse_ready(r#"{"ready": true, "port": 53647}"#).is_err());
    }

    #[test]
    fn a_server_that_writes_no_ready_line_fails_within_its_time_limit() {
        let started = Instant::now();
        let silent = powershell("Start-Sleep -Seconds 120");
        let Err(why) = Server::start("silent", silent, Duration::from_secs(3)) else {
            panic!("a server without a ready line started");
        };
        assert!(why.contains("no ready line within 3 s"), "{why}");
        assert!(
            started.elapsed() < Duration::from_secs(60),
            "it took {:?}",
            started.elapsed()
        );
    }

    #[test]
    fn a_server_that_stops_before_its_ready_line_says_how() {
        let Err(why) = Server::start("quitter", powershell("exit 3"), READY_WITHIN) else {
            panic!("a server that stopped started");
        };
        assert!(
            why.contains("stopped before writing its ready line"),
            "{why}"
        );
        assert!(why.contains('3'), "{why}");
    }

    #[test]
    fn a_server_is_started_and_stopped_by_its_stdin() {
        // It writes its ready line, then waits for its stdin to close, as a managed server does.
        let script = format!(
            "[Console]::Out.WriteLine('{}'); [Console]::Out.Flush(); \
             [void][Console]::In.ReadToEnd(); exit 0",
            READY.replace('\'', "''")
        );
        let server = Server::start("stand-in", powershell(&script), READY_WITHIN).unwrap();
        assert_eq!(server.url(), "http://127.0.0.1:53647");
        assert!(server.expect_version("0.2.0").is_ok());
        let stale = server.expect_version("0.3.0").unwrap_err();
        assert!(stale.contains("cargo xtask fetch"), "{stale}");
        server.stop(STOP_WITHIN).unwrap();
    }
}
