//! `dev`: the desktop app in development, with Vite's dev server, against a core.
//!
//! The core comes from, in order:
//! - `--core <path>`: a checkout of tetera2-core, built here;
//! - the pinned release's sidecar in `desktop/binaries/`, after `cargo xtask fetch`;
//! - otherwise none: the app starts and says it can't reach a core.

use std::path::{Path, PathBuf};
use std::process::Command;

use crate::exec;
use crate::fetch;

/// Runs the desktop app until its window closes.
pub fn run(root: &Path, core: Option<PathBuf>) -> Result<(), String> {
    let core_bin = match core {
        Some(checkout) => Some(build_core(&checkout)?),
        None => {
            let pinned = fetch::installed(root, "core");
            pinned.is_file().then_some(pinned)
        }
    };
    if core_bin.is_none() {
        println!("==> no core: the app will start without one (`cargo xtask dev --core <path>`)");
    }

    println!("==> Vite's dev server, for the desktop build");
    let mut vite = exec::npm()
        .current_dir(root.join("web"))
        .args(["run", "dev:desktop"])
        .spawn()
        .map_err(|e| format!("couldn't start Vite: {e}"))?;

    let mut tauri = exec::tauri(root)?;
    tauri.current_dir(root.join("desktop")).arg("dev");
    if let Some(bin) = &core_bin {
        tauri.env("TETERA2_CORE_BIN", bin);
    }
    let result = exec::run(&mut tauri, "the desktop app (tauri dev)");
    exec::kill_tree(&mut vite);
    result
}

/// Builds the server from a checkout of tetera2-core, with that checkout's own toolchain.
fn build_core(checkout: &Path) -> Result<PathBuf, String> {
    let manifest = checkout.join("Cargo.toml");
    if !manifest.is_file() {
        return Err(format!("{} isn't a Cargo workspace", checkout.display()));
    }
    exec::run(
        Command::new("cargo")
            .args(["build", "--bin", "tetera2-server", "--manifest-path"])
            .arg(&manifest)
            // rustup names this workspace's toolchain to the programs it starts; the checkout
            // has a toolchain file of its own.
            .env_remove("RUSTUP_TOOLCHAIN"),
        "build tetera2-server from the checkout",
    )?;
    let bin = checkout
        .join("target")
        .join("debug")
        .join("tetera2-server.exe");
    if bin.is_file() {
        Ok(bin)
    } else {
        Err(format!("the build made no {}", bin.display()))
    }
}
