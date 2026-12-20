//! Running other programs: cargo, npm, Tauri's CLI, curl and tar.

use std::path::{Path, PathBuf};
use std::process::{Child, Command};

/// npm as Windows names it: a `.cmd` script, which `Command` runs only by its full name.
pub fn npm() -> Command {
    Command::new(if cfg!(windows) { "npm.cmd" } else { "npm" })
}

/// Tauri's CLI, from the web app's packages, where `package-lock.json` pins it.
pub fn tauri(root: &Path) -> Result<Command, String> {
    let name = if cfg!(windows) { "tauri.cmd" } else { "tauri" };
    let cli = root
        .join("web")
        .join("node_modules")
        .join(".bin")
        .join(name);
    if cli.is_file() {
        Ok(Command::new(cli))
    } else {
        Err("Tauri's CLI isn't installed: run `npm ci` in web/".into())
    }
}

/// Windows' own tar, which reads and writes zip files. Git Bash's GNU tar, first on its PATH,
/// does neither.
pub fn tar() -> Command {
    if cfg!(windows) {
        let system = std::env::var("SystemRoot").unwrap_or_else(|_| r"C:\Windows".into());
        Command::new(PathBuf::from(system).join("System32").join("tar.exe"))
    } else {
        Command::new("tar")
    }
}

/// Cargo's target folder: `target/`, or another that `ci` and `release` name.
pub fn target_dir(root: &Path) -> PathBuf {
    std::env::var_os("CARGO_TARGET_DIR")
        .map(PathBuf::from)
        .unwrap_or_else(|| root.join("target"))
}

/// Runs a program to its end, saying what it is first, and fails if it fails.
pub fn run(command: &mut Command, what: &str) -> Result<(), String> {
    println!("==> {what}");
    let status = command
        .status()
        .map_err(|e| format!("{what}: couldn't start {:?}: {e}", command.get_program()))?;
    if status.success() {
        Ok(())
    } else {
        Err(format!("{what}: {status}"))
    }
}

/// Stops a program and everything it started: on Windows, `npm run` starts a shell that starts
/// node, and killing npm alone would leave node running.
pub fn kill_tree(child: &mut Child) {
    if cfg!(windows) {
        let _ = Command::new("taskkill")
            .args(["/T", "/F", "/PID", &child.id().to_string()])
            .output();
    }
    let _ = child.kill();
    let _ = child.wait();
}
