//! The workspace on disk. What is versioned is `.lastro.yaml` at the root and the `docs/` folder next to `.lastro/`
//! (`docs` in `.lastro.yaml` names another); the whole of `.lastro/` is each machine's work in progress.
//!
//! ```text
//! .lastro.yaml                                   what people decide: language, review, proofs, docs, plugin...
//! docs/models/M-<name>.json                      one model per file
//! docs/subjects/S-<name>.json                    one subject per file: its name, module and export
//! docs/features/index.json                       the feature map: each feature, its surfaces and dependencies
//! docs/features/<slug>/<slug>.json               a feature: id, slug, name, description, history
//! docs/features/<slug>/demonstrations/           the demonstrations of its current state
//! docs/features/<slug>/proofs/<proof>.json       one file per regression proof
//! docs/proposals/<slug>.md                       a proposal's id, prose and intents, and what it changed once applied
//! docs/demonstrations/D-<kind>.md                how this repository demonstrates one kind (its guide)
//! .lastro/proposals/<slug>.json                  a proposal's record: intents, review, proofs
//! .lastro/proposals/<slug>.summary.md            its summary, for the pull request
//! .lastro/proposals/<slug>.runs.jsonl            every prove run, one JSON line each
//! .lastro/tests/<slug>/<run>.jsonl               the tests of a prove run: one JSON line per model and subject
//! .lastro/proposals/<slug>.stages.jsonl          every change of stage, one JSON line each
//! .lastro/proposals/<slug>.demonstrations.json   its demonstrations and the steps tried
//! .lastro/demonstrations/setup.json              the repository's demonstration tools and their status
//! .lastro/demonstrations/<slug>/                 the files of a proposal's demonstrations
//! .lastro/docs/                                  before and after snapshots
//! .lastro/llm/                                   the requests handed to the calling agent, and its answers
//! .lastro/worktrees/<slug>/                      in the main checkout, what `lastro worktree` opened
//! ```
//!
//! Files from before ids had numbers have the prefixed slug in their names (`F-<slug>.json`, `P-<slug>.json`). They are
//! read as if they had the names above, and get them when they are written.

use super::numbers::{here, in_order, Numbers};
use super::{append, config, git, names, now, read, read_json, read_text, relative, resolve, text, write, write_json};
use crate::js::{compact, is_slug, json, pretty, trim, Get, Map, Set, J};
use crate::pipeline::bundle::{modern_file, File};
use crate::pipeline::proposal::{read_policy, stage, STAGES};
use crate::pipeline::{ids, language, summary, Fail};
use std::path::{Path, PathBuf};
use std::sync::Mutex;

/// Files of the old workspace format, which this version refuses.
const LEGACY: [&str; 3] = ["intents.json", "spec.json", "proof.json"];
const RECORDS: [&str; 4] = [".json", ".runs.jsonl", ".stages.jsonl", ".summary.md"];

pub struct Workspace {
    pub dir: PathBuf,
    /// The folder that holds it: the one module paths are relative to.
    pub root: PathBuf,
    /// The last docs folder read: a `.lastro.yaml` caught half-written keeps the one before.
    docs: Mutex<String>,
}

/// A subject's keys in the order its file has them, without the ones that are not set.
fn subject(r: &J) -> J {
    json!({ "module": r["module"] })
        .with_if(r.filled("export"), "export", r.at("export").clone())
        .with_if(r.has("sources"), "sources", r.at("sources").clone())
        .with_if(r.has("exclusive"), "exclusive", r.at("exclusive").clone())
        .with_if(r.has("cases"), "cases", r.at("cases").clone())
        .with_if(r.has("onlyCases"), "onlyCases", r.at("onlyCases").clone())
}

/// A feature's file: every field but its proofs and its links, which have files of their own.
fn feature_file(f: &J) -> J {
    json!({ "id": f["id"], "slug": f["slug"], "name": f["name"], "description": f["description"], "history": f.list("history") }).with_if(f.filled("language"), "language", f.at("language").clone())
}

/// A feature as the map has it.
fn map_entry(f: &J) -> J {
    json!({ "id": f["id"], "slug": f["slug"], "name": f["name"], "surfaces": f.list("surfaces"), "dependsOn": f.list("dependsOn") })
}

/// The feature map: every feature in slug order.
fn index(mut entries: Vec<J>) -> J {
    entries.sort_by(|a, b| a.s("slug").cmp(b.s("slug")));
    json!({ "features": entries })
}

/// A proof as its feature's folder stores it: the folder names the feature, so the file does not.
fn proof_file(x: &J) -> J {
    let mut o = json!({ "id": x["id"], "slug": x["slug"], "name": x["name"], "description": x["description"] }).with_if(x.filled("intent"), "intent", x.at("intent").clone());
    for k in ["model", "subject", "check"] {
        o.put(k, x[k].clone());
    }
    for k in ["lean", "because", "replaces", "status", "verdict", "evidence", "language"] {
        if x.filled(k) {
            o.put(k, x[k].clone());
        }
    }
    o
}

/// The line to log when a proposal is written: one for a new proposal and one for each change of stage.
pub fn stage_record(before: &J, after: &J, at: &str) -> Option<J> {
    let next = stage(after);
    if before.is_null() {
        return Some(next.with("at", at));
    }
    let prev = stage(before);
    if prev == next {
        return None;
    }
    let order = |s: &J| STAGES.iter().position(|x| *x == s.s("stage")).map_or(0, |i| i + 1);
    let back = order(&next) < order(&prev);
    Some(next.with("at", at).with_if(back, "back", true))
}

fn json_lines(p: &Path) -> Vec<J> {
    // A line being written right now does not parse yet: it is there at the next read.
    read_text(p).unwrap_or_default().lines().filter_map(|l| serde_json::from_str(l).ok()).collect()
}

/// A file read as it is written now, whatever its name was.
fn read_modern(p: &Path) -> Fail<J> {
    let mut v = read_json(p)?;
    ids::renamed(&mut v);
    Ok(v)
}

/// Puts the id right after the format's name, or first.
fn with_id(x: &mut J, id: String) {
    let at = usize::from(x.has("lastro"));
    if let Some(o) = x.as_object_mut() {
        o.shift_insert(at, "id".into(), id.into());
    }
}

fn remove(p: &Path) {
    let _ = if p.is_dir() { std::fs::remove_dir_all(p) } else { std::fs::remove_file(p) };
}

impl Workspace {
    pub fn open(dir: &Path) -> Self {
        Workspace { dir: dir.into(), root: dir.parent().unwrap_or(dir).into(), docs: Mutex::new("docs".into()) }
    }

    /// A path inside the workspace folder.
    pub fn file(&self, rel: &str) -> PathBuf {
        resolve(&self.dir, rel)
    }

    fn docs_name(&self) -> String {
        let mut last = self.docs.lock().unwrap_or_else(|e| e.into_inner());
        if let Ok(c) = self.project() {
            *last = if c.has("docs") { c.s("docs").into() } else { "docs".into() };
        }
        last.clone()
    }

    /// A path inside the versioned docs folder.
    pub fn doc(&self, rel: &str) -> PathBuf {
        resolve(&self.root, &format!("{}/{rel}", self.docs_name()))
    }

    // Configuration

    pub fn config_path(&self) -> PathBuf {
        self.root.join(config::FILE)
    }

    pub fn exists(&self) -> bool {
        self.config_path().exists()
    }

    fn read_config(&self) -> Fail<(J, Vec<String>)> {
        if self.exists() { config::read(&read_text(&self.config_path())?) } else { Ok((json!({}), vec![])) }
    }

    /// `.lastro.yaml` as read and validated, without defaults.
    pub fn project(&self) -> Fail<J> {
        Ok(self.read_config()?.0)
    }

    /// One warning for each unknown key of `.lastro.yaml`.
    pub fn warnings(&self) -> Vec<String> {
        self.read_config().map(|c| c.1).unwrap_or_default()
    }

    pub fn legacy(&self) -> Vec<&'static str> {
        LEGACY.into_iter().filter(|f| self.file(f).exists()).collect()
    }

    fn documents(&self, sub: &str, prefix: &str) -> Vec<String> {
        names(&self.doc(sub)).into_iter().filter(|f| f.starts_with(prefix) && f.ends_with(".json") && f.len() > prefix.len() + 5).collect()
    }

    pub fn models(&self) -> Fail<J> {
        let mut out = Map::new();
        for f in self.documents("models", "M-") {
            let m = read_json(&self.doc("models").join(f))?;
            out.insert(m.s("name").into(), m);
        }
        Ok(out.into())
    }

    pub fn subjects(&self) -> Fail<J> {
        let mut out = Map::new();
        for f in self.documents("subjects", "S-") {
            let s = read_json(&self.doc("subjects").join(&f))?;
            if s.get("sources").is_some_and(|l| !l.as_array().is_some_and(|l| l.iter().all(|x| x.as_str().is_some_and(|x| !x.is_empty())))) {
                return Err(format!("{f}: sources accepts a list of path patterns"));
            }
            if s.get("exclusive").is_some_and(|x| !x.is_boolean()) {
                return Err(format!("{f}: exclusive accepts true or false"));
            }
            if s.get("cases").is_some_and(|x| !x.as_str().is_some_and(|x| !x.is_empty())) {
                return Err(format!("{f}: cases accepts the path of a JSON file with a list of inputs"));
            }
            if s.get("onlyCases").is_some_and(|x| !x.is_boolean()) {
                return Err(format!("{f}: onlyCases accepts true or false"));
            }
            out.insert(s.s("name").into(), subject(&s));
        }
        Ok(out.into())
    }

    /// The configuration with its defaults: `{models, subjects, review, enforcement, jobs?, plugin?, drivers?, docs?, ...}`.
    pub fn config(&self) -> Fail<J> {
        if !self.exists() {
            return Err(format!("no workspace at {}: run `lastro init`", self.root.display()));
        }
        let raw = self.project()?;
        let enforcement = config::at(&raw, "proofs.enforcement").as_str().unwrap_or("required").to_string();
        let jobs = config::at(&raw, "proofs.jobs").clone();
        let mut c = json!({ "models": self.models()?, "subjects": self.subjects()?, "review": read_policy(&raw), "enforcement": enforcement }).with_if(!jobs.is_null(), "jobs", jobs);
        for k in ["plugin", "drivers", "docs", "demonstrations", "language"] {
            if raw.has(k) {
                c.put(k, raw[k].clone());
            }
        }
        Ok(c)
    }

    /// The configuration, or an empty one for a repository that has none yet.
    pub fn config_or_empty(&self) -> Fail<J> {
        if self.exists() {
            return self.config();
        }
        Ok(json!({ "models": self.models()?, "subjects": self.subjects()?, "review": read_policy(&J::Null), "enforcement": "required" }))
    }

    /// Writes each model and each subject to its file and deletes the files of the ones no longer there. A file whose
    /// content is the same is left alone, and `.lastro.yaml` is never touched.
    pub fn write_config(&self, models: &J, subjects: &J) -> Fail<()> {
        let sync = |sub: &str, prefix: &str, items: Vec<J>| -> Fail<()> {
            let mut keep = vec![];
            for v in items {
                let f = format!("{prefix}{}.json", v.s("name"));
                let path = self.doc(sub).join(&f);
                if read_text(&path).ok() != Some(pretty(&v) + "\n") {
                    write_json(&path, &v)?;
                }
                keep.push(f);
            }
            self.documents(sub, prefix).iter().filter(|f| !keep.contains(f)).for_each(|f| remove(&self.doc(sub).join(f)));
            Ok(())
        };
        sync("models", "M-", models.keys().iter().map(|k| models[k].clone()).collect())?;
        let named = |k: &String| {
            let mut o = json!({ "name": k });
            subject(&subjects[k]).as_object().into_iter().flatten().for_each(|(k, v)| o.put(k, v.clone()));
            o
        };
        sync("subjects", "S-", subjects.keys().iter().map(named).collect())
    }

    /// Sets one key of `.lastro.yaml`, creating the file.
    pub fn set_key(&self, key: &str, value: &J) -> Fail<()> {
        let have = if self.exists() { read_text(&self.config_path())? } else { String::new() };
        write(&self.config_path(), config::set(&have, key, value)?)
    }

    /// The project's language and what it gives; en-US without a workspace, a setting or a file that can be read.
    pub fn language(&self) -> J {
        language::resolve(self.project().unwrap_or_default().s("language"))
    }

    pub fn set_language(&self, tag: &str) -> Fail<J> {
        if !language::is_tag(tag) {
            return Err(format!("{tag} is not a BCP 47 tag, such as en-US or pt-BR"));
        }
        self.set_key("language", &language::normalize(tag).into())?;
        Ok(language::resolve(tag))
    }

    /// Starts the docs folder, with an empty feature map, and keeps the whole workspace folder out of git, once.
    pub fn init_docs(&self) -> Fail<()> {
        std::fs::create_dir_all(&self.dir).map_err(|e| e.to_string())?;
        if !self.index_path().exists() {
            write_json(&self.index_path(), &index(vec![]))?;
        }
        for sub in ["proposals", "models", "subjects", "demonstrations"] {
            std::fs::create_dir_all(self.doc(sub)).map_err(|e| e.to_string())?;
        }
        let path = self.root.join(".gitignore");
        let have = if path.exists() { read_text(&path)? } else { String::new() };
        let ws = self.dir.file_name().map(|n| n.to_string_lossy().into_owned()).unwrap_or_default();
        if have.lines().any(|l| trim(l).trim_start_matches('/').trim_end_matches('/') == ws) {
            return Ok(());
        }
        let gap = if have.is_empty() || have.ends_with('\n') { "" } else { "\n" };
        write(&path, format!("{have}{gap}{ws}/\n"))
    }

    // Features

    pub fn feature_dir(&self, f: &J) -> PathBuf {
        self.doc("features").join(f.s("slug"))
    }

    fn index_path(&self) -> PathBuf {
        self.doc("features").join("index.json")
    }

    fn map(&self) -> Fail<Vec<J>> {
        if self.index_path().exists() { Ok(read_modern(&self.index_path())?.list("features").to_vec()) } else { Ok(vec![]) }
    }

    /// The features, each with the proofs in its folder and its surfaces and dependencies from the map. Features are flat:
    /// only `<slug>/<slug>.json` directly under `features/` counts.
    pub fn features(&self) -> Fail<Vec<J>> {
        let (map, base) = (self.map()?, self.doc("features"));
        let mut out = vec![];
        for d in names(&base).into_iter().filter(|d| is_slug(d)) {
            let Some(file) = [format!("{d}.json"), format!("F-{d}.json")].iter().map(|f| base.join(&d).join(f)).find(|f| f.exists()) else { continue };
            let mut f = read_modern(&file)?;
            let links = map.iter().find(|e| e["slug"] == f["slug"]).unwrap_or(&J::Null);
            for k in ["surfaces", "dependsOn"] {
                if links.filled(k) {
                    f.put(k, links[k].clone());
                }
            }
            let folder = base.join(&d).join("proofs");
            let mut proofs = vec![];
            for x in names(&folder).into_iter().filter(|x| x.ends_with(".json")) {
                proofs.push(read_modern(&folder.join(x))?.with("feature", f["slug"].clone()));
            }
            proofs.sort_by(|a, b| a.s("slug").cmp(b.s("slug")));
            out.push(f.with("proofs", proofs));
        }
        Ok(out)
    }

    /// Gives the items with no id yet the one their file has, or a new one.
    fn number(&self, items: Vec<(&'static str, &mut J, PathBuf)>) -> Fail<()> {
        let mut left = vec![];
        for (kind, x, file) in items.into_iter().filter(|i| !i.1.filled("id")) {
            let id = if file.extension().is_some_and(|e| e == "md") { read_text(&file).map(|t| summary::id_of(&t).into()) } else { read_json(&file).map(|f| f.s("id").to_string()) }.unwrap_or_default();
            if ids::number(kind, &id).is_some() { with_id(x, id) } else { left.push((kind, x)) }
        }
        if left.is_empty() {
            return Ok(());
        }
        let mut n = Numbers::open(self)?;
        n.seen(&here(self, n.main_commit()).into_iter().map(|x| x.0).collect::<Vec<_>>());
        left.into_iter().try_for_each(|(kind, x)| {
            let id = n.give(kind, x.s("slug"))?;
            with_id(x, id);
            Ok(())
        })
    }

    /// Changes a feature's id in the map.
    pub fn renumber_in_map(&self, slug: &str, id: &str) -> Fail<()> {
        let mut map = self.map()?;
        map.iter_mut().filter(|e| e.s("slug") == slug).for_each(|e| with_id(e, id.into()));
        write_json(&self.index_path(), &index(map))
    }

    /// Writes a feature's folder, deleting the files of the proofs it no longer has, and its entry in the map. A new
    /// feature and new proofs get their ids here.
    pub fn write_feature(&self, f: &J) -> Fail<()> {
        let (dir, mut f) = (self.feature_dir(f), f.clone());
        let mut proofs = f.list("proofs").to_vec();
        let file = |x: &J| dir.join("proofs").join(format!("{}.json", x.s("slug")));
        let own = dir.join(format!("{}.json", f.s("slug")));
        let mut all = vec![("feature", &mut f, own.clone())];
        all.extend(proofs.iter_mut().map(|x| {
            let at = file(x);
            ("proof", x, at)
        }));
        self.number(all)?;
        let f = &f;
        write_json(&own, &feature_file(f))?;
        remove(&dir.join(format!("F-{}.json", f.s("slug"))));
        let mut keep = vec![];
        for x in &proofs {
            let name = format!("{}.json", x.s("slug"));
            write_json(&dir.join("proofs").join(&name), &proof_file(x))?;
            keep.push(name);
        }
        names(&dir.join("proofs")).iter().filter(|x| x.ends_with(".json") && !keep.contains(x)).for_each(|x| remove(&dir.join("proofs").join(x)));
        let mut map = self.map()?;
        map.retain(|e| e["slug"] != f["slug"]);
        map.push(map_entry(f));
        write_json(&self.index_path(), &index(map))
    }

    pub fn remove_feature(&self, f: &J) -> Fail<()> {
        remove(&self.feature_dir(f));
        let mut map = self.map()?;
        map.retain(|e| e["slug"] != f["slug"]);
        write_json(&self.index_path(), &index(map))
    }

    /// Replaces a feature's demonstrations with these files: the after of the proposal that changed it.
    pub fn write_demonstrations(&self, f: &J, files: &[PathBuf]) -> Fail<()> {
        let dir = self.feature_dir(f).join("demonstrations");
        remove(&dir);
        files.iter().try_for_each(|x| write(&dir.join(x.file_name().unwrap_or_default()), read(x)?))
    }

    // Demonstrations

    /// The folder of the demonstration guides, from the root.
    pub fn guides_folder(&self) -> Fail<String> {
        let c = self.project()?;
        Ok(config::at(&c, "demonstrations.guides").as_str().map_or_else(|| format!("{}/demonstrations", self.docs_name()), String::from))
    }

    pub fn demonstrations(&self, p: &J) -> Fail<J> {
        let path = self.kept(p, ".demonstrations.json");
        if path.exists() { read_modern(&path) } else { Ok(json!({ "proposal": p["slug"], "demonstrations": [] })) }
    }

    pub fn write_demonstration_set(&self, p: &J, set: &J) -> Fail<()> {
        self.adopt(p)?;
        write_json(&self.record(p, ".demonstrations.json"), set)
    }

    /// The repository's demonstration tools and their status.
    pub fn setup(&self) -> Fail<J> {
        let path = self.file("demonstrations/setup.json");
        if path.exists() { read_json(&path) } else { Ok(json!({ "tools": [] })) }
    }

    pub fn write_setup(&self, setup: &J) -> Fail<()> {
        write_json(&self.file("demonstrations/setup.json"), setup)
    }

    // Proposals

    pub fn proposals(&self) -> Fail<Vec<J>> {
        let dir = self.dir.join("proposals");
        let mut all = names(&dir).into_iter().filter(|f| f.ends_with(".json") && !f.ends_with(".demonstrations.json")).map(|f| {
            let mut p = ids::modern(read_json(&dir.join(f))?);
            if !p.filled("id") {
                // Its document may have it already, from the branch that converted the repository.
                let id = read_text(&self.document(&p)).map(|t| summary::id_of(&t).to_string()).unwrap_or_default();
                if !id.is_empty() {
                    with_id(&mut p, id);
                }
            }
            Ok(p)
        }).collect::<Fail<Vec<J>>>()?;
        all.sort_by(|a, b| a.s("slug").cmp(b.s("slug")));
        // One written now stands for its file from before.
        all.dedup_by(|b, a| a["slug"] == b["slug"]);
        Ok(all)
    }

    /// A proposal by id or slug; without one, the latest that is not applied or closed.
    pub fn proposal(&self, r: Option<&str>) -> Fail<J> {
        let mut all = self.proposals()?;
        match r {
            None => {
                all.retain(is_open);
                all.pop().ok_or_else(|| "no open proposal: run `lastro propose <prose-file>`".into())
            }
            Some(r) => ids::find(&all, "proposal", r).cloned().ok_or_else(|| format!("no proposal {r}")),
        }
    }

    /// One of a proposal's local files, by its ending.
    pub fn record(&self, p: &J, ext: &str) -> PathBuf {
        self.dir.join("proposals").join(format!("{}{ext}", p.s("slug")))
    }

    /// The same, where it is now: a file that still has its old name is there until it is written.
    fn kept(&self, p: &J, ext: &str) -> PathBuf {
        let (new, old) = (self.record(p, ext), self.dir.join("proposals").join(format!("P-{}{ext}", p.s("slug"))));
        if !new.exists() && old.exists() { old } else { new }
    }

    /// Gives a proposal's local files the names and the references of now.
    fn adopt(&self, p: &J) -> Fail<()> {
        for ext in RECORDS.iter().chain(&[".demonstrations.json"]) {
            let (old, new) = (self.kept(p, ext), self.record(p, ext));
            if old != new {
                write(&new, modern_file(&text(&new), read(&old)?))?;
                remove(&old);
            }
        }
        Ok(())
    }

    /// Its versioned document.
    pub fn document(&self, p: &J) -> PathBuf {
        self.doc("proposals").join(format!("{}.md", p.s("slug")))
    }

    /// The branch this worktree is on, unless it is the main one.
    fn branch(&self) -> Option<String> {
        let on = git(&self.root, &["symbolic-ref", "--quiet", "--short", "HEAD"])?.trim().to_string();
        let main = git(&self.root, &["symbolic-ref", "--quiet", "--short", "refs/remotes/origin/HEAD"]).unwrap_or_default();
        (!["main", "master"].contains(&on.as_str()) && main.trim() != format!("origin/{on}")).then_some(on)
    }

    /// Writes a proposal and its document, and logs its stage when it changed. Gives it as written: with its id, and
    /// the branch it is worked on.
    pub fn write_proposal(&self, p: &J) -> Fail<J> {
        self.adopt(p)?;
        let (mut p, path, doc) = (p.clone(), self.record(p, ".json"), self.document(p));
        let before = if path.exists() { read_json(&path)? } else { J::Null };
        if !p.filled("id") && before.filled("id") {
            with_id(&mut p, before.s("id").into());
        }
        self.number(vec![("proposal", &mut p, doc.clone())])?;
        if let Some(b) = self.branch().filter(|_| is_open(&p)) {
            p.put("branch", b);
        }
        write_json(&path, &p)?;
        write(&doc, summary::document(&p))?;
        remove(&self.doc("proposals").join(format!("P-{}.md", p.s("slug"))));
        if let Some(r) = stage_record(&before, &p, &now()) {
            append(&self.record(&p, ".stages.jsonl"), &compact(&r))?;
        }
        Ok(p)
    }

    /// Writes the proposal's file and document again with its id, or a new one when it has none. Nothing is logged.
    pub fn number_again(&self, p: &mut J) -> Fail<()> {
        self.number(vec![("proposal", p, PathBuf::new())])?;
        write_json(&self.record(p, ".json"), p)?;
        write(&self.document(p), summary::document(p))
    }

    /// Two proofs with one slug, from when a slug was unique only inside its feature.
    pub fn repeated_proof(&self) -> Option<String> {
        let mut seen = std::collections::HashSet::new();
        let base = self.doc("features");
        let all = names(&base).into_iter().flat_map(|f| names(&base.join(f).join("proofs")));
        all.map(|x| x.split_once(".F-").and_then(|(x, _)| x.strip_prefix("P-")).unwrap_or(x.trim_end_matches(".json")).to_string()).find(|x| !seen.insert(x.clone()))
    }

    /// Gives every feature, proof and proposal from before ids had numbers its number, by the order they entered the
    /// repository, and its files the names of now: how many of each changed. Nothing happens when all have one.
    pub fn convert(&self) -> Fail<J> {
        let (base, docs) = (self.doc("features"), self.doc("proposals"));
        let mut features: Vec<J> = self.features()?;
        let mut items = vec![];
        // The first proof keeps a slug that two features used; the others get their feature's name after it.
        let (mut seen, mut moved) = (std::collections::HashSet::new(), json!({}));
        for f in &mut features {
            let on = f.s("slug").to_string();
            let at = |file: String| relative(&self.root, &base.join(&on).join(file));
            if !f.filled("id") {
                items.push(("feature", on.clone(), at(format!("F-{on}.json"))));
            }
            for x in f.list_mut("proofs").iter_mut() {
                let slug = x.s("slug").to_string();
                let new = if seen.insert(slug.clone()) { slug.clone() } else { format!("{slug}-{on}") };
                if new != slug {
                    seen.insert(new.clone());
                    moved.put(&format!("P-{slug}.F-{on}"), new.clone());
                    x.put("slug", new.clone());
                }
                if !x.filled("id") {
                    items.push(("proof", new, at(format!("proofs/P-{slug}.F-{on}.json"))));
                }
            }
        }
        let bare = |f: &String| read_text(&docs.join(f)).is_ok_and(|t| summary::id_of(&t).is_empty());
        let old: Vec<String> = names(&docs).into_iter().filter(|f| f.ends_with(".md") && bare(f) && (f.starts_with("P-") || read_text(&docs.join(f)).is_ok_and(|t| t.contains(summary::GENERATED_MARK)))).collect();
        let slug = |f: &str| f.strip_prefix("P-").unwrap_or(f).trim_end_matches(".md").to_string();
        items.extend(old.iter().map(|f| ("proposal", slug(f), relative(&self.root, &docs.join(f)))));
        let mut given = json!({ "feature": {}, "proof": {}, "proposal": {} });
        if !items.is_empty() {
            let mut n = Numbers::open(self)?;
            n.seen(&here(self, n.main_commit()).into_iter().map(|x| x.0).collect::<Vec<_>>());
            for (kind, slug) in in_order(self, items)? {
                let id = n.give(kind, &slug)?;
                given[kind].put(&slug, id);
            }
        }
        for f in &mut features {
            let mut own = f.list("proofs").to_vec();
            let (id, mut any) = (given["feature"].s(f.s("slug")).to_string(), false);
            for x in own.iter_mut().filter(|x| !x.filled("id")) {
                with_id(x, given["proof"].s(x.s("slug")).into());
                any = true;
            }
            f.put("proofs", own);
            if !id.is_empty() {
                with_id(f, id);
                any = true;
            }
            if any {
                self.write_feature(f)?;
            }
        }
        for f in &old {
            let slug = slug(f);
            let body = summary::modern_document(&read_text(&docs.join(f))?, given["proposal"].s(&slug));
            remove(&docs.join(f));
            write(&docs.join(format!("{slug}.md")), body)?;
        }
        // The records of this machine, with the slugs that moved in what they retire.
        let mut records = 0;
        let dir = self.dir.join("proposals");
        for f in names(&dir).into_iter().filter(|f| f.starts_with("P-") && f.ends_with(".json") && !f.ends_with(".demonstrations.json")) {
            let mut p = ids::modern_with(read_json(&dir.join(&f))?, &moved);
            let id = read_text(&self.document(&p)).map(|t| summary::id_of(&t).to_string()).unwrap_or_default();
            self.adopt(&p)?;
            if id.is_empty() { self.number(vec![("proposal", &mut p, PathBuf::new())])? } else { with_id(&mut p, id) }
            write_json(&self.record(&p, ".json"), &p)?;
            records += 1;
        }
        let count = |kind: &str| given[kind].keys().len();
        Ok(json!({ "proposals": count("proposal"), "features": count("feature"), "proofs": count("proof"), "records": records }))
    }

    /// A proposal's local files, by their path inside the workspace folder.
    pub fn files_of(&self, p: &J) -> Fail<Vec<File>> {
        let mut out = vec![];
        for ext in RECORDS {
            let path = self.kept(p, ext);
            if path.exists() {
                let own = format!("proposals/{}{ext}", p.s("slug"));
                out.push(File { bytes: modern_file(&own, read(&path)?), path: own });
            }
        }
        let mut folders = vec![format!("docs/{}", p.s("slug")), format!("docs/P-{}", p.s("slug"))];
        while let Some(rel) = folders.pop() {
            for n in names(&self.file(&rel)) {
                let path = format!("{rel}/{n}");
                if self.file(&path).is_dir() {
                    folders.push(path);
                } else {
                    out.push(File { bytes: read(&self.file(&path))?, path });
                }
            }
        }
        Ok(out)
    }

    /// Replaces a proposal's local files with these, then writes its document again.
    pub fn replace_files(&self, p: &J, files: &[File]) -> Fail<()> {
        self.adopt(p)?;
        RECORDS.iter().chain(&[".receipt.md"]).for_each(|ext| remove(&self.record(p, ext)));
        remove(&self.tests_of(p));
        ["", "P-"].iter().for_each(|old| remove(&self.file(&format!("docs/{old}{}", p.s("slug")))));
        files.iter().try_for_each(|f| write(&self.file(&f.path), &f.bytes))?;
        write(&self.document(p), summary::document(p))
    }

    /// Every stage a proposal entered since its stages were logged, oldest first.
    pub fn stages(&self, p: &J) -> Vec<J> {
        self.log(p, ".stages.jsonl")
    }

    /// Every prove run of a proposal, oldest first.
    pub fn runs(&self, p: &J) -> Vec<J> {
        self.log(p, ".runs.jsonl")
    }

    fn log(&self, p: &J, ext: &str) -> Vec<J> {
        let mut l = json_lines(&self.kept(p, ext));
        l.iter_mut().for_each(ids::renamed);
        l
    }

    /// Logs a prove run with its time and commit, and keeps its tests: times live only here, never in hashed files.
    pub fn append_run(&self, p: &J, run: &J, tests: &[J]) -> Fail<()> {
        let commit = git(&self.root, &["rev-parse", "HEAD"]).map(|c| c.trim().to_string());
        let dirty = commit.is_some() && git(&self.root, &["status", "--porcelain"]).is_some_and(|s| !s.trim().is_empty());
        let n = self.runs(p).len() + 1;
        let mut r = json!({ "run": n, "at": now() }).with_if(commit.is_some(), "commit", commit).with_if(dirty, "dirty", true);
        for k in ["ok", "outcomes", "regressions", "notRun", "replacedStillPass", "unproved"] {
            r.put(k, run[k].clone());
        }
        self.adopt(p)?;
        if !tests.is_empty() {
            write(&self.tests_of(p).join(format!("{n}.jsonl")), tests.iter().map(|t| compact(t) + "\n").collect::<String>())?;
        }
        append(&self.record(p, ".runs.jsonl"), &compact(&r))
    }

    fn tests_of(&self, p: &J) -> PathBuf {
        self.file(&format!("tests/{}", p.s("slug")))
    }

    /// The recorded tests of one proof in a run, with the others of its model and subject: null when the run has none of
    /// it, None when the run recorded nothing.
    pub fn tests(&self, p: &J, run: u64, proof: &str) -> Option<J> {
        let all = read_text(&self.tests_of(p).join(format!("{run}.jsonl"))).ok()?;
        let slug = format!("\"slug\":{}", J::from(proof));
        let of = |l: &str| serde_json::from_str::<J>(l).ok().filter(|t| t.list("proofs").iter().any(|x| x.s("slug") == proof));
        // Only the line that can have it is read whole: a run may hold many megabytes.
        Some(all.lines().filter(|l| l.contains(&slug)).find_map(of).unwrap_or(J::Null))
    }

    /// Once the proposal is applied only the last run keeps its tests.
    pub fn keep_last_tests(&self, p: &J) {
        let (dir, last) = (self.tests_of(p), format!("{}.jsonl", self.runs(p).len()));
        names(&dir).iter().filter(|n| **n != last).for_each(|n| remove(&dir.join(n)));
    }

    /// Writes a proposal's summary and says where.
    pub fn write_summary(&self, p: &J, features: &[J]) -> Fail<String> {
        let path = self.record(p, ".summary.md");
        write(&path, summary::markdown(p, features, self.language().s("language")))?;
        Ok(text(&path))
    }

    /// Keeps the summary true after a review action, once a proof run wrote it.
    pub fn refresh_summary(&self, p: &J, features: &[J]) -> Fail<()> {
        if self.kept(p, ".summary.md").exists() {
            self.write_summary(p, features)?;
        }
        Ok(())
    }
}

/// Neither applied nor closed.
pub fn is_open(p: &J) -> bool {
    !["applied", "closed"].contains(&p.s("status"))
}
