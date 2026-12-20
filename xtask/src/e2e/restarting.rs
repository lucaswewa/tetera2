//! The specs' stand-in for a core that asks to be started again: `xtask --managed`, which the
//! desktop app runs as its sidecar in `cargo xtask e2e`. Core 0.2.0 reserves exit code 75 but
//! never exits with it, so the shell's restart (ADR-0004) is tested through this.
//!
//! - **It runs the pinned core,** `TETERA2_E2E_CORE`, as `--managed`, with this process's stdin,
//!   stdout and stderr: the core writes the ready line, and stops when the shell closes stdin.
//! - **A core that exits with 0** was asked to stop, and this exits with 0 too.
//! - **A core that ends any other way,** as a spec ends it, is answered with exit code 75: start
//!   me again. While the file `TETERA2_E2E_HOLD` names exists, that waits, up to 30 s, so that a
//!   spec can see the page while there's no core.

use std::path::Path;
use std::process::{Command, ExitCode};
use std::thread;
use std::time::{Duration, Instant};

/// The variable naming the pinned core's program.
pub const CORE: &str = "TETERA2_E2E_CORE";

/// The variable naming the file that holds back the request to be started again.
pub const HOLD: &str = "TETERA2_E2E_HOLD";

/// The exit code that asks the shell to start its sidecar again.
const RESTART: u8 = 75;

/// The longest the hold is waited for.
const HOLD_AT_MOST: Duration = Duration::from_secs(30);

/// How often the hold is looked at.
const POLL: Duration = Duration::from_millis(50);

/// `xtask --managed`: runs the core, and answers how it ended.
pub fn run() -> ExitCode {
    match serve() {
        Ok(code) => code,
        Err(why) => {
            eprintln!("xtask --managed: {why}");
            ExitCode::FAILURE
        }
    }
}

fn serve() -> Result<ExitCode, String> {
    let core = std::env::var_os(CORE)
        .filter(|core| !core.is_empty())
        .ok_or_else(|| {
            format!(
                "{CORE} isn't set: `xtask --managed` is the end-to-end specs' stand-in for a core, \
             which `cargo xtask e2e` gives the desktop app as its sidecar"
            )
        })?;
    let status = Command::new(&core)
        .arg("--managed")
        .status()
        .map_err(|e| format!("couldn't start {}: {e}", Path::new(&core).display()))?;
    if status.success() {
        return Ok(ExitCode::SUCCESS);
    }
    if let Some(hold) = std::env::var_os(HOLD) {
        let deadline = Instant::now() + HOLD_AT_MOST;
        while Path::new(&hold).exists() && Instant::now() < deadline {
            thread::sleep(POLL);
        }
    }
    eprintln!("xtask --managed: the core ended, {status}: asking to be started again");
    Ok(ExitCode::from(RESTART))
}
