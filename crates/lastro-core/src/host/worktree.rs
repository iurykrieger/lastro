//! The branch and the worktree where a proposal is worked on, both called by its slug.

use super::numbers::main_branch;
use super::workspace::{is_open, Workspace};
use super::{git, program, read, resolve, text, write};
use crate::js::{Get, J};
use crate::pipeline::Fail;
use std::path::{Path, PathBuf};
use std::process::Stdio;

/// The repository's worktrees and the branch of each, the main checkout first.
pub fn all(root: &Path) -> Vec<(PathBuf, String)> {
    let mut out: Vec<(PathBuf, String)> = vec![];
    for l in git(root, &["worktree", "list", "--porcelain"]).unwrap_or_default().lines() {
        if let Some(p) = l.strip_prefix("worktree ") {
            out.push((resolve(Path::new(""), p.trim()), String::new()));
        } else if let (Some(b), Some(last)) = (l.strip_prefix("branch refs/heads/"), out.last_mut()) {
            last.1 = b.trim().into();
        }
    }
    out
}

/// Runs git, or says why it failed.
fn run(root: &Path, args: &[&str]) -> Fail<()> {
    let out = program("git").arg("-C").arg(root).args(args).stdin(Stdio::null()).output().map_err(|e| e.to_string())?;
    if out.status.success() { Ok(()) } else { Err(format!("git {}: {}", args[0], String::from_utf8_lossy(&out.stderr).trim())) }
}

/// Where the proposal is worked on: `(created now, folder, branch)`. A new branch starts from the main one. A branch with
/// its name that is not its own stops it, with nothing changed.
pub fn open(ws: &Workspace, p: &J) -> Fail<(bool, PathBuf, String)> {
    let (root, slug) = (&ws.root, p.s("slug"));
    let trees = all(root);
    let main = trees.first().ok_or_else(|| format!("{} is not in a git repository", root.display()))?.0.clone();
    let own = format!("branch.{slug}.lastro-proposal");
    let exists = git(root, &["rev-parse", "--verify", "--quiet", &format!("refs/heads/{slug}")]).is_some();
    if exists && p.s("branch") != slug && git(root, &["config", "--get", &own]).is_none_or(|v| v.trim() != slug) {
        return Err(format!("the branch {slug} already exists and is not of this proposal: nothing was changed"));
    }
    let prefix = git(root, &["rev-parse", "--show-prefix"]).unwrap_or_default();
    if let Some((folder, _)) = trees.iter().find(|t| t.1 == slug) {
        return Ok((false, folder.clone(), slug.into()));
    }
    let folder = main.join(".lastro").join("worktrees").join(slug);
    if folder.exists() {
        return Err(format!("{} already exists: nothing was changed", folder.display()));
    }
    let at = text(&folder);
    if exists {
        run(root, &["worktree", "add", &at, slug])?;
    } else {
        let from = main_branch(root).ok_or("the repository has no main branch")?;
        run(root, &["worktree", "add", "--no-track", "-b", slug, &at, &from])?;
        run(root, &["config", &own, slug])?;
    }
    // An open proposal goes along: its files are out of git.
    if is_open(p) {
        let there = Workspace::open(&folder.join(prefix.trim()).join(".lastro"));
        there.replace_files(p, &ws.files_of(p)?)?;
        if !ws.demonstrations(p)?.list("demonstrations").is_empty() {
            there.write_demonstration_set(p, &ws.demonstrations(p)?)?;
            for old in ["", "P-"] {
                copy(&ws.file(&format!("demonstrations/{old}{slug}")), &there.file(&format!("demonstrations/{old}{slug}")))?;
            }
        }
        there.write_proposal(p)?;
    }
    Ok((true, folder, slug.into()))
}

fn copy(from: &Path, to: &Path) -> Fail<()> {
    for e in std::fs::read_dir(from).into_iter().flatten().flatten() {
        let (a, b) = (e.path(), to.join(e.file_name()));
        if a.is_dir() { copy(&a, &b)? } else { write(&b, read(&a)?)? }
    }
    Ok(())
}
