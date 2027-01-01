//! The numbers in the ids. The next one of a kind is one more than the highest ever used on the main branch or reserved
//! by a worktree of this computer. The worktrees share the file that keeps them, in the repository's git folder, and
//! reserve one at a time. Without git, `.lastro/numbers.json` is that file.
//!
//! ```json
//! { "docs": { "main": "<commit>", "P": 12, "F": 81, "PRF": 412, "given": { "P12": "review-from-the-chat" } } }
//! ```
//!
//! `main` is the last commit read, the numbers are the highest, and `given` has the ids reserved here that did not reach
//! main yet.

use super::workspace::Workspace;
use super::{git, names, read_json, read_text, relative, text, write, write_json};
use crate::js::{json, locale_cmp, Get, Set, J};
use crate::pipeline::ids::{acronym, number, render, KINDS};
use crate::pipeline::summary::{GENERATED_MARK, ID_MARK};
use crate::pipeline::Fail;
use std::collections::HashMap;
use std::path::{Path, PathBuf};

/// One numbered item: its kind, number and slug.
#[derive(Clone, PartialEq, Debug)]
pub struct Item {
    pub kind: &'static str,
    pub n: u64,
    pub slug: String,
}

/// The kind and the number of an id.
fn read_id(id: &str) -> Option<(&'static str, u64)> {
    KINDS.iter().find_map(|(kind, _)| Some((*kind, number(kind, id)?)))
}

fn item(id: &str, slug: &str) -> Option<Item> {
    read_id(id).map(|(kind, n)| Item { kind, n, slug: slug.into() })
}

/// The id a line of a versioned file gives its item.
fn id_in(line: &str) -> Option<&str> {
    let json = || line.strip_prefix("  \"id\": \"")?.trim_end_matches(',').strip_suffix('"');
    line.trim_end().strip_prefix(ID_MARK).or_else(json)
}

fn stem(path: &str) -> &str {
    path.rsplit(['/', '\\']).next().unwrap_or(path).rsplit_once('.').map_or("", |s| s.0)
}

/// The commit of the main branch: origin's when there is one.
pub fn main_branch(root: &Path) -> Option<String> {
    ["origin/HEAD", "origin/main", "origin/master", "main", "master"].iter().find_map(|r| Some(git(root, &["rev-parse", "--verify", "--quiet", &format!("{r}^{{commit}}")])?.trim().into()))
}

/// The lines with an id, for git.
const LINES: &str = "^(  \"id\": \"(F|PRF)[0-9]+\"|Id: P[0-9]+)";

/// The items of a commit.
fn items_at(root: &Path, commit: &str, folders: &[String; 2]) -> Vec<Item> {
    let found = git(root, &["grep", "-E", LINES, commit, "--", &folders[0], &folders[1]]).unwrap_or_default();
    found.lines().filter_map(|l| {
        let (path, line) = l.strip_prefix(commit)?.strip_prefix(':')?.split_once(':')?;
        item(id_in(line)?, stem(path))
    }).collect()
}

/// Every id main ever had after the commit `since`, also the ones of what was removed.
fn ever(root: &Path, since: &str, main: &str, folders: &[String; 2]) -> Vec<String> {
    let range = |r: &str| git(root, &["log", "-p", "-m", "--first-parent", "-U0", "--format=", "-G", LINES, r, "--", &folders[0], &folders[1]]);
    let log = Some(since).filter(|s| !s.is_empty()).and_then(|s| range(&format!("{s}..{main}"))).or_else(|| range(main)).unwrap_or_default();
    log.lines().filter_map(|l| id_in(l.strip_prefix(['+', '-'])?).map(String::from)).collect()
}

/// The folders with the numbered files, from the root.
fn folders(ws: &Workspace) -> [String; 2] {
    ["features", "proposals"].map(|f| relative(&ws.root, &ws.doc(f)))
}

/// The numbers of one workspace, held by this process alone until dropped.
pub struct Numbers {
    /// What main has now.
    pub main: Vec<Item>,
    file: PathBuf,
    key: String,
    own: J,
    _turn: std::fs::File,
}

impl Numbers {
    pub fn open(ws: &Workspace) -> Fail<Numbers> {
        let root = &ws.root;
        let common = git(root, &["rev-parse", "--path-format=absolute", "--git-common-dir"]).map(|p| PathBuf::from(p.trim()).join("lastro"));
        let prefix = git(root, &["rev-parse", "--show-prefix"]).unwrap_or_default();
        let folder = common.unwrap_or_else(|| ws.dir.clone());
        std::fs::create_dir_all(&folder).map_err(|e| e.to_string())?;
        let turn = std::fs::OpenOptions::new().create(true).truncate(false).read(true).write(true).open(folder.join("numbers.lock")).map_err(|e| e.to_string())?;
        // A file system without locks still counts, one command at a time.
        turn.lock().or_else(|e| if e.kind() == std::io::ErrorKind::Unsupported { Ok(()) } else { Err(format!("numbers.lock: {e}")) })?;
        let folders = folders(ws);
        let (file, key) = (folder.join("numbers.json"), format!("{}{}", prefix.trim(), folders[0].trim_end_matches("/features")));
        let mut own = if file.exists() { read_json(&file)?.at(&key).clone() } else { J::Null };
        if own.is_null() {
            own = json!({ "main": "", "P": 0, "F": 0, "PRF": 0, "given": {} });
        }
        let mut n = Numbers { main: vec![], file, key, own, _turn: turn };
        if let Some(main) = main_branch(root) {
            n.main = items_at(root, &main, &folders);
            if n.own.s("main") != main {
                for id in ever(root, n.own.s("main"), &main, &folders) {
                    n.used(&id);
                    n.own["given"].drop_key(&id);
                }
                n.own.put("main", main);
                n.save()?;
            }
        }
        Ok(n)
    }

    /// Counts an id as used, whoever gave it.
    fn used(&mut self, id: &str) {
        if let Some((kind, n)) = read_id(id) {
            if self.own.at(acronym(kind)).as_u64().unwrap_or(0) < n {
                self.own.put(acronym(kind), n);
            }
        }
    }

    /// The commit of main its items were read from, or "".
    pub fn main_commit(&self) -> &str {
        self.own.s("main")
    }

    fn save(&self) -> Fail<()> {
        let mut all = if self.file.exists() { read_json(&self.file)? } else { json!({}) };
        all.put(&self.key, self.own.clone());
        write_json(&self.file, &all)
    }

    /// Counts the ids a worktree already has, so that no new one repeats them.
    pub fn seen(&mut self, items: &[Item]) {
        items.iter().for_each(|i| self.used(&render(i.kind, i.n)));
    }

    /// Whether another item has the id, on main or in a worktree of this computer.
    pub fn taken(&self, id: &str, slug: &str) -> bool {
        let given = self.own["given"].s(id);
        self.main.iter().any(|i| render(i.kind, i.n) == id && i.slug != slug) || (!given.is_empty() && given != slug)
    }

    /// Keeps an id that came from another computer.
    pub fn keep(&mut self, id: &str, slug: &str) -> Fail<()> {
        self.used(id);
        if !self.main.iter().any(|i| render(i.kind, i.n) == id) {
            self.own["given"].put(id, slug);
        }
        self.save()
    }

    /// The id of the item: the one main has for it, the one this computer already reserved for it, or the next.
    pub fn give(&mut self, kind: &'static str, slug: &str) -> Fail<String> {
        if let Some(i) = self.main.iter().find(|i| i.kind == kind && i.slug == slug) {
            return Ok(render(kind, i.n));
        }
        let given = self.own["given"].as_object().into_iter().flatten().find(|(id, s)| s.as_str() == Some(slug) && number(kind, id).is_some());
        if let Some((id, _)) = given {
            return Ok(id.clone());
        }
        let id = render(kind, self.own.at(acronym(kind)).as_u64().unwrap_or(0) + 1);
        self.keep(&id, slug)?;
        Ok(id)
    }
}

// What the worktree has ---------------------------------------------------------------------------------------------

/// The number in a versioned file of the workspace, with the file.
fn item_of(path: &Path) -> Option<(Item, PathBuf)> {
    let body = read_text(path).ok()?;
    let id = if path.extension()? == "md" { body.split(GENERATED_MARK).nth(1)? } else { &body }.lines().find_map(id_in)?.to_string();
    Some((item(&id, stem(&text(path)))?, path.into()))
}

/// Every numbered file of the workspace that is not as main has it, and its proposals' records.
pub fn here(ws: &Workspace, main: &str) -> Vec<(Item, PathBuf)> {
    let docs = [ws.doc("features"), ws.doc("proposals")];
    let folders = folders(ws);
    let listed = |args: &[&str]| {
        let mut all = args.to_vec();
        all.extend(["--", folders[0].as_str(), folders[1].as_str()]);
        git(&ws.root, &all)
    };
    let changed = (!main.is_empty()).then(|| Some(listed(&["-c", "core.quotePath=false", "diff", "--name-only", "--relative", "--no-renames", "--diff-filter=d", main])? + &listed(&["ls-files", "-o", "--exclude-standard"])?)).flatten();
    let files: Vec<PathBuf> = match changed {
        Some(l) => l.lines().map(|f| ws.root.join(f)).collect(),
        None => {
            let mut all: Vec<PathBuf> = names(&docs[1]).iter().map(|f| docs[1].join(f)).collect();
            for f in names(&docs[0]) {
                all.push(docs[0].join(&f).join(format!("{f}.json")));
                all.extend(names(&docs[0].join(&f).join("proofs")).iter().map(|x| docs[0].join(&f).join("proofs").join(x)));
            }
            all
        }
    };
    let records = ws.dir.join("proposals");
    files.iter().filter(|f| f.file_name().is_some_and(|n| n != "index.json")).filter_map(|f| item_of(f)).chain(names(&records).iter().filter(|f| f.ends_with(".json") && !f.ends_with(".demonstrations.json")).filter_map(|f| {
        let p = read_json(&records.join(f)).ok()?;
        Some((item(p.s("id"), p.s("slug"))?, records.join(f)))
    })).collect()
}

/// Puts another id in a file that has one.
fn renumber(path: &Path, from: &str, to: &str) -> Fail<()> {
    let body = read_text(path)?;
    let (kept, own, before) = match body.find(GENERATED_MARK) {
        Some(at) if path.extension().is_some_and(|e| e == "md") => (&body[..at], &body[at..], format!("\n{ID_MARK}")),
        _ => ("", &body[..], "\n  \"id\": \"".into()),
    };
    write(path, format!("{kept}{}", own.replacen(&format!("{before}{from}"), &format!("{before}{to}"), 1)))
}

/// Gives the next free number to each item whose number main has for another one, and says what changed:
/// `[{kind, slug, from, to}]`. The number is a label: no approval, proof or reference has it.
pub fn settle(ws: &Workspace) -> Fail<Vec<J>> {
    if !ws.exists() {
        return Ok(vec![]);
    }
    let mut n = Numbers::open(ws)?;
    let main = n.main_commit().to_string();
    let ours = here(ws, &main);
    n.seen(&ours.iter().map(|x| x.0.clone()).collect::<Vec<_>>());
    let mut told: Vec<J> = vec![];
    for (i, path) in &ours {
        let clash = n.main.iter().any(|m| m.kind == i.kind && ((m.n == i.n) != (m.slug == i.slug)));
        if !clash {
            continue;
        }
        let (from, to) = (render(i.kind, i.n), n.give(i.kind, &i.slug)?);
        renumber(path, &from, &to)?;
        if i.kind == "feature" {
            ws.renumber_in_map(&i.slug, &to)?;
        }
        let change = json!({ "kind": i.kind, "slug": i.slug, "from": from, "to": to });
        if !told.contains(&change) {
            told.push(change);
        }
    }
    n.save()?;
    Ok(told)
}

// The first conversion ----------------------------------------------------------------------------------------------

/// The place of every file in the order it entered the repository, whatever its name and folder were then.
fn entries(ws: &Workspace) -> Fail<HashMap<String, usize>> {
    if git(&ws.root, &["rev-parse", "--verify", "--quiet", "HEAD"]).is_none() {
        return Ok(HashMap::new());
    }
    let log = git(&ws.root, &["-c", "core.quotePath=false", "log", "--reverse", "-m", "--first-parent", "--relative", "-M30%", "-l0", "--name-status", "--format=tformat:commit"]).ok_or("git log failed, and the order of the ids comes from it")?;
    let (mut at, mut out) = (0, HashMap::new());
    for l in log.lines() {
        let parts: Vec<&str> = l.split('\t').collect();
        match parts[..] {
            ["commit"] => at += 1,
            [k, from, to] if k.starts_with('R') => {
                let was = out.remove(from).unwrap_or(at);
                out.insert(to.to_string(), was);
            }
            ["A", f] => {
                out.entry(f.to_string()).or_insert(at);
            }
            ["D", f] => {
                out.remove(f);
            }
            _ => {}
        }
    }
    Ok(out)
}

/// The items `(kind, slug, file from the root)` in the order they entered the repository, a tie by slug. What git does not
/// have yet is last.
pub fn in_order(ws: &Workspace, mut items: Vec<(&'static str, String, String)>) -> Fail<Vec<(&'static str, String)>> {
    let entered = entries(ws)?;
    let place = |f: &str| entered.get(f).copied().unwrap_or(usize::MAX);
    items.sort_by(|a, b| place(&a.2).cmp(&place(&b.2)).then_with(|| locale_cmp(&a.1, &b.1)));
    Ok(items.into_iter().map(|(kind, slug, _)| (kind, slug)).collect())
}
