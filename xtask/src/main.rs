//! tetera2's workspace tasks, run as `cargo xtask <command>` from anywhere in the repository.

mod bundle;
mod ci;
mod dev;
mod e2e;
mod exec;
mod fetch;
mod gate;
mod pins;
mod release;
mod steps;

use std::path::{Path, PathBuf};
use std::process::ExitCode;

const USAGE: &str = "\
cargo xtask <command>

  gate [--e2e]            every check on the working tree, stopping at the first failure:
                          before each commit; --e2e adds Playwright's specs
  ci [<commit>]           CI on this machine: every check and the end-to-end specs, on a
                          fresh clone of the commit (HEAD by default) after `npm ci`, a log
                          a step and a summary for the pull request in target/ci/runs/
  dev [--core <path>]     the desktop app with Vite's dev server, against the pinned core,
                          or against a checkout of tetera2-core built from <path>
  e2e                     the end-to-end specs, in both builds: the server bundle's core
                          serving the browser build, the desktop app with its debugging port,
                          and the pinned simulator, each with a temporary folder
  fetch                   download the pinned releases (pins.toml) and check their SHA-256
  pin <name> <version>    pin `core` or `devices` to a release, then fetch it; a core's
                          contract generates the web app's client again
  bundle [--server]       the desktop installer and the server bundle of the working tree,
                          into dist/; --server makes the server bundle alone
  release <tag>           a release on this machine: on a fresh clone of the tag, every
                          check, then the installer, the server bundle and SHA256SUMS, into
                          dist/<tag>/, for the owner to publish
";

fn main() -> ExitCode {
    let args: Vec<String> = std::env::args().skip(1).collect();
    let args: Vec<&str> = args.iter().map(String::as_str).collect();
    // The desktop app's sidecar in `cargo xtask e2e`: a core that asks to be started again.
    if args == ["--managed"] {
        return e2e::restarting::run();
    }
    let root = root();
    let result = match args.as_slice() {
        ["gate"] => gate::run(&root, false),
        ["gate", "--e2e"] => gate::run(&root, true),
        ["ci"] => ci::run(&root, None),
        // The commit's own xtask, run by `ci` in its clone.
        ["ci", "--in-clone", out] => ci::in_clone(&root, Path::new(out)),
        ["ci", commit] if !commit.starts_with('-') => ci::run(&root, Some(commit)),
        ["dev"] => dev::run(&root, None),
        ["dev", "--core", path] => dev::run(&root, Some(PathBuf::from(path))),
        ["e2e"] => e2e::run(&root),
        ["fetch"] => fetch::fetch(&root, None),
        ["pin", name, version] => fetch::pin(&root, name, version),
        ["bundle"] => bundle::run(&root, bundle::Deliverables::Both),
        ["bundle", "--server"] => bundle::run(&root, bundle::Deliverables::Server),
        // The tag's own xtask, run by `release` in its clone.
        ["release", "--in-clone", out, tag] => release::in_clone(&root, Path::new(out), tag),
        ["release", tag] if !tag.starts_with('-') => release::run(&root, tag),
        [] | ["help"] | ["--help"] | ["-h"] => {
            print!("{USAGE}");
            Ok(())
        }
        _ => Err(format!("unknown command: {}\n\n{USAGE}", args.join(" "))),
    };
    match result {
        Ok(()) => ExitCode::SUCCESS,
        Err(why) => {
            eprintln!("xtask: {why}");
            ExitCode::FAILURE
        }
    }
}

/// The repository's root: the folder above this crate's.
fn root() -> PathBuf {
    Path::new(env!("CARGO_MANIFEST_DIR"))
        .parent()
        .expect("xtask sits in the repository's root")
        .to_owned()
}
