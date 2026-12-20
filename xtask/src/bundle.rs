//! `bundle`: what a release ships (ADR-0003), into `dist/`:
//!
//! - the desktop installer: the desktop build of the app, with the pinned core as its sidecar;
//! - the server bundle: the pinned core's server and the browser build, which it serves.
//!
//! `bundle --server` makes the server bundle alone, without `tauri build`.

use std::path::{Path, PathBuf};

use crate::exec;
use crate::fetch;

/// The server bundle's program, beside the browser build's folder, `web/`.
pub const SERVER: &str = "tetera2-server.exe";

/// What to make.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Deliverables {
    /// The desktop installer and the server bundle.
    Both,
    /// The server bundle alone.
    Server,
}

/// Builds the deliverables from the pinned core.
pub fn run(root: &Path, deliverables: Deliverables) -> Result<(), String> {
    let pins = fetch::read_pins(root)?;
    let core = pins.get("core").ok_or("pins.toml has no `core`")?;
    if !core.released() {
        return Err("the core is unreleased, so there is no sidecar to bundle: \
                    `cargo xtask pin core <version>` first"
            .into());
    }
    let server = fetch::installed(root, "core");
    if !server.is_file() {
        return Err(format!(
            "{} is missing: `cargo xtask fetch` first",
            server.display()
        ));
    }
    let version = app_version(root)?;
    let dist = root.join("dist");
    let _ = std::fs::remove_dir_all(&dist);
    std::fs::create_dir_all(&dist).map_err(|e| e.to_string())?;

    if deliverables == Deliverables::Both {
        exec::run(
            exec::npm()
                .current_dir(root.join("web"))
                .args(["run", "build"]),
            "web: build, browser and desktop",
        )?;
        installer(root, &dist)?;
    } else {
        build_browser(root)?;
    }

    let name = format!("tetera2-server-bundle-{version}");
    let folder = dist.join(&name);
    lay_out_server(root, &server, &folder)?;
    exec::run(
        exec::tar()
            .current_dir(&dist)
            .args(["-a", "-c", "-f"])
            .arg(format!("{name}.zip"))
            .arg(&name),
        "the server bundle",
    )?;
    std::fs::remove_dir_all(&folder).map_err(|e| e.to_string())?;
    println!("==> {}", dist.display());
    Ok(())
}

/// Builds the desktop installer from the desktop build, and copies it into `dist`.
fn installer(root: &Path, dist: &Path) -> Result<(), String> {
    exec::run(
        exec::tauri(root)?.current_dir(root.join("desktop")).args([
            "build",
            "--config",
            "tauri.release.conf.json",
        ]),
        "the desktop installer (tauri build)",
    )?;
    // Cargo's target folder: `target/`, or another that `ci` and `release` name.
    let target = std::env::var_os("CARGO_TARGET_DIR")
        .map(PathBuf::from)
        .unwrap_or_else(|| root.join("target"));
    let nsis = target.join("release").join("bundle").join("nsis");
    for entry in std::fs::read_dir(&nsis).map_err(|e| format!("{}: {e}", nsis.display()))? {
        let path = entry.map_err(|e| e.to_string())?.path();
        if path.extension().is_some_and(|e| e == "exe") {
            let name = path.file_name().ok_or("an installer without a name")?;
            std::fs::copy(&path, dist.join(name)).map_err(|e| e.to_string())?;
        }
    }
    Ok(())
}

/// Builds the browser build, into `web/dist/browser/`.
pub fn build_browser(root: &Path) -> Result<(), String> {
    exec::run(
        exec::npm()
            .current_dir(root.join("web"))
            .args(["run", "build:browser"]),
        "web: the browser build",
    )
}

/// Lays the server bundle out in `folder`, as a user unpacks it (ADR-0003): the core's
/// `server`, as [`SERVER`], and the browser build, already built, in `web/`, which the server
/// serves with `--web-root web`.
pub fn lay_out_server(root: &Path, server: &Path, folder: &Path) -> Result<(), String> {
    let web = root.join("web").join("dist").join("browser");
    if !web.join("index.html").is_file() {
        return Err(format!(
            "{} has no index.html: the browser build isn't built",
            web.display()
        ));
    }
    copy_dir(&web, &folder.join("web"))?;
    std::fs::copy(server, folder.join(SERVER))
        .map_err(|e| format!("{} into the server bundle: {e}", server.display()))?;
    Ok(())
}

/// The app's version: the workspace's.
pub fn app_version(root: &Path) -> Result<String, String> {
    let text = std::fs::read_to_string(root.join("Cargo.toml")).map_err(|e| e.to_string())?;
    let manifest: toml::Table = toml::from_str(&text).map_err(|e| format!("Cargo.toml: {e}"))?;
    manifest
        .get("workspace")
        .and_then(|w| w.get("package"))
        .and_then(|p| p.get("version"))
        .and_then(|v| v.as_str())
        .map(ToOwned::to_owned)
        .ok_or_else(|| "Cargo.toml has no workspace.package.version".into())
}

fn copy_dir(from: &Path, to: &Path) -> Result<(), String> {
    std::fs::create_dir_all(to).map_err(|e| format!("{}: {e}", to.display()))?;
    for entry in std::fs::read_dir(from).map_err(|e| format!("{}: {e}", from.display()))? {
        let entry = entry.map_err(|e| e.to_string())?;
        let target = to.join(entry.file_name());
        if entry.file_type().map_err(|e| e.to_string())?.is_dir() {
            copy_dir(&entry.path(), &target)?;
        } else {
            std::fs::copy(entry.path(), &target).map_err(|e| e.to_string())?;
        }
    }
    Ok(())
}
