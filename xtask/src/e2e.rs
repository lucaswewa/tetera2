//! `e2e`: the end-to-end specs, against the pinned core and simulator (ADR-0003, decision 8).
//!
//! Each run has a temporary folder of its own, removed after it. There:
//! - **the server bundle** is laid out, as a user unpacks it: the pinned core's server, and the
//!   working tree's browser build in `web/`;
//! - **the core** runs from it, as a user runs it: `--listen 127.0.0.1:0 --web-root web`, with
//!   its data root in the folder. It asks for no token, and once it listens it writes where on
//!   stdout. It stops only on Ctrl-C or Ctrl-Break, which xtask can't send without unsafe code,
//!   so after the specs it's ended, once it's checked that it's still running;
//! - **the simulator** runs as the desktop app runs the core, by the ready-line contract
//!   (ADR-0004): `--managed`, on a port of its own choosing, with its token in the folder. Once
//!   ready it writes one JSON line on stdout, and it stops when its stdin closes;
//! - **the desktop app** runs with WebView2's debugging port, and the pinned core as its
//!   sidecar, through a stand-in that asks to be started again when the core ends
//!   ([`desktop`], [`restarting`]). After the specs its window is closed, and its sidecar must
//!   stop.
//!
//! The specs load the browser build from the core, at `TETERA2_CORE_URL`; reach the desktop
//! app's window at `TETERA2_DESKTOP_CDP`, its sidecar's tokens in `TETERA2_DESKTOP_TOKENS`, and
//! its stand-in's hold at `TETERA2_E2E_HOLD`; and reach the simulator at
//! `TETERA2_SIMULATOR_URL`.

mod desktop;
pub mod restarting;

use std::io::{BufRead, BufReader};
use std::path::{Path, PathBuf};
use std::process::{Child, ChildStdin, Command, ExitStatus, Stdio};
use std::sync::mpsc::{self, RecvTimeoutError};
use std::thread;
use std::time::{Duration, Instant};

use serde::Deserialize;

use crate::bundle;
use crate::exec;
use crate::fetch;
use desktop::DesktopApp;

/// How long a server has to write its ready line: the time the desktop app gives the core.
const READY_WITHIN: Duration = Duration::from_secs(30);

/// How long a managed server has to stop once its stdin closes, and the desktop app once its
/// window is closed. After that, it's killed.
const STOP_WITHIN: Duration = Duration::from_secs(10);

/// Starts the pinned core and simulator and the desktop app, runs the specs against them, then
/// stops all three.
pub fn run(root: &Path) -> Result<(), String> {
    let (core_version, core_bin) = pinned(root, "core")?;
    let (simulator_version, simulator_bin) = pinned(root, "devices")?;
    let folder = Folder::new()?;

    exec::run(
        exec::npm()
            .current_dir(root.join("web"))
            .args(["run", "build"]),
        "web: build, browser and desktop",
    )?;
    let desktop_exe = desktop::build(root)?;
    let unpacked = folder.path.join("server-bundle");
    bundle::lay_out_server(root, &core_bin, &unpacked)?;
    let mut core = Command::new(unpacked.join(bundle::SERVER));
    core.current_dir(&unpacked)
        .args([
            "--listen",
            "127.0.0.1:0",
            "--web-root",
            "web",
            "--data-root",
        ])
        .arg(folder.path.join("core-data"));
    let core = Server::start("core", core, Contract::Listen, READY_WITHIN)?;
    core.expect_version(&core_version)?;

    let mut simulator = Command::new(simulator_bin);
    simulator
        .arg("--managed")
        .arg("--token-dir")
        .arg(folder.path.join("simulator-tokens"));
    let simulator = Server::start("simulator", simulator, Contract::Managed, READY_WITHIN)?;
    simulator.expect_version(&simulator_version)?;

    let app = DesktopApp::start(
        &desktop_exe,
        &core_bin,
        &folder.path.join("desktop"),
        READY_WITHIN,
    )?;

    let mut specs = exec::npm();
    specs
        .current_dir(root.join("web"))
        .args(["run", "e2e"])
        .env("TETERA2_CORE_URL", &core.started.url)
        .env("TETERA2_DESKTOP_CDP", &app.cdp)
        .env("TETERA2_DESKTOP_TOKENS", &app.tokens)
        .env(restarting::HOLD, &app.hold)
        .env("TETERA2_SIMULATOR_URL", &simulator.started.url);
    let specs = exec::run(&mut specs, "the end-to-end specs");

    let stopped = [
        app.close(STOP_WITHIN),
        core.stop(STOP_WITHIN),
        simulator.stop(STOP_WITHIN),
    ];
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

/// How a server says it's ready, and how it's stopped.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Contract {
    /// `--managed` (ADR-0004): a JSON ready line, [`Ready`]; it stops when its stdin closes.
    Managed,
    /// The core's `--listen`: a line saying where it serves, [`parse_listening`]. It stops
    /// only on Ctrl-C or Ctrl-Break, so it's ended.
    Listen,
}

/// What a server's ready line says, whichever its contract.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Started {
    /// The server's version.
    pub version: String,
    /// Where it answers, without a trailing `/`: `http://127.0.0.1:53647`.
    pub url: String,
}

impl Contract {
    /// Reads the first line a server writes on stdout.
    fn parse(self, line: &str) -> Result<Started, String> {
        match self {
            Contract::Managed => parse_ready(line).map(|ready| Started {
                version: ready.version,
                url: format!("http://127.0.0.1:{}", ready.port),
            }),
            Contract::Listen => parse_listening(line),
        }
    }
}

/// Reads the line the core writes once it listens with `--listen`:
/// `tetera2-server 0.2.0 serving on http://127.0.0.1:53647/`.
pub fn parse_listening(line: &str) -> Result<Started, String> {
    let refused = || format!("the first line doesn't say where the core serves: {line:?}");
    let (version, url) = line
        .trim()
        .strip_prefix("tetera2-server ")
        .and_then(|rest| rest.split_once(" serving on "))
        .ok_or_else(refused)?;
    let url = url.trim_end_matches('/');
    let port = url
        .strip_prefix("http://")
        .and_then(|address| address.rsplit_once(':'))
        .and_then(|(_, port)| port.parse::<u16>().ok())
        .ok_or_else(refused)?;
    if port == 0 {
        return Err(format!("the core says it serves on port 0: {line:?}"));
    }
    Ok(Started {
        version: version.to_owned(),
        url: url.to_owned(),
    })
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

/// A server, started once its ready line says so. If it's dropped while still running, it's
/// killed.
pub struct Server {
    name: String,
    contract: Contract,
    process: Process,
    pub started: Started,
}

impl Server {
    /// Starts `command` and waits up to `within` for its ready line, as `contract` has it. A
    /// server that writes none in time is killed.
    pub fn start(
        name: &str,
        mut command: Command,
        contract: Contract,
        within: Duration,
    ) -> Result<Self, String> {
        command
            .stdin(match contract {
                Contract::Managed => Stdio::piped(),
                Contract::Listen => Stdio::null(),
            })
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
        let started = contract
            .parse(&line)
            .map_err(|e| format!("the {name}: {e}"))?;
        Ok(Self {
            name: name.into(),
            contract,
            process,
            started,
        })
    }

    /// Fails if the server isn't the pinned release: an older fetch is still installed.
    pub fn expect_version(&self, pinned: &str) -> Result<(), String> {
        if self.started.version == pinned {
            Ok(())
        } else {
            Err(format!(
                "the {} is {}, but {pinned} is pinned: `cargo xtask fetch`",
                self.name, self.started.version
            ))
        }
    }

    /// Stops the server. Fails if it stopped by itself first.
    ///
    /// - Managed, its stdin is closed, which asks it to stop, and it has `within` to exit with
    ///   code 0.
    /// - Listening, it's ended at once.
    pub fn stop(mut self, within: Duration) -> Result<(), String> {
        if let Some(status) = self.process.child.try_wait().map_err(|e| e.to_string())? {
            return Err(format!("the {} stopped by itself: {status}", self.name));
        }
        if self.contract == Contract::Listen {
            let _ = self.process.child.kill();
            self.process.child.wait().map_err(|e| e.to_string())?;
            println!(
                "==> the {} was ended: it was still running, and `--listen` stops only on \
                 Ctrl-C or Ctrl-Break",
                self.name
            );
            return Ok(());
        }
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
    /// Removes the folder, waiting while it's still in use: WebView2's processes outlive the
    /// desktop app by a moment.
    fn drop(&mut self) {
        let deadline = Instant::now() + STOP_WITHIN;
        while let Err(e) = std::fs::remove_dir_all(&self.path) {
            if !self.path.exists() {
                return;
            }
            if Instant::now() >= deadline {
                println!("==> couldn't remove {}: {e}", self.path.display());
                return;
            }
            thread::sleep(Duration::from_millis(100));
        }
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

    const LISTENING: &str = "tetera2-server 0.2.0 serving on http://127.0.0.1:53648/";

    #[test]
    fn the_cores_listening_line_is_read() {
        let started = parse_listening(LISTENING).unwrap();
        assert_eq!(started.version, "0.2.0");
        assert_eq!(started.url, "http://127.0.0.1:53648");
    }

    #[test]
    fn anything_but_a_listening_line_is_refused() {
        assert!(parse_listening(READY).is_err());
        assert!(parse_listening("tetera2-server 0.2.0").is_err());
        assert!(parse_listening(&LISTENING.replace("http", "https")).is_err());
        assert!(parse_listening(&LISTENING.replace("53648", "0")).is_err());
        assert!(parse_listening(&LISTENING.replace(":53648", "")).is_err());
    }

    #[test]
    fn a_server_that_writes_no_ready_line_fails_within_its_time_limit() {
        let started = Instant::now();
        let silent = powershell("Start-Sleep -Seconds 120");
        let Err(why) = Server::start("silent", silent, Contract::Managed, Duration::from_secs(3))
        else {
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
        let quitter = powershell("exit 3");
        let Err(why) = Server::start("quitter", quitter, Contract::Managed, READY_WITHIN) else {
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
        let server = Server::start(
            "stand-in",
            powershell(&script),
            Contract::Managed,
            READY_WITHIN,
        )
        .unwrap();
        assert_eq!(server.started.url, "http://127.0.0.1:53647");
        assert!(server.expect_version("0.2.0").is_ok());
        let stale = server.expect_version("0.3.0").unwrap_err();
        assert!(stale.contains("cargo xtask fetch"), "{stale}");
        server.stop(STOP_WITHIN).unwrap();
    }

    /// A stand-in for the core with `--listen`: it writes where it serves, then runs `then`.
    fn listening(then: &str) -> Command {
        powershell(&format!(
            "[Console]::Out.WriteLine('{LISTENING}'); [Console]::Out.Flush(); {then}"
        ))
    }

    #[test]
    fn a_listening_server_is_ended_after_the_specs() {
        let server = Server::start(
            "stand-in",
            listening("Start-Sleep -Seconds 120"),
            Contract::Listen,
            READY_WITHIN,
        )
        .unwrap();
        assert_eq!(server.started.url, "http://127.0.0.1:53648");
        let started = Instant::now();
        server.stop(STOP_WITHIN).unwrap();
        assert!(
            started.elapsed() < STOP_WITHIN,
            "it took {:?}",
            started.elapsed()
        );
    }

    #[test]
    fn a_server_that_stopped_during_the_specs_fails_the_run() {
        let mut server = Server::start(
            "stand-in",
            listening("exit 4"),
            Contract::Listen,
            READY_WITHIN,
        )
        .unwrap();
        wait_for_exit(&mut server.process.child, STOP_WITHIN)
            .unwrap()
            .expect("the stand-in exits by itself");
        let why = server.stop(STOP_WITHIN).unwrap_err();
        assert!(why.contains("stopped by itself"), "{why}");
        assert!(why.contains('4'), "{why}");
    }
}
