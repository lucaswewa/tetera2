//! The core as the desktop app's sidecar (ADR-0004), by OScope's sidecar contract (its ADR-0015):
//!
//! - the shell starts `tetera2-server --managed`;
//! - the server writes one JSON line on stdout when it is ready, with its port and the path of
//!   its local token, and nothing else there (its logs go to stderr);
//! - the server stops when its stdin closes, so the shell holds stdin open for as long as it
//!   wants the server, and a shell that dies closes it too;
//! - exit code 75 asks the shell to start it again, which it does up to [`MAX_RESTARTS`] times
//!   in [`RESTART_WINDOW`]. Any other exit leaves the core stopped.

use std::collections::{HashMap, VecDeque};
use std::io::{BufRead, BufReader};
use std::path::{Path, PathBuf};
use std::process::{Child, ChildStdin, Command, Stdio};
use std::sync::mpsc;
use std::thread;
use std::time::{Duration, Instant};

use serde::{Deserialize, Serialize};

/// The server's name, without the target triple Tauri adds to a sidecar in `binaries/`.
pub const SERVER: &str = "tetera2-server";

/// How long the server has to say it is ready.
const READY_WITHIN: Duration = Duration::from_secs(30);

/// The exit code with which the server asks to be started again: `EX_TEMPFAIL` (ADR-0004).
pub const RESTART: i32 = 75;

/// The most restarts in [`RESTART_WINDOW`]. A core that asks for more is left stopped, so that
/// one that fails as it starts doesn't start again and again.
pub const MAX_RESTARTS: usize = 3;

/// The window [`MAX_RESTARTS`] counts restarts in.
pub const RESTART_WINDOW: Duration = Duration::from_secs(60);

/// Where the page finds the core: what `core_endpoint` gives it.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct Endpoint {
    /// The core's origin, such as `http://127.0.0.1:53647`.
    pub url: String,
    /// The bearer token the core takes from local clients, if it asks for one.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub token: Option<String>,
}

/// Where the core comes from, in the order they are looked for.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum Source {
    /// A core that is already running: `TETERA2_CORE_URL`, with `TETERA2_CORE_TOKEN` if it
    /// needs one.
    Running(Endpoint),
    /// A server binary to start: `TETERA2_CORE_BIN`, which `cargo xtask dev` sets, or the
    /// sidecar beside the app's executable.
    Binary(PathBuf),
}

/// Finds the core from the environment and the folder the app's executable is in.
pub fn find(env: &HashMap<String, String>, exe_dir: &Path) -> Option<Source> {
    if let Some(url) = env.get("TETERA2_CORE_URL").filter(|url| !url.is_empty()) {
        let token = env
            .get("TETERA2_CORE_TOKEN")
            .filter(|t| !t.is_empty())
            .cloned();
        let url = url.trim_end_matches('/').to_owned();
        return Some(Source::Running(Endpoint { url, token }));
    }
    if let Some(bin) = env.get("TETERA2_CORE_BIN").filter(|bin| !bin.is_empty()) {
        return Some(Source::Binary(PathBuf::from(bin)));
    }
    let beside = exe_dir.join(format!("{SERVER}{}", std::env::consts::EXE_SUFFIX));
    beside.is_file().then_some(Source::Binary(beside))
}

/// The line a managed server writes on stdout once it is ready.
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
    /// The absolute path of its local token, readable only by the account it runs as.
    pub token: PathBuf,
}

/// Reads the ready line, refusing anything that isn't one.
pub fn parse_ready(line: &str) -> Result<Ready, String> {
    let ready: Ready = serde_json::from_str(line.trim())
        .map_err(|e| format!("the server's first line isn't its ready line: {e}"))?;
    if !ready.ready {
        return Err("the server's ready line says it isn't ready".into());
    }
    if ready.port == 0 {
        return Err("the server's ready line gives port 0".into());
    }
    Ok(ready)
}

/// A server the shell started, stopped when this is dropped.
pub struct Sidecar {
    child: Child,
    /// Held open for as long as the shell wants the server: dropping it asks the server to stop.
    stdin: Option<ChildStdin>,
}

impl Sidecar {
    /// Starts the server and waits for its ready line, then reads its token.
    pub fn start(bin: &Path) -> Result<(Self, Endpoint), String> {
        let mut command = Command::new(bin);
        command
            .arg("--managed")
            .stdin(Stdio::piped())
            .stdout(Stdio::piped())
            .stderr(Stdio::inherit());
        hide_console(&mut command);
        let mut child = command
            .spawn()
            .map_err(|e| format!("couldn't start {}: {e}", bin.display()))?;
        let stdin = child.stdin.take();
        let stdout = child
            .stdout
            .take()
            .ok_or("the server's stdout wasn't piped")?;

        let (tx, rx) = mpsc::channel();
        thread::spawn(move || {
            let mut first = String::new();
            let read = BufReader::new(stdout).read_line(&mut first);
            let _ = tx.send(read.map(|_| first));
        });
        let mut sidecar = Self { child, stdin };
        let line = match rx.recv_timeout(READY_WITHIN) {
            Ok(Ok(line)) if !line.is_empty() => line,
            Ok(Ok(_)) => return Err(sidecar.ended("before its ready line")),
            Ok(Err(e)) => return Err(format!("couldn't read the server's stdout: {e}")),
            Err(_) => return Err(format!("the server wasn't ready within {READY_WITHIN:?}")),
        };
        let ready = parse_ready(&line)?;
        let token = std::fs::read_to_string(&ready.token).map_err(|e| {
            format!(
                "couldn't read the core's token, {}: {e}",
                ready.token.display()
            )
        })?;
        let endpoint = Endpoint {
            url: format!("http://127.0.0.1:{}", ready.port),
            token: Some(token.trim().to_owned()),
        };
        Ok((sidecar, endpoint))
    }

    /// The server's exit code, once it has exited; `Err` if that can't be found out.
    pub fn exited(&mut self) -> Result<Option<Option<i32>>, String> {
        self.child
            .try_wait()
            .map(|status| status.map(|s| s.code()))
            .map_err(|e| format!("couldn't find out whether the core is running: {e}"))
    }

    /// Says how the server ended, for an error.
    fn ended(&mut self, when: &str) -> String {
        match self.child.wait() {
            Ok(status) => format!("the server exited {when}: {status}"),
            Err(e) => format!("the server ended {when}, and waiting for it failed: {e}"),
        }
    }
}

impl Drop for Sidecar {
    fn drop(&mut self) {
        // Closing stdin asks the server to stop as it does on Ctrl-C; one that doesn't is killed.
        drop(self.stdin.take());
        for _ in 0..50 {
            if matches!(self.child.try_wait(), Ok(Some(_))) {
                return;
            }
            thread::sleep(Duration::from_millis(100));
        }
        let _ = self.child.kill();
        let _ = self.child.wait();
    }
}

/// What the shell does once its sidecar has exited.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum Next {
    /// Start it again, saying so.
    Restart(String),
    /// Leave it stopped: why, as `core_endpoint` tells the page.
    Stop(String),
}

/// The restarts the shell made in the last [`RESTART_WINDOW`].
#[derive(Debug, Default)]
pub struct Restarts {
    recent: VecDeque<Instant>,
}

impl Restarts {
    /// What to do about a sidecar that exited at `now` with `code`: start it again if it asked
    /// to, and hasn't been started again [`MAX_RESTARTS`] times in the last [`RESTART_WINDOW`].
    pub fn after_exit(&mut self, code: Option<i32>, now: Instant) -> Next {
        if code != Some(RESTART) {
            return Next::Stop(match code {
                Some(code) => format!("the core stopped, with exit code {code}"),
                None => "the core stopped, with no exit code".into(),
            });
        }
        while self
            .recent
            .front()
            .is_some_and(|&then| now.duration_since(then) >= RESTART_WINDOW)
        {
            self.recent.pop_front();
        }
        if self.recent.len() >= MAX_RESTARTS {
            return Next::Stop(format!(
                "the core asked to be started again, but it was started again {MAX_RESTARTS} \
                 times in the last {} s, so it's left stopped",
                RESTART_WINDOW.as_secs()
            ));
        }
        self.recent.push_back(now);
        Next::Restart(format!(
            "the core asked to be started again, with exit code {RESTART}: restart {} of at most \
             {MAX_RESTARTS} in {} s",
            self.recent.len(),
            RESTART_WINDOW.as_secs()
        ))
    }
}

/// A sidecar started from a windowed app would open a console window of its own.
#[cfg(windows)]
fn hide_console(command: &mut Command) {
    use std::os::windows::process::CommandExt;
    const CREATE_NO_WINDOW: u32 = 0x0800_0000;
    command.creation_flags(CREATE_NO_WINDOW);
}

#[cfg(not(windows))]
fn hide_console(_command: &mut Command) {}

#[cfg(test)]
mod tests {
    use super::*;

    fn env(pairs: &[(&str, &str)]) -> HashMap<String, String> {
        pairs
            .iter()
            .map(|(k, v)| ((*k).to_owned(), (*v).to_owned()))
            .collect()
    }

    #[test]
    fn a_running_core_comes_first() {
        let found = find(
            &env(&[
                ("TETERA2_CORE_URL", "http://127.0.0.1:5000/"),
                ("TETERA2_CORE_TOKEN", "abc"),
                ("TETERA2_CORE_BIN", "C:/core/tetera2-server.exe"),
            ]),
            Path::new("C:/nowhere"),
        );
        let endpoint = Endpoint {
            url: "http://127.0.0.1:5000".into(),
            token: Some("abc".into()),
        };
        assert_eq!(found, Some(Source::Running(endpoint)));
    }

    #[test]
    fn a_binary_comes_next() {
        let found = find(
            &env(&[("TETERA2_CORE_BIN", "C:/core/s.exe")]),
            Path::new("C:/nowhere"),
        );
        assert_eq!(found, Some(Source::Binary(PathBuf::from("C:/core/s.exe"))));
    }

    #[test]
    fn empty_variables_count_as_unset() {
        let found = find(
            &env(&[("TETERA2_CORE_URL", ""), ("TETERA2_CORE_BIN", "")]),
            Path::new("C:/nowhere"),
        );
        assert_eq!(found, None);
    }

    #[test]
    fn the_sidecar_beside_the_app_comes_last() {
        let dir = std::env::temp_dir().join(format!("tetera2-sidecar-test-{}", std::process::id()));
        std::fs::create_dir_all(&dir).unwrap();
        assert_eq!(find(&env(&[]), &dir), None);
        let bin = dir.join(format!("{SERVER}{}", std::env::consts::EXE_SUFFIX));
        std::fs::write(&bin, b"").unwrap();
        assert_eq!(find(&env(&[]), &dir), Some(Source::Binary(bin)));
        std::fs::remove_dir_all(&dir).unwrap();
    }

    #[test]
    fn a_ready_line_is_read() {
        let line = r#"{"ready": true, "version": "0.1.0", "port": 53647, "pid": 14316,
            "token": "C:\\data\\run\\local.token", "shm": null}"#;
        let ready = parse_ready(&line.replace('\n', " ")).unwrap();
        assert_eq!(ready.port, 53647);
        assert_eq!(ready.token, PathBuf::from(r"C:\data\run\local.token"));
    }

    #[test]
    fn an_exit_other_than_75_leaves_the_core_stopped() {
        let now = Instant::now();
        let mut restarts = Restarts::default();
        assert_eq!(
            restarts.after_exit(Some(1), now),
            Next::Stop("the core stopped, with exit code 1".into())
        );
        assert!(matches!(restarts.after_exit(Some(0), now), Next::Stop(_)));
        assert!(matches!(restarts.after_exit(None, now), Next::Stop(_)));
    }

    #[test]
    fn exit_code_75_starts_the_core_again_three_times_a_minute() {
        let start = Instant::now();
        let at = |secs: u64| start + Duration::from_secs(secs);
        let mut restarts = Restarts::default();
        for secs in [0, 10, 20] {
            assert!(
                matches!(
                    restarts.after_exit(Some(RESTART), at(secs)),
                    Next::Restart(_)
                ),
                "the restart at {secs} s"
            );
        }
        let Next::Stop(why) = restarts.after_exit(Some(RESTART), at(30)) else {
            panic!("a fourth restart within a minute");
        };
        assert!(
            why.contains("started again 3 times in the last 60 s"),
            "{why}"
        );
        // A minute after the first, one more is allowed; then the window is full again.
        assert!(matches!(
            restarts.after_exit(Some(RESTART), at(60)),
            Next::Restart(_)
        ));
        assert!(matches!(
            restarts.after_exit(Some(RESTART), at(61)),
            Next::Stop(_)
        ));
    }

    #[test]
    fn anything_else_is_refused() {
        assert!(parse_ready("listening on 127.0.0.1:5000").is_err());
        assert!(
            parse_ready(
                r#"{"ready": false, "version": "0.1.0", "port": 1, "pid": 1, "token": "t"}"#
            )
            .is_err()
        );
        assert!(
            parse_ready(
                r#"{"ready": true, "version": "0.1.0", "port": 0, "pid": 1, "token": "t"}"#
            )
            .is_err()
        );
    }
}
