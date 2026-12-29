//! The workspace on disk. What is versioned is `.lastro.yaml` at the root and the `docs/` folder next to `.lastro/`
//! (`docs` in `.lastro.yaml` names another); the whole of `.lastro/` is each machine's work in progress.
//!
//! ```text
//! .lastro.yaml                                   what people decide: language, review, proofs, docs, plugin...
//! docs/models/M-<name>.json                      one model per file
//! docs/subjects/S-<name>.json                    one subject per file: its name, module and export
//! docs/features/index.json                       the feature map: each feature, its surfaces and dependencies
//! docs/features/<slug>/F-<slug>.json             a feature: id, slug, name, description, history
//! docs/features/<slug>/demonstrations/           the demonstrations of its current state
//! docs/features/<slug>/proofs/P-<proof>.F-<slug>.json   one file per regression proof
//! docs/proposals/P-<slug>.md                     a proposal's prose and intents, and what it changed once applied
//! docs/demonstrations/D-<kind>.md                how this repository demonstrates one kind (its guide)
//! .lastro/proposals/P-<slug>.json                a proposal's record: intents, review, proofs
//! .lastro/proposals/P-<slug>.summary.md          its summary, for the pull request
//! .lastro/proposals/P-<slug>.runs.jsonl          every prove run, one JSON line each
//! .lastro/proposals/P-<slug>.stages.jsonl        every change of stage, one JSON line each
//! .lastro/proposals/P-<slug>.demonstrations.json its demonstrations and the steps tried
//! .lastro/demonstrations/setup.json              the repository's demonstration tools and their status
//! .lastro/demonstrations/<P>/                    the files of a proposal's demonstrations
//! .lastro/docs/                                  before and after snapshots
//! .lastro/llm/                                   the requests handed to the calling agent, and its answers
//! ```

use super::{append, config, git, names, now, read, read_json, read_text, resolve, text, write, write_json};
use crate::js::{compact, is_slug, json, pretty, trim, Get, Map, Set, J};
use crate::pipeline::bundle::File;
use crate::pipeline::proposal::{read_policy, stage, STAGES};
use crate::pipeline::{language, summary, Fail};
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

/// The feature map: every feature in id order.
fn index(mut entries: Vec<J>) -> J {
    entries.sort_by(|a, b| a.s("id").cmp(b.s("id")));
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
        if self.index_path().exists() { Ok(read_json(&self.index_path())?.list("features").to_vec()) } else { Ok(vec![]) }
    }

    /// The features, each with the proofs in its folder and its surfaces and dependencies from the map. Features are flat:
    /// only `<slug>/F-<slug>.json` directly under `features/` counts.
    pub fn features(&self) -> Fail<Vec<J>> {
        let (map, base) = (self.map()?, self.doc("features"));
        let mut out = vec![];
        for d in names(&base).into_iter().filter(|d| is_slug(d)) {
            let file = base.join(&d).join(format!("F-{d}.json"));
            if !file.exists() {
                continue;
            }
            let mut f = read_json(&file)?;
            let links = map.iter().find(|e| e["id"] == f["id"]).unwrap_or(&J::Null);
            for k in ["surfaces", "dependsOn"] {
                if links.filled(k) {
                    f.put(k, links[k].clone());
                }
            }
            let folder = base.join(&d).join("proofs");
            let mut proofs = vec![];
            for x in names(&folder).into_iter().filter(|x| x.ends_with(".json")) {
                proofs.push(read_json(&folder.join(x))?.with("feature", f["id"].clone()));
            }
            out.push(f.with("proofs", proofs));
        }
        Ok(out)
    }

    /// Writes a feature's folder, deleting the files of the proofs it no longer has, and its entry in the map.
    pub fn write_feature(&self, f: &J) -> Fail<()> {
        let dir = self.feature_dir(f);
        write_json(&dir.join(format!("F-{}.json", f.s("slug"))), &feature_file(f))?;
        let mut keep = vec![];
        for x in f.list("proofs") {
            let name = format!("{}.json", x.s("id"));
            write_json(&dir.join("proofs").join(&name), &proof_file(x))?;
            keep.push(name);
        }
        names(&dir.join("proofs")).iter().filter(|x| x.ends_with(".json") && !keep.contains(x)).for_each(|x| remove(&dir.join("proofs").join(x)));
        let mut map = self.map()?;
        map.retain(|e| e["id"] != f["id"]);
        map.push(map_entry(f));
        write_json(&self.index_path(), &index(map))
    }

    pub fn remove_feature(&self, f: &J) -> Fail<()> {
        remove(&self.feature_dir(f));
        let mut map = self.map()?;
        map.retain(|e| e["id"] != f["id"]);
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
        let path = self.record(p, ".demonstrations.json");
        if path.exists() { read_json(&path) } else { Ok(json!({ "proposal": p["id"], "demonstrations": [] })) }
    }

    pub fn write_demonstration_set(&self, p: &J, set: &J) -> Fail<()> {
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
        names(&dir).into_iter().filter(|f| f.ends_with(".json") && !f.ends_with(".demonstrations.json")).map(|f| read_json(&dir.join(f))).collect()
    }

    /// A proposal by id or slug; without one, the latest that is not applied or closed.
    pub fn proposal(&self, r: Option<&str>) -> Fail<J> {
        let mut all = self.proposals()?;
        match r {
            None => {
                all.retain(is_open);
                all.pop().ok_or_else(|| "no open proposal: run `lastro propose <prose-file>`".into())
            }
            Some(r) => all.into_iter().find(|p| p.s("id") == r || p.s("slug") == r).ok_or_else(|| format!("no proposal {r}")),
        }
    }

    /// One of a proposal's local files, by its ending.
    pub fn record(&self, p: &J, ext: &str) -> PathBuf {
        self.dir.join("proposals").join(format!("{}{ext}", p.s("id")))
    }

    /// Its versioned document.
    pub fn document(&self, p: &J) -> PathBuf {
        self.doc("proposals").join(format!("{}.md", p.s("id")))
    }

    /// Writes a proposal and its document, and logs its stage when it changed.
    pub fn write_proposal(&self, p: &J) -> Fail<()> {
        let path = self.record(p, ".json");
        let before = if path.exists() { read_json(&path)? } else { J::Null };
        write_json(&path, p)?;
        write(&self.document(p), summary::document(p))?;
        match stage_record(&before, p, &now()) {
            Some(r) => append(&self.record(p, ".stages.jsonl"), &compact(&r)),
            None => Ok(()),
        }
    }

    /// A proposal's local files, by their path inside the workspace folder.
    pub fn files_of(&self, p: &J) -> Fail<Vec<File>> {
        let mut out = vec![];
        for ext in RECORDS {
            let path = self.record(p, ext);
            if path.exists() {
                out.push(File { path: format!("proposals/{}{ext}", p.s("id")), bytes: read(&path)? });
            }
        }
        let mut folders = vec![format!("docs/{}", p.s("id"))];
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
        RECORDS.iter().chain(&[".receipt.md"]).for_each(|ext| remove(&self.record(p, ext)));
        remove(&self.file(&format!("docs/{}", p.s("id"))));
        files.iter().try_for_each(|f| write(&self.file(&f.path), &f.bytes))?;
        write(&self.document(p), summary::document(p))
    }

    /// Every stage a proposal entered since its stages were logged, oldest first.
    pub fn stages(&self, p: &J) -> Vec<J> {
        json_lines(&self.record(p, ".stages.jsonl"))
    }

    /// Every prove run of a proposal, oldest first.
    pub fn runs(&self, p: &J) -> Vec<J> {
        json_lines(&self.record(p, ".runs.jsonl"))
    }

    /// Logs a prove run with its time and commit: times live only here, never in hashed files.
    pub fn append_run(&self, p: &J, run: &J) -> Fail<()> {
        let commit = git(&self.root, &["rev-parse", "HEAD"]).map(|c| c.trim().to_string());
        let dirty = commit.is_some() && git(&self.root, &["status", "--porcelain"]).is_some_and(|s| !s.trim().is_empty());
        let mut r = json!({ "run": self.runs(p).len() + 1, "at": now() }).with_if(commit.is_some(), "commit", commit).with_if(dirty, "dirty", true);
        for k in ["ok", "outcomes", "regressions", "notRun", "replacedStillPass", "unproved"] {
            r.put(k, run[k].clone());
        }
        append(&self.record(p, ".runs.jsonl"), &compact(&r))
    }

    /// Writes a proposal's summary and says where.
    pub fn write_summary(&self, p: &J, features: &[J]) -> Fail<String> {
        let path = self.record(p, ".summary.md");
        write(&path, summary::markdown(p, features, self.language().s("language")))?;
        Ok(text(&path))
    }

    /// Keeps the summary true after a review action, once a proof run wrote it.
    pub fn refresh_summary(&self, p: &J, features: &[J]) -> Fail<()> {
        if self.record(p, ".summary.md").exists() {
            self.write_summary(p, features)?;
        }
        Ok(())
    }
}

/// Neither applied nor closed.
pub fn is_open(p: &J) -> bool {
    !["applied", "closed"].contains(&p.s("status"))
}
