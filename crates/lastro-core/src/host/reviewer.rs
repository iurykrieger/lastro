//! Who reviews: the name that records each approval, amendment, rejection and answer.
//!
//! It is the GitHub account signed in to the GitHub CLI on this machine, with its avatar as the picture; without one,
//! git's `user.name`. `LASTRO_REVIEWER`, when set, overrides both, only for tests and CI. No email address and no token is
//! ever asked for, shown or recorded.

use super::{env, program};
use crate::js::{json, trim, Get, J};
use std::io::Read;
use std::path::PathBuf;
use std::process::{Command, Stdio};
use std::time::{Duration, Instant};

/// The file a shell would run for `cmd`.
pub fn on_path(cmd: &str) -> Option<PathBuf> {
    if cfg!(windows) {
        return on_windows_path(cmd, &env("PATH")?, env("PATHEXT").as_deref());
    }
    let path = std::env::var_os("PATH")?;
    std::env::split_paths(&path).filter(|d| !d.as_os_str().is_empty()).map(|d| d.join(cmd)).find(|f| f.is_file())
}

/// The first folder of a Windows PATH that holds `cmd` with an extension of PATHEXT, in PATHEXT's order.
pub fn on_windows_path(cmd: &str, path: &str, pathext: Option<&str>) -> Option<PathBuf> {
    let exts: Vec<String> = pathext.unwrap_or(".COM;.EXE;.BAT;.CMD").split(';').filter(|e| !e.is_empty()).map(str::to_lowercase).collect();
    let folders = path.split(';').map(|d| d.trim_matches('"')).filter(|d| !d.is_empty());
    folders.flat_map(|d| exts.iter().map(move |e| PathBuf::from(d).join(format!("{cmd}{e}"))).collect::<Vec<_>>()).find(|f| f.is_file())
}

/// What a command prints, whatever it exits with; empty when it is not there or takes too long. A `.cmd` works too: Rust
/// starts it through cmd.exe and escapes its arguments.
fn run(cmd: &str, args: &[&str]) -> String {
    let Some(file) = on_path(cmd) else { return String::new() };
    let mut c: Command = program(file);
    let Ok(mut child) = c.args(args).stdin(Stdio::null()).stdout(Stdio::piped()).stderr(Stdio::null()).spawn() else { return String::new() };
    let mut out = child.stdout.take().expect("piped");
    let read = std::thread::spawn(move || {
        let mut b = vec![];
        let _ = out.read_to_end(&mut b);
        b
    });
    let start = Instant::now();
    while matches!(child.try_wait(), Ok(None)) {
        if start.elapsed() > Duration::from_secs(15) {
            let _ = child.kill();
            return String::new();
        }
        std::thread::sleep(Duration::from_millis(5));
    }
    String::from_utf8_lossy(&read.join().unwrap_or_default()).into_owned()
}

fn is_login(s: &str) -> bool {
    (1..=39).contains(&s.len()) && !s.starts_with('-') && s.bytes().all(|b| b.is_ascii_alphanumeric() || b == b'-')
}

/// The active github.com account of the GitHub CLI. An older one has no `--json` and prints "account <login>".
fn github() -> Option<String> {
    let hosts: J = serde_json::from_str(&run("gh", &["auth", "status", "--hostname", "github.com", "--json", "hosts"])).unwrap_or_default();
    let accounts = hosts.at("hosts").list("github.com");
    let login = accounts.iter().find(|a| a.filled("active")).or(accounts.first()).map(|a| a.s("login").to_string());
    login.filter(|l| is_login(l)).or_else(|| login_in(&run("gh", &["auth", "status", "--hostname", "github.com"])))
}

fn login_in(text: &str) -> Option<String> {
    let rest = text.split_once("Logged in to github.com ")?.1;
    let name = rest.strip_prefix("account ").or(rest.strip_prefix("as "))?;
    let end = name.find(|c: char| !c.is_ascii_alphanumeric() && c != '-').unwrap_or(name.len());
    Some(name[..end].to_string()).filter(|l| is_login(l))
}

/// The reviewer on this machine: `{reviewer, avatar, source}`, with source env, github, git or none.
pub fn find() -> J {
    let found = |name: &str, avatar: String, source: &str| json!({ "reviewer": name, "avatar": avatar, "source": source });
    if let Some(name) = env("LASTRO_REVIEWER").map(|n| trim(&n).to_string()).filter(|n| !n.is_empty()) {
        return found(&name, String::new(), "env");
    }
    if let Some(login) = github() {
        return found(&login, format!("https://github.com/{login}.png"), "github");
    }
    let name = run("git", &["config", "user.name"]);
    let name = trim(&name);
    // A name is never an email address: one that holds an @ is not shown.
    if !name.is_empty() && !name.contains('@') { found(name, String::new(), "git") } else { found("", String::new(), "none") }
}

#[cfg(test)]
mod tests {
    #[test]
    fn reads_the_account_an_older_github_cli_prints() {
        let of = super::login_in;
        assert_eq!(of("  ✓ Logged in to github.com account ana-b (keyring)"), Some("ana-b".into()));
        assert_eq!(of("Logged in to github.com as ana (x)"), Some("ana".into()));
        assert_eq!(of("You are not logged into any GitHub hosts."), None);
    }
}
