//! `fetch` and `pin`: the pinned releases, downloaded and checked (ADR-0003).
//!
//! - the core's server goes to `desktop/binaries/`, named as Tauri names a sidecar, and its
//!   contracts to `contracts/core/`, from which `pin` generates the web app's client;
//! - the devices' simulator goes to `target/xtask/devices/`, for the end-to-end tests.

use std::path::{Path, PathBuf};
use std::process::Command;

use crate::exec;
use crate::pins::{self, Asset, Pin};

/// Downloads every pinned release, or only `only`'s.
pub fn fetch(root: &Path, only: Option<&str>) -> Result<(), String> {
    let pins = read_pins(root)?;
    for (name, pin) in &pins {
        if only.is_some_and(|only| only != name) {
            continue;
        }
        if !pin.released() {
            println!("==> {name}: {}, nothing to fetch", pins::UNRELEASED);
            continue;
        }
        fetch_one(root, name, pin)?;
    }
    Ok(())
}

/// Pins `name` to `version` in `pins.toml`, then fetches it. A core's contract makes the web
/// app's client, so a core's pin generates it again.
pub fn pin(root: &Path, name: &str, version: &str) -> Result<(), String> {
    let path = root.join("pins.toml");
    let text = std::fs::read_to_string(&path).map_err(|e| format!("pins.toml: {e}"))?;
    let text = pins::set_version(&text, name, version)?;
    std::fs::write(&path, text).map_err(|e| format!("pins.toml: {e}"))?;
    println!("==> pinned {name} to {version}");
    fetch(root, Some(name))?;
    if name == "core" {
        generate_client(root)?;
    }
    Ok(())
}

/// Generates the web app's client from the contract in `contracts/core/` (T1.4).
fn generate_client(root: &Path) -> Result<(), String> {
    let web = root.join("web");
    if !web.join("node_modules").is_dir() {
        return Err(
            "the core's contract is fetched, but the web app's client isn't generated from it: \
             web/'s packages aren't installed; run `npm ci` in web/, then `npm run generate`"
                .into(),
        );
    }
    exec::run(
        exec::npm().current_dir(&web).args(["run", "generate"]),
        "generate the web app's client from contracts/core/openapi.json",
    )
}

/// Reads `pins.toml`.
pub fn read_pins(root: &Path) -> Result<std::collections::BTreeMap<String, Pin>, String> {
    let text =
        std::fs::read_to_string(root.join("pins.toml")).map_err(|e| format!("pins.toml: {e}"))?;
    pins::parse(&text)
}

/// Where a pinned program is installed.
pub fn installed(root: &Path, name: &str) -> PathBuf {
    match name {
        "core" => root
            .join("desktop")
            .join("binaries")
            .join(format!("tetera2-server-{}.exe", pins::TRIPLE)),
        _ => root
            .join("target")
            .join("xtask")
            .join(name)
            .join("tetera2-simulator.exe"),
    }
}

fn fetch_one(root: &Path, name: &str, pin: &Pin) -> Result<(), String> {
    let work = root
        .join("target")
        .join("xtask")
        .join("fetch")
        .join(format!("{name}-{}", pin.version));
    let _ = std::fs::remove_dir_all(&work);
    std::fs::create_dir_all(&work).map_err(|e| format!("{}: {e}", work.display()))?;

    let sums = download(
        &work,
        &pins::url(&pin.repository, &pin.version, pins::SUMS),
        pins::SUMS,
    )?;
    let sums = pins::parse_sums(&std::fs::read_to_string(sums).map_err(|e| e.to_string())?)?;
    for asset in pins::assets(name, &pin.version) {
        let file = match &asset {
            Asset::Program { zip, .. } => zip,
            Asset::Contract(file) => file,
        };
        let path = download(&work, &pins::url(&pin.repository, &pin.version, file), file)?;
        let bytes = std::fs::read(&path).map_err(|e| format!("{file}: {e}"))?;
        let expected = sums
            .get(file)
            .ok_or_else(|| format!("{name} {}: {} doesn't list {file}", pin.version, pins::SUMS))?;
        if &pins::sha256(&bytes) != expected {
            return Err(format!(
                "{name} {}: {file}'s SHA-256 doesn't match",
                pin.version
            ));
        }
        install(root, name, &work, &asset, &path)?;
    }
    println!("==> {name} {}: fetched and checked", pin.version);
    Ok(())
}

fn download(work: &Path, url: &str, file: &str) -> Result<PathBuf, String> {
    let path = work.join(file);
    exec::run(
        Command::new("curl")
            .args([
                "--fail",
                "--silent",
                "--show-error",
                "--location",
                "--output",
            ])
            .arg(&path)
            .arg(url),
        &format!("download {url}"),
    )?;
    Ok(path)
}

fn install(root: &Path, name: &str, work: &Path, asset: &Asset, path: &Path) -> Result<(), String> {
    match asset {
        Asset::Program { exe, .. } => {
            let unpacked = work.join("unpacked");
            std::fs::create_dir_all(&unpacked).map_err(|e| e.to_string())?;
            exec::run(
                exec::tar().arg("-xf").arg(path).arg("-C").arg(&unpacked),
                "unpack",
            )?;
            let target = installed(root, name);
            copy(&unpacked.join(exe), &target)
        }
        Asset::Contract(file) if name == "core" => {
            copy(path, &root.join("contracts").join("core").join(file))
        }
        Asset::Contract(_) => Ok(()),
    }
}

fn copy(from: &Path, to: &Path) -> Result<(), String> {
    if let Some(parent) = to.parent() {
        std::fs::create_dir_all(parent).map_err(|e| format!("{}: {e}", parent.display()))?;
    }
    std::fs::copy(from, to)
        .map(|_| ())
        .map_err(|e| format!("copying {} to {}: {e}", from.display(), to.display()))
}
