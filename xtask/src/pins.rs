//! `pins.toml`: the releases of the other repositories that this commit is built and tested
//! against, and the names of their release assets (ADR-0003).

use std::collections::BTreeMap;

use serde::Deserialize;
use sha2::{Digest, Sha256};

/// The version of a repository that has no release yet.
pub const UNRELEASED: &str = "unreleased";

/// The only platform tetera2 builds for.
pub const TRIPLE: &str = "x86_64-pc-windows-msvc";

/// The repositories that can be pinned.
pub const NAMES: [&str; 2] = ["core", "devices"];

/// One pinned repository.
#[derive(Debug, Clone, PartialEq, Eq, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Pin {
    /// `owner/name` on GitHub.
    pub repository: String,
    /// A release, `MAJOR.MINOR.PATCH`, or `unreleased`.
    pub version: String,
}

impl Pin {
    /// Whether there is a release to fetch.
    pub fn released(&self) -> bool {
        self.version != UNRELEASED
    }
}

/// Reads `pins.toml`, refusing unknown names and versions that aren't releases.
pub fn parse(text: &str) -> Result<BTreeMap<String, Pin>, String> {
    let pins: BTreeMap<String, Pin> =
        toml::from_str(text).map_err(|e| format!("pins.toml: {e}"))?;
    for (name, pin) in &pins {
        if !NAMES.contains(&name.as_str()) {
            return Err(format!(
                "pins.toml: unknown pin `{name}`; pins are {NAMES:?}"
            ));
        }
        if pin.released() && !is_version(&pin.version) {
            return Err(format!(
                "pins.toml: `{name}`'s version `{}` is neither MAJOR.MINOR.PATCH nor `{UNRELEASED}`",
                pin.version
            ));
        }
    }
    Ok(pins)
}

/// Whether `text` is `MAJOR.MINOR.PATCH`, numbers only.
pub fn is_version(text: &str) -> bool {
    let parts: Vec<&str> = text.split('.').collect();
    parts.len() == 3
        && parts
            .iter()
            .all(|p| !p.is_empty() && p.chars().all(|c| c.is_ascii_digit()))
}

/// `pins.toml` with `name`'s version changed, its comments and layout kept.
pub fn set_version(text: &str, name: &str, version: &str) -> Result<String, String> {
    if !NAMES.contains(&name) {
        return Err(format!("unknown pin `{name}`; pins are {NAMES:?}"));
    }
    if !is_version(version) {
        return Err(format!("`{version}` isn't a release: MAJOR.MINOR.PATCH"));
    }
    let header = format!("[{name}]");
    let mut in_table = false;
    let mut done = false;
    let mut out = Vec::new();
    for line in text.lines() {
        let trimmed = line.trim();
        if trimmed.starts_with('[') {
            in_table = trimmed == header;
        } else if in_table && !done && trimmed.starts_with("version") {
            out.push(format!("version = \"{version}\""));
            done = true;
            continue;
        }
        out.push(line.to_owned());
    }
    if !done {
        return Err(format!("pins.toml has no `version` in `{header}`"));
    }
    let mut text = out.join("\n");
    text.push('\n');
    parse(&text)?;
    Ok(text)
}

/// A release asset, and what is done with it.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum Asset {
    /// A zip holding a program, unpacked into the fetch folder.
    Program { zip: String, exe: String },
    /// A file kept as it is: a contract.
    Contract(String),
}

/// The assets of a pinned release, as each repository's release workflow names them.
pub fn assets(name: &str, version: &str) -> Vec<Asset> {
    match name {
        "core" => vec![
            Asset::Program {
                zip: format!("tetera2-server-{version}-{TRIPLE}.zip"),
                exe: "tetera2-server.exe".into(),
            },
            Asset::Contract("openapi.json".into()),
            Asset::Contract("thing-descriptions.json".into()),
        ],
        "devices" => vec![Asset::Program {
            zip: format!("tetera2-simulator-{version}-{TRIPLE}.zip"),
            exe: "tetera2-simulator.exe".into(),
        }],
        _ => Vec::new(),
    }
}

/// The checksums' file each release carries beside its assets.
pub const SUMS: &str = "SHA256SUMS";

/// Where a release's asset is downloaded from.
pub fn url(repository: &str, version: &str, file: &str) -> String {
    format!("https://github.com/{repository}/releases/download/v{version}/{file}")
}

/// Reads a `SHA256SUMS` file: `<hex>  <name>` a line, as `sha256sum` writes it.
pub fn parse_sums(text: &str) -> Result<BTreeMap<String, String>, String> {
    let mut sums = BTreeMap::new();
    for (n, line) in text
        .lines()
        .enumerate()
        .filter(|(_, l)| !l.trim().is_empty())
    {
        let (hex, file) = line
            .split_once(char::is_whitespace)
            .ok_or_else(|| format!("{SUMS}, line {}: no file name", n + 1))?;
        let file = file.trim_start().trim_start_matches('*');
        if hex.len() != 64 || !hex.chars().all(|c| c.is_ascii_hexdigit()) {
            return Err(format!("{SUMS}, line {}: not a SHA-256", n + 1));
        }
        sums.insert(file.to_owned(), hex.to_ascii_lowercase());
    }
    Ok(sums)
}

/// The SHA-256 of `bytes`, in lower-case hex.
pub fn sha256(bytes: &[u8]) -> String {
    Sha256::digest(bytes)
        .iter()
        .map(|b| format!("{b:02x}"))
        .collect()
}

#[cfg(test)]
mod tests {
    use super::*;

    const PINS: &str = "\
# The pins.
[core]
repository = \"lucaswewa/tetera2-core\"
# Not yet.
version = \"unreleased\"

[devices]
repository = \"lucaswewa/tetera2-devices\"
version = \"0.1.0\"
";

    #[test]
    fn pins_are_read() {
        let pins = parse(PINS).unwrap();
        assert!(!pins["core"].released());
        assert_eq!(pins["devices"].version, "0.1.0");
    }

    #[test]
    fn unknown_pins_and_odd_versions_are_refused() {
        assert!(parse("[render]\nrepository = \"a/b\"\nversion = \"1.0.0\"\n").is_err());
        assert!(parse("[core]\nrepository = \"a/b\"\nversion = \"v1.0\"\n").is_err());
        assert!(parse("[core]\nrepository = \"a/b\"\nversion = \"1.0.0\"\nextra = 1\n").is_err());
    }

    #[test]
    fn a_version_is_changed_in_its_own_table_only() {
        let text = set_version(PINS, "core", "0.4.0").unwrap();
        let pins = parse(&text).unwrap();
        assert_eq!(pins["core"].version, "0.4.0");
        assert_eq!(pins["devices"].version, "0.1.0");
        assert!(text.contains("# Not yet."), "comments are kept");
    }

    #[test]
    fn a_version_must_be_a_release() {
        assert!(set_version(PINS, "core", "latest").is_err());
        assert!(set_version(PINS, "core", "1.2").is_err());
        assert!(set_version(PINS, "render", "1.2.3").is_err());
    }

    #[test]
    fn assets_are_named_for_the_version_and_the_platform() {
        let core = assets("core", "0.4.0");
        assert_eq!(
            core[0],
            Asset::Program {
                zip: "tetera2-server-0.4.0-x86_64-pc-windows-msvc.zip".into(),
                exe: "tetera2-server.exe".into()
            }
        );
        assert_eq!(
            url("lucaswewa/tetera2-core", "0.4.0", "openapi.json"),
            "https://github.com/lucaswewa/tetera2-core/releases/download/v0.4.0/openapi.json"
        );
    }

    #[test]
    fn sums_are_read_and_checked() {
        let hex = sha256(b"abc");
        assert_eq!(
            hex,
            "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad"
        );
        let sums = parse_sums(&format!("{hex}  openapi.json\n{hex} *server.zip\n")).unwrap();
        assert_eq!(sums["openapi.json"], hex);
        assert_eq!(sums["server.zip"], hex);
        assert!(parse_sums("abc  openapi.json").is_err());
        assert!(parse_sums(&hex).is_err());
    }
}
