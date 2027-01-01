//! Every proposal of a repository in one list, for its persistent server: what each worktree keeps, and what the main
//! branch says was applied. A proposal is one row, whatever number of worktrees hold a copy, and its worktrees are named
//! only while its document is not on main.

use super::numbers::main_branch;
use super::share::component;
use super::{config, git, iso, names, read_json, reviewer, ui::language_of, workspace::Workspace, worktree};
use crate::js::{hash_of, json, Get, Set, J};
use crate::pipeline::{ids, summary};
use std::collections::{BTreeMap, HashMap};
use std::path::{Path, PathBuf};
use std::sync::{Arc, Mutex};
use std::time::{Instant, SystemTime};

const DOCS: &str = "docs/proposals";

/// A proposal as the main branch has it.
#[derive(Default)]
struct OnMain {
    id: String,
    name: String,
    applied: bool,
    /// The status of each intent.
    intents: Vec<String>,
    /// When its document last changed there.
    at: String,
    file: String,
}

/// A record in a worktree, without what only its own page shows.
struct Copy {
    tree: usize,
    at: SystemTime,
    light: J,
}

type Stamp = (u64, SystemTime);
type Kept = HashMap<PathBuf, (Stamp, Result<J, String>)>;

pub struct Everywhere {
    root: PathBuf,
    reviewer: J,
    /// What was read of each record, while the file stays as it was.
    records: Mutex<Kept>,
    /// Main's proposals and features, read once for each commit.
    main: Mutex<Option<(String, Arc<Main>)>>,
    /// What everything looked like, and when that was seen: the open pages share it.
    seen: Mutex<Option<(Instant, String)>>,
    /// The worktrees, while git's own files about them stay as they were.
    trees: Mutex<Option<(String, Vec<PathBuf>)>>,
    common: PathBuf,
}

#[derive(Default)]
struct Main {
    proposals: BTreeMap<String, OnMain>,
    features: Vec<J>,
}

fn held<T>(m: &Mutex<T>) -> std::sync::MutexGuard<'_, T> {
    m.lock().unwrap_or_else(|e| e.into_inner())
}

fn stamp(p: &Path) -> Option<Stamp> {
    let m = std::fs::metadata(p).ok()?;
    Some((m.len(), m.modified().ok()?))
}

/// The files with a worktree's proposals.
fn records(tree: &Path) -> Vec<PathBuf> {
    let dir = tree.join(".lastro").join("proposals");
    names(&dir).iter().filter(|f| f.ends_with(".json") && !f.ends_with(".demonstrations.json")).map(|f| dir.join(f)).collect()
}

/// Whether a worktree is served: it has the configuration, or keeps proposals.
fn serves(tree: &Path) -> bool {
    tree.join(config::FILE).exists() || !records(tree).is_empty()
}

/// Each folder's name; folders with the same one get as much of their path as tells them apart.
pub fn labels(trees: &[PathBuf]) -> Vec<String> {
    let end = |t: &Path, n: usize| {
        let parts: Vec<String> = t.components().map(|c| c.as_os_str().to_string_lossy().into_owned()).collect();
        parts[parts.len().saturating_sub(n)..].join("/")
    };
    let one = |t: &PathBuf| {
        let most = t.components().count();
        let n = (1..most).find(|n| trees.iter().filter(|o| end(o, *n) == end(t, *n)).count() == 1).unwrap_or(most);
        end(t, n)
    };
    trees.iter().map(one).collect()
}

/// What the list needs of a proposal. The prose, the proofs, the revisions and the rest stay in its file.
fn light(p: &J) -> J {
    let pick = |x: &J, keys: &[&str]| keys.iter().filter(|k| x.has(k)).fold(json!({}), |o, k| o.with(k, x[*k].clone()));
    let each = |k: &str, keys: &[&str]| J::from(p.list(k).iter().map(|x| pick(x, keys)).collect::<Vec<_>>());
    let policy = if p.has("policy") { p["policy"].clone() } else { json!({ "approvals": 1, "submitterCanApprove": true }) };
    pick(p, &["id", "slug", "name", "status", "submittedBy"][usize::from(!ids::is_id(p.s("id")))..])
        .with("policy", policy)
        .with("intents", each("intents", &["id", "name", "status", "approvals"]))
        .with("decisions", each("decisions", &["id", "chosen"]))
        .with("features", each("features", &["feature", "name", "change", "intents"]))
}

impl Main {
    fn read(root: &Path, commit: &str) -> Main {
        let mut proposals: BTreeMap<String, OnMain> = BTreeMap::new();
        let lines = format!("^(# |{}|- \\*\\*I[0-9]+\\*\\* |## Applied$|<!-- lastro: generated)", summary::ID_MARK);
        let mut generated = String::new();
        for l in git(root, &["grep", "-E", &lines, commit, "--", DOCS]).unwrap_or_default().lines() {
            let Some((file, line)) = l.strip_prefix(commit).and_then(|l| l.strip_prefix(':')).and_then(|l| l.split_once(':')) else { continue };
            let Some(stem) = file.rsplit('/').next().and_then(|f| f.strip_suffix(".md")) else { continue };
            let p = proposals.entry(slug(stem)).or_insert_with(|| OnMain { file: file.into(), ..OnMain::default() });
            if line == summary::GENERATED_MARK {
                generated = file.into();
            } else if generated != file {
                // The prose: its title is its first heading.
                if let Some(t) = line.strip_prefix("# ").filter(|_| p.name.is_empty()) {
                    p.name = t.trim().into();
                }
            } else if line == "## Applied" {
                p.applied = true;
            } else if let Some(id) = line.strip_prefix(summary::ID_MARK) {
                p.id = id.trim().into();
            } else if let Some((_, rest)) = line.split_once(" (") {
                p.intents.push(rest.split("):").next().unwrap_or("").into());
            }
        }
        let mut at = "";
        let log = git(root, &["log", "--format=@%cI", "--name-only", commit, "--", DOCS]).unwrap_or_default();
        for l in log.lines() {
            if let Some(t) = l.strip_prefix('@') {
                at = t;
            } else if let Some(p) = l.rsplit('/').next().and_then(|f| f.strip_suffix(".md")).and_then(|f| proposals.get_mut(&slug(f))) {
                if p.at.is_empty() {
                    p.at = at.into();
                }
            }
        }
        let index = git(root, &["show", &format!("{commit}:docs/features/index.json")]).and_then(|t| serde_json::from_str::<J>(&t).ok()).unwrap_or_default();
        let features = index.list("features").iter().map(|f| json!({ "id": f["id"], "slug": f["slug"], "name": f["name"] })).collect();
        Main { proposals, features }
    }
}

/// A document's slug, also when it still has its old name.
fn slug(stem: &str) -> String {
    ids::reference(stem).unwrap_or_else(|| stem.into())
}

impl Everywhere {
    pub fn new(root: &Path, common: &Path) -> Everywhere {
        Everywhere {
            root: root.into(), common: common.into(), reviewer: reviewer::find(),
            records: Mutex::default(), main: Mutex::default(), seen: Mutex::default(), trees: Mutex::default(),
        }
    }

    /// Git's files that change with the worktrees and with the main branch: looking at them starts no program.
    fn git_files(&self) -> String {
        let mut all: Vec<PathBuf> = ["HEAD", "packed-refs", "worktrees", "refs/heads/main", "refs/heads/master", "refs/remotes/origin/HEAD", "refs/remotes/origin/main", "refs/remotes/origin/master"].iter().map(|f| self.common.join(f)).collect();
        let kept = self.common.join("worktrees");
        all.extend(names(&kept).iter().map(|n| kept.join(n).join("gitdir")));
        all.iter().map(|p| format!("{} {:?}\n", p.display(), stamp(p))).collect()
    }

    /// The repository's worktrees that are served, the main checkout first.
    pub fn trees(&self) -> Vec<PathBuf> {
        let now = self.git_files();
        let mut kept = held(&self.trees);
        if kept.as_ref().is_none_or(|(s, _)| *s != now) {
            *kept = Some((now, worktree::all(&self.root).into_iter().map(|t| t.0).collect()));
        }
        kept.as_ref().map(|k| k.1.iter().filter(|t| serves(t)).cloned().collect()).unwrap_or_default()
    }

    fn main(&self) -> Arc<Main> {
        let Some(commit) = main_branch(&self.root) else { return Arc::default() };
        let mut kept = held(&self.main);
        if let Some((_, m)) = kept.as_ref().filter(|(c, _)| *c == commit) {
            return m.clone();
        }
        let m = Arc::new(Main::read(&self.root, &commit));
        *kept = Some((commit, m.clone()));
        m
    }

    fn record(&self, file: &Path) -> Option<(SystemTime, Result<J, String>)> {
        let now = stamp(file)?;
        if let Some((_, r)) = held(&self.records).get(file).filter(|(s, _)| *s == now) {
            return Some((now.1, r.clone()));
        }
        let r = read_json(file).and_then(|p| {
            let p = ids::modern(p);
            if p.s("slug").is_empty() { Err(format!("{} is not a proposal", file.display())) } else { Ok(light(&p)) }
        });
        // The worktree is named beside the error: the file's name is enough.
        let r = r.map_err(|e| e.replace(&file.display().to_string(), &file.file_name().unwrap_or_default().to_string_lossy()));
        held(&self.records).insert(file.into(), (now, r.clone()));
        Some((now.1, r))
    }

    /// The list: one row for each proposal, the features of main, and the worktrees that could not be read.
    pub fn list(&self) -> J {
        let (trees, main) = (self.trees(), self.main());
        let labels = labels(&trees);
        let at = |i: usize| format!("w/{}/", component(&labels[i]));
        let files: Vec<(usize, PathBuf)> = trees.iter().enumerate().flat_map(|(i, t)| records(t).into_iter().map(move |f| (i, f))).collect();
        held(&self.records).retain(|f, _| files.iter().any(|x| x.1 == *f));
        // The first time reads hundreds of files: each worktree on its own.
        let read: Vec<(usize, SystemTime, Result<J, String>)> = std::thread::scope(|s| {
            let parts: Vec<_> = files.chunk_by(|a, b| a.0 == b.0).map(|part| s.spawn(move || part.iter().filter_map(|(i, f)| self.record(f).map(|(at, r)| (*i, at, r))).collect::<Vec<_>>())).collect();
            parts.into_iter().flat_map(|t| t.join().unwrap_or_default()).collect()
        });
        let (mut copies, mut errors) = (BTreeMap::<String, Vec<Copy>>::new(), vec![]);
        for (tree, when, r) in read {
            match r {
                Ok(light) => copies.entry(light.s("slug").into()).or_default().push(Copy { tree, at: when, light }),
                Err(e) => errors.push(json!({ "name": labels[tree], "error": e })),
            }
        }
        let mut rows = vec![];
        for (slug, all) in &mut copies {
            all.sort_by_key(|c| std::cmp::Reverse(c.at));
            let mut seen = vec![];
            // A worktree may hold a proposal under its old name too.
            all.retain(|c| !seen.contains(&c.tree) && { seen.push(c.tree); true });
            let (newest, there) = (&all[0], main.proposals.get(slug));
            let applied = there.is_some_and(|m| m.applied);
            let state = if applied { "done" } else if newest.light.s("status") == "closed" { "closed" } else { "open" };
            let id = there.map(|m| m.id.clone()).filter(|id| !id.is_empty());
            let changed = there.filter(|m| applied && !m.at.is_empty()).map_or_else(|| iso(newest.at), |m| m.at.clone());
            let worktrees: Vec<J> = if there.is_some() { vec![] } else { all.iter().map(|c| json!({ "name": labels[c.tree], "at": at(c.tree), "changedAt": iso(c.at) })).collect() };
            let row = newest.light.clone().with_if(id.is_some(), "id", id);
            rows.push(row.with("state", state).with("changedAt", changed).with("at", at(newest.tree)).with("worktrees", worktrees));
        }
        for (slug, m) in main.proposals.iter().filter(|(s, m)| m.applied && !copies.contains_key(*s)) {
            let intents: Vec<J> = m.intents.iter().enumerate().map(|(i, s)| json!({ "id": ids::intent_id(slug, i + 1), "name": "", "status": s, "approvals": [] })).collect();
            let row = json!({
                "slug": slug, "name": if m.name.is_empty() { slug } else { &m.name }, "status": "applied", "submittedBy": "", "policy": { "approvals": 1, "submitterCanApprove": true },
                "intents": intents, "decisions": [], "features": [], "state": "done", "changedAt": m.at, "worktrees": [],
            });
            rows.push(row.with_if(!m.id.is_empty(), "id", m.id.clone()));
        }
        json!({
            "reviewer": self.reviewer["reviewer"], "reviewerAvatar": self.reviewer["avatar"], "reviewerSource": self.reviewer["source"],
            "language": language_of(Workspace::open(&self.root.join(".lastro")).language()),
            "home": if trees.is_empty() { J::Null } else { at(0).into() }, "proposals": rows, "features": main.features, "errors": errors,
        })
    }

    /// A proposal's document as main has it.
    pub fn document(&self, slug: &str) -> Option<J> {
        let main = self.main();
        let m = main.proposals.get(slug)?;
        let text = git(&self.root, &["show", &format!("{}:{}", main_branch(&self.root)?, m.file)])?;
        Some(json!({ "slug": slug, "id": m.id, "name": m.name, "applied": m.applied, "text": text }))
    }

    /// What the list would show now, told from the files' times alone.
    pub fn look(&self) -> String {
        let mut seen = held(&self.seen);
        if let Some((_, s)) = seen.as_ref().filter(|(at, _)| at.elapsed() < super::ui::LOOK * 4) {
            return s.clone();
        }
        let mut all = self.git_files();
        for t in self.trees() {
            all += &format!("{}\n", t.display());
            records(&t).iter().for_each(|f| all += &format!("{} {:?}\n", f.display(), stamp(f)));
        }
        let now = hash_of(&all.into());
        *seen = Some((Instant::now(), now.clone()));
        now
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn folders_of_one_name_get_the_path_that_tells_them_apart() {
        let all = ["/r/main", "/r/a/wt", "/r/b/wt"].map(PathBuf::from);
        assert_eq!(labels(&all), ["main", "a/wt", "b/wt"]);
    }
}
