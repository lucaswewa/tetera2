//! The gate: every check, in the order a failure is cheapest to find (ADR-0006). `cargo xtask
//! gate` runs it on the working tree; `cargo xtask ci` runs it on a fresh clone of a commit.

use std::path::Path;
use std::process::Command;

use crate::exec;
use crate::steps::{self, Step};

/// The workspace's own packages: the only ones in `Cargo.lock` without a source.
const MEMBERS: [&str; 2] = ["tetera2-desktop", "xtask"];

/// The step that builds the web app, which the browser build's check needs.
const BUILD: &str = "web: build, browser and desktop";

/// The web app's client, which `npm run generate` makes from the core's contract (T1.4).
const CLIENT: &str = "src/api/generated/core.ts";

/// The end-to-end specs' step: `cargo xtask e2e`, which needs the pinned releases fetched.
pub const E2E: &str = "web: end-to-end specs";

/// The gate's steps for the repository at `root`, with Playwright's specs if `e2e`. Each web
/// step's name starts with `web:`.
pub fn checks(root: &Path, e2e: bool) -> Vec<Step> {
    let web = root.join("web");
    let cargo = |args: &[&str]| {
        let mut command = Command::new("cargo");
        command.current_dir(root).args(args);
        command
    };
    let npm = |script: &str| {
        let mut command = exec::npm();
        command.current_dir(&web).args(["run", script]);
        command
    };
    let lock_root = root.to_owned();
    let client_web = web.clone();
    let browser_build = web.join("dist").join("browser");

    let mut steps = vec![
        Step::check("lockfiles: nothing from a local checkout", move || {
            check_lockfiles(&lock_root)
        }),
        Step::run("cargo fmt", cargo(&["fmt", "--all", "--check"])),
        Step::run(
            "cargo clippy",
            cargo(&[
                "clippy",
                "--workspace",
                "--all-targets",
                "--locked",
                "--",
                "-D",
                "warnings",
            ]),
        ),
        Step::run("cargo test", cargo(&["test", "--workspace", "--locked"])),
        // Errors only: the duplicate versions it warns of are Tauri's, and noise here.
        Step::run(
            "cargo deny: licences, advisories, sources",
            cargo(&["deny", "--locked", "--log-level", "error", "check"]),
        ),
        Step::check(
            "web: the generated client matches contracts/core/",
            move || check_client(&client_web),
        ),
        Step::run("web: lint", npm("lint")),
        Step::run("web: typecheck", npm("typecheck")),
        Step::run("web: unit tests", npm("test")),
        Step::run(BUILD, npm("build")),
        Step::check("web: the browser build holds no Tauri code", move || {
            check_browser_build(&browser_build)
        })
        .needing(BUILD),
    ];
    if e2e {
        // This xtask's own `e2e`, which starts the pinned core and simulator around the specs.
        steps.push(match std::env::current_exe() {
            Ok(me) => {
                let mut specs = Command::new(me);
                specs.current_dir(root).arg("e2e");
                Step::run(E2E, specs)
            }
            Err(e) => Step::check(E2E, move || Err(format!("xtask's own path: {e}"))),
        });
    }
    steps
}

/// Runs the gate on the working tree, stopping at the first failure.
pub fn run(root: &Path, e2e: bool) -> Result<(), String> {
    steps::on_terminal(checks(root, e2e))?;
    println!("==> the gate passed");
    Ok(())
}

/// Refuses lockfiles that point outside the repository: a `[patch]` or `file:` dependency left
/// from working on two repositories at once (ADR-0003).
fn check_lockfiles(root: &Path) -> Result<(), String> {
    let cargo =
        std::fs::read_to_string(root.join("Cargo.lock")).map_err(|e| format!("Cargo.lock: {e}"))?;
    let local = local_cargo_packages(&cargo);
    if !local.is_empty() {
        return Err(format!(
            "Cargo.lock has packages from a local folder, through a [patch]: {}",
            local.join(", ")
        ));
    }
    let npm = std::fs::read_to_string(root.join("web").join("package-lock.json"))
        .map_err(|e| format!("web/package-lock.json: {e}"))?;
    if let Some(line) = local_npm_package(&npm) {
        return Err(format!(
            "web/package-lock.json has a package from a local folder: {line}"
        ));
    }
    Ok(())
}

/// The packages of a `Cargo.lock` without a source that aren't the workspace's own.
fn local_cargo_packages(lock: &str) -> Vec<String> {
    lock.split("[[package]]")
        .skip(1)
        .filter(|package| {
            !package
                .lines()
                .any(|l| l.trim_start().starts_with("source = "))
        })
        .filter_map(|package| {
            package
                .lines()
                .find_map(|l| l.trim_start().strip_prefix("name = "))
                .map(|name| name.trim_matches('"').to_owned())
        })
        .filter(|name| !MEMBERS.contains(&name.as_str()))
        .collect()
}

/// The first line of a `package-lock.json` that installs from a local folder.
fn local_npm_package(lock: &str) -> Option<String> {
    lock.lines()
        .map(str::trim)
        .find(|l| l.starts_with("\"resolved\": \"file:") || l.starts_with("\"link\": true"))
        .map(ToOwned::to_owned)
}

/// The web app's client must be what the core's contract generates: a contract changed without
/// `npm run generate`, or a client edited by hand, fails. openapi-typescript's `--check` generates
/// it again and compares.
fn check_client(web: &Path) -> Result<(), String> {
    const FIX: &str = "run `npm run generate` in web/, and commit what it changes";
    if !web.join(CLIENT).is_file() {
        return Err(format!("web/{CLIENT} is missing: {FIX}"));
    }
    let output = exec::npm()
        .current_dir(web)
        .args(["run", "--silent", "generate", "--", "--check"])
        .output()
        .map_err(|e| format!("couldn't start npm: {e}"))?;
    if output.status.success() {
        return Ok(());
    }
    let said = format!(
        "{}{}",
        String::from_utf8_lossy(&output.stdout),
        String::from_utf8_lossy(&output.stderr)
    );
    Err(format!(
        "web/{CLIENT} isn't what contracts/core/openapi.json generates: {FIX}.\nopenapi-typescript: {}",
        said.trim()
    ))
}

/// The browser build must hold no code of Tauri's: only `host/desktop.ts` imports it, and only
/// the desktop build imports that (ADR-0005).
fn check_browser_build(dist: &Path) -> Result<(), String> {
    let assets = dist.join("assets");
    let entries = std::fs::read_dir(&assets).map_err(|e| format!("{}: {e}", assets.display()))?;
    for entry in entries.flatten() {
        let path = entry.path();
        if path.extension().is_some_and(|e| e == "js") {
            let text = std::fs::read_to_string(&path).map_err(|e| e.to_string())?;
            if text.contains("__TAURI") {
                return Err(format!("{} holds Tauri's code", path.display()));
            }
        }
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn packages_from_a_patch_are_found() {
        let lock = r#"
[[package]]
name = "serde"
version = "1.0.228"
source = "registry+https://github.com/rust-lang/crates.io-index"

[[package]]
name = "xtask"
version = "0.1.0"

[[package]]
name = "tetera2-protocol"
version = "0.1.0"
"#;
        assert_eq!(
            local_cargo_packages(lock),
            vec!["tetera2-protocol".to_owned()]
        );
    }

    #[test]
    fn npm_packages_from_a_folder_are_found() {
        let clean = r#"{ "node_modules/vue": { "resolved": "https://registry.npmjs.org/vue/-/vue-3.5.47.tgz" } }"#;
        assert_eq!(local_npm_package(clean), None);
        let local = "{\n  \"node_modules/@tetera2/render\": {\n    \"resolved\": \"file:../../tetera2-render/pkg\"\n  }\n}";
        assert!(local_npm_package(local).is_some());
    }
}
