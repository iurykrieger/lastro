//! What needs the disk, other programs or the network: the workspace, the code under proof, the surfaces, the command
//! line and the review app's server. Native only.

pub mod ai;
pub mod calls;
pub mod capture;
pub mod cli;
pub mod config;
pub mod drive;
pub mod engine;
pub mod evidence;
pub mod numbers;
pub mod pairs;
pub mod png;
pub mod review;
pub mod reviewer;
pub mod runner;
pub mod scan;
pub mod share;
pub mod everywhere;
pub mod ui;
pub mod wake;
pub mod workspace;
pub mod worktree;

use crate::js::{pretty, J};
use crate::pipeline::Fail;
use std::path::{Component, Path, PathBuf};
use std::process::{Command, Stdio};
use std::time::{SystemTime, UNIX_EPOCH};

/// An ISO time, as JavaScript writes it.
pub fn iso(t: SystemTime) -> String {
    let ms = t.duration_since(UNIX_EPOCH).map_or(0, |d| d.as_millis() as i64);
    let (days, rest) = (ms.div_euclid(86_400_000), ms.rem_euclid(86_400_000));
    // Days to a civil date (Howard Hinnant's algorithm).
    let z = days + 719_468;
    let era = z.div_euclid(146_097);
    let doe = z.rem_euclid(146_097);
    let yoe = (doe - doe / 1460 + doe / 36_524 - doe / 146_096) / 365;
    let doy = doe - (365 * yoe + yoe / 4 - yoe / 100);
    let mp = (5 * doy + 2) / 153;
    let (d, m) = (doy - (153 * mp + 2) / 5 + 1, if mp < 10 { mp + 3 } else { mp - 9 });
    let y = yoe + era * 400 + i64::from(m <= 2);
    format!("{y:04}-{m:02}-{d:02}T{:02}:{:02}:{:02}.{:03}Z", rest / 3_600_000, rest / 60_000 % 60, rest / 1000 % 60, rest % 1000)
}

pub fn now() -> String {
    iso(SystemTime::now())
}

/// `rel` from `base`, or `rel` itself when it is absolute; without `.` and `..`.
pub fn resolve(base: &Path, rel: &str) -> PathBuf {
    let mut out = PathBuf::new();
    for c in base.join(rel).components() {
        match c {
            Component::CurDir => {}
            Component::ParentDir => drop(out.pop()),
            c => out.push(c),
        }
    }
    out
}

/// `path` from the current folder.
pub fn absolute(path: &str) -> PathBuf {
    resolve(&std::env::current_dir().unwrap_or_default(), path)
}

pub fn text(p: &Path) -> String {
    p.to_string_lossy().into_owned()
}

/// `path` from `root`, with `/`.
pub fn relative(root: &Path, path: &Path) -> String {
    let (a, b): (Vec<_>, Vec<_>) = (root.components().collect(), path.components().collect());
    let same = a.iter().zip(&b).take_while(|(x, y)| x == y).count();
    let up = std::iter::repeat_n("..".to_string(), a.len() - same);
    up.chain(b[same..].iter().map(|c| c.as_os_str().to_string_lossy().into_owned())).collect::<Vec<_>>().join("/")
}

/// An environment variable that is set and not empty.
pub fn env(name: &str) -> Option<String> {
    std::env::var(name).ok().filter(|v| !v.is_empty())
}

fn said(p: &Path, e: &dyn std::fmt::Display) -> String {
    format!("{}: {e}", p.display())
}

pub fn read(p: &Path) -> Fail<Vec<u8>> {
    std::fs::read(p).map_err(|e| match e.kind() {
        std::io::ErrorKind::NotFound => format!("no such file: {}", p.display()),
        _ => said(p, &e),
    })
}

pub fn read_text(p: &Path) -> Fail<String> {
    Ok(String::from_utf8_lossy(&read(p)?).into_owned())
}

pub fn read_json(p: &Path) -> Fail<J> {
    serde_json::from_slice(&read(p)?).map_err(|e| said(p, &e))
}

/// Writes a file, creating its folder.
pub fn write(p: &Path, bytes: impl AsRef<[u8]>) -> Fail<()> {
    if let Some(d) = p.parent() {
        std::fs::create_dir_all(d).map_err(|e| said(d, &e))?;
    }
    std::fs::write(p, bytes).map_err(|e| said(p, &e))
}

pub fn write_json(p: &Path, v: &J) -> Fail<()> {
    write(p, pretty(v) + "\n")
}

pub fn append(p: &Path, line: &str) -> Fail<()> {
    use std::io::Write;
    let mut f = std::fs::OpenOptions::new().create(true).append(true).open(p).map_err(|e| said(p, &e))?;
    f.write_all(format!("{line}\n").as_bytes()).map_err(|e| said(p, &e))
}

/// The names in a folder, sorted; none when it is not there.
pub fn names(dir: &Path) -> Vec<String> {
    let mut l: Vec<String> = std::fs::read_dir(dir).into_iter().flatten().flatten().map(|e| e.file_name().to_string_lossy().into_owned()).collect();
    l.sort_by(|a, b| a.encode_utf16().cmp(b.encode_utf16()));
    l
}

/// A program that opens no window of its own.
pub fn program(name: impl AsRef<std::ffi::OsStr>) -> Command {
    #[allow(unused_mut)]
    let mut c = Command::new(name);
    #[cfg(windows)]
    std::os::windows::process::CommandExt::creation_flags(&mut c, 0x0800_0000); // CREATE_NO_WINDOW
    c
}

/// What git prints in a folder; None when it fails.
pub fn git(dir: &Path, args: &[&str]) -> Option<String> {
    let out = program("git").arg("-C").arg(dir).args(args).stdin(Stdio::null()).stderr(Stdio::null()).output().ok()?;
    out.status.success().then(|| String::from_utf8_lossy(&out.stdout).into_owned())
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::time::Duration;

    #[test]
    fn times_and_paths_are_javascripts() {
        assert_eq!(iso(UNIX_EPOCH + Duration::from_millis(1_709_210_096_789)), "2024-02-29T12:34:56.789Z");
        assert_eq!(iso(UNIX_EPOCH + Duration::from_millis(1_798_675_199_001)), "2026-12-30T23:59:59.001Z");
        let root = absolute("a/./b/../c");
        assert_eq!(root, absolute("a/c"));
        assert_eq!((relative(&root, &resolve(&root, "x/y")), relative(&root, &absolute("a/d"))), ("x/y".into(), "../d".into()));
    }
}
