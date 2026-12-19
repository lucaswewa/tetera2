//! `release`: a tag's two deliverables, built and checked on this machine (ADR-0006).
//!
//! On a fresh clone of the tag, the tag's own xtask checks that the tag names the workspace's
//! version, runs every check as `ci` does, fetches the pinned releases, checks that the
//! committed contracts are the pinned core's, and, only if all of that passed, builds the
//! desktop installer and the server bundle (ADR-0003) and their checksums. They are copied to
//! `dist/<tag>/`. Publishing them is the owner's: pushing the tag and making the GitHub
//! release.

use std::path::Path;
use std::process::Command;

use crate::bundle;
use crate::ci::{self, Job, Source};
use crate::pins;
use crate::steps::Step;

const TAG: &str = "the tag names the workspace's version";
const FETCH: &str = "fetch the pinned releases";
const CONTRACTS: &str = "contracts/core/ is the pinned core's";
const BUNDLE: &str = "bundle: the desktop installer and the server bundle";
const SUMS: &str = "checksums: SHA256SUMS";

/// Builds `tag`'s deliverables on a fresh clone of it, into `dist/<tag>/`.
pub fn run(root: &Path, tag: &str) -> Result<(), String> {
    let tag_ref = format!("refs/tags/{tag}");
    ci::git(root, &["rev-parse", "--verify", "--quiet", &tag_ref]).map_err(|_| {
        format!(
            "`{tag}` isn't a tag of this repository: tag the commit first, with the owner's word"
        )
    })?;
    let job = Job::Release(tag.to_owned());
    let finished = ci::on_clone(root, &tag_ref, &Source::Given(tag.to_owned()), &job)?;
    if finished.failed > 0 {
        return Err(format!(
            "release {tag} failed: {} of {} steps; nothing was copied to dist/",
            finished.failed, finished.steps
        ));
    }

    let from = finished.clone.join("dist");
    let to = root.join("dist").join(tag);
    if to.exists() {
        std::fs::remove_dir_all(&to).map_err(|e| format!("{}: {e}", to.display()))?;
    }
    std::fs::create_dir_all(&to).map_err(|e| format!("{}: {e}", to.display()))?;
    let mut files = Vec::new();
    for entry in std::fs::read_dir(&from).map_err(|e| format!("{}: {e}", from.display()))? {
        let path = entry.map_err(|e| e.to_string())?.path();
        if path.is_file() {
            let name = path.file_name().ok_or("a file without a name")?;
            std::fs::copy(&path, to.join(name)).map_err(|e| format!("{}: {e}", path.display()))?;
            files.push(name.to_string_lossy().into_owned());
        }
    }
    files.sort();
    let summary = finished.out.join("summary.md");
    println!("==> {tag}'s deliverables, in {}:", to.display());
    for file in &files {
        println!("      {file}");
    }
    println!(
        "==> To publish them, with the owner's word:\n\
         \x20     git push origin {tag}\n\
         \x20     then make the GitHub release of {tag} with these files, and its summary,\n\
         \x20     {}, as its notes",
        summary.display()
    );
    Ok(())
}

/// Inside the clone: every step of the release, recorded in `out` for the xtask that cloned it.
pub fn in_clone(root: &Path, out: &Path, tag: &str) -> Result<(), String> {
    let me = std::env::current_exe().map_err(|e| format!("xtask's own path: {e}"))?;
    let xtask = |task: &str| {
        let mut command = Command::new(&me);
        command.current_dir(root).arg(task);
        command
    };
    let (tag_root, tag_name) = (root.to_owned(), tag.to_owned());
    let mut steps = vec![Step::check(TAG, move || check_tag(&tag_root, &tag_name))];
    steps.extend(ci::install_and_checks(root));
    steps.push(Step::run(FETCH, xtask("fetch")));
    let contracts_root = root.to_owned();
    steps.push(Step::check(CONTRACTS, move || check_contracts(&contracts_root)).needing(FETCH));
    // A release is built only from a commit that passed everything.
    let mut build = Step::run(BUNDLE, xtask("bundle"));
    build.needs = steps.iter().map(|step| step.name.clone()).collect();
    steps.push(build);
    let dist = root.join("dist");
    steps.push(Step::check(SUMS, move || write_sums(&dist)).needing(BUNDLE));
    ci::record(steps, out)
}

/// The tag must be `v` and the workspace's version: the installer and the bundle are named
/// for the version.
fn check_tag(root: &Path, tag: &str) -> Result<(), String> {
    let version = bundle::app_version(root)?;
    if tag == format!("v{version}") {
        Ok(())
    } else {
        Err(format!(
            "the tag {tag} isn't v{version}, the workspace's version (Cargo.toml)"
        ))
    }
}

/// `fetch` writes the pinned core's contracts to `contracts/core/`: they must be what the
/// commit holds, or the commit's pin and its contracts disagree.
fn check_contracts(root: &Path) -> Result<(), String> {
    let changed = ci::git(root, &["status", "--porcelain", "--", "contracts"])?;
    if changed.is_empty() {
        Ok(())
    } else {
        Err(format!(
            "contracts/ differs from the pinned core's: `cargo xtask fetch`, then commit \
             contracts/ ({})",
            changed.lines().collect::<Vec<_>>().join("; ")
        ))
    }
}

/// Writes `SHA256SUMS` beside the deliverables in `dist`, as `sha256sum` writes it.
fn write_sums(dist: &Path) -> Result<(), String> {
    let mut names: Vec<String> = std::fs::read_dir(dist)
        .map_err(|e| format!("{}: {e}", dist.display()))?
        .filter_map(Result::ok)
        .filter(|entry| entry.path().is_file())
        .map(|entry| entry.file_name().to_string_lossy().into_owned())
        .filter(|name| name != pins::SUMS)
        .collect();
    if names.is_empty() {
        return Err(format!("{} holds no deliverables", dist.display()));
    }
    names.sort();
    let mut sums = String::new();
    for name in &names {
        let bytes = std::fs::read(dist.join(name)).map_err(|e| format!("{name}: {e}"))?;
        sums += &format!("{}  {name}\n", pins::sha256(&bytes));
    }
    std::fs::write(dist.join(pins::SUMS), sums).map_err(|e| format!("{}: {e}", pins::SUMS))
}

#[cfg(test)]
mod tests {
    use super::*;

    fn folder(test: &str) -> std::path::PathBuf {
        let dir = std::env::temp_dir().join(format!(
            "tetera2-xtask-release-{test}-{}",
            std::process::id()
        ));
        let _ = std::fs::remove_dir_all(&dir);
        std::fs::create_dir_all(&dir).unwrap();
        dir
    }

    #[test]
    fn the_tag_must_name_the_version() {
        let root = folder("tag");
        std::fs::write(
            root.join("Cargo.toml"),
            "[workspace]\n[workspace.package]\nversion = \"0.3.1\"\n",
        )
        .unwrap();
        assert_eq!(check_tag(&root, "v0.3.1"), Ok(()));
        assert!(
            check_tag(&root, "v0.3.2")
                .unwrap_err()
                .contains("isn't v0.3.1")
        );
        assert!(check_tag(&root, "0.3.1").is_err());
        std::fs::remove_dir_all(&root).unwrap();
    }

    #[test]
    fn checksums_cover_every_deliverable() {
        let dist = folder("sums");
        std::fs::write(dist.join("b.zip"), b"abc").unwrap();
        std::fs::write(dist.join("a-setup.exe"), b"").unwrap();
        std::fs::create_dir(dist.join("not-a-file")).unwrap();
        write_sums(&dist).unwrap();
        // Written twice, SHA256SUMS doesn't list itself.
        write_sums(&dist).unwrap();
        let sums = std::fs::read_to_string(dist.join(pins::SUMS)).unwrap();
        assert_eq!(
            sums,
            "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855  a-setup.exe\n\
             ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad  b.zip\n"
        );
        assert_eq!(pins::parse_sums(&sums).unwrap().len(), 2);
        std::fs::remove_dir_all(&dist).unwrap();
    }

    #[test]
    fn an_empty_dist_is_refused() {
        let dist = folder("empty");
        assert!(write_sums(&dist).is_err());
        std::fs::remove_dir_all(&dist).unwrap();
    }
}
