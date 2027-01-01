//! Running the pairs of model and subject of a proof run: several at once, each thread with processes of its own for the
//! code, and reusing the result of a pair whose subject names its sources and in which nothing changed.

use super::config::JOBS_ACCEPTS;
use super::runner::{rows, Code, Runners, INSIDE};
use super::{env, names, now, read, read_json, write};
use crate::choose::TOOLS;
use crate::js::{canonical, hash_of, json, sha256_hex, Get, Map, Set, J};
use crate::oracle::Oracle;
use crate::pipeline::prove::{outcome, work, Listed, Pair};
use crate::pipeline::Fail;
use crate::tools;
use crate::verify::Options;
use regex::Regex;
use std::collections::{BTreeMap, HashMap, VecDeque};
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::Mutex;

/// How many pairs run at once: `--jobs`, else `proofs.jobs`, else half the cores (at least 1).
pub fn jobs(flag: Option<&str>, configured: Option<u64>, cores: Option<u64>) -> Fail<usize> {
    if let Some(f) = flag {
        let n = f.parse::<usize>().ok().filter(|n| *n > 0 && f == n.to_string());
        return n.ok_or_else(|| format!("--jobs accepts {JOBS_ACCEPTS}, not \"{}\"", if f == "true" { "" } else { f }));
    }
    let cores = match cores {
        Some(n) => n as usize,
        None if env(INSIDE).is_some() => 1,
        None => std::thread::available_parallelism().map_or(1, |n| n.get()),
    };
    Ok(configured.map_or((cores / 2).max(1), |n| n as usize))
}

/// What a proof run runs with.
pub struct Setup<'a> {
    pub models: &'a J,
    pub code: BTreeMap<String, Code>,
    pub jobs: usize,
    pub root: PathBuf,
    /// Where results are kept to reuse: this index, and one file with the tests of each pair in the folder of its name.
    pub store: PathBuf,
    pub fresh: bool,
    /// Called with the number of runs of the code, every hundred of them.
    pub progress: &'a (dyn Fn(u64) + Sync),
    /// Runs a driven scenario or a property.
    pub drive: &'a dyn Fn(&J) -> J,
}

/// What the code answered in a run, by subject and by input (as canonical text).
pub type Answers = HashMap<String, HashMap<String, J>>;

/// What a run gives: the outcomes in the order of the list, the charts by model, what the code answered, and the tests of
/// each pair, `{proofs: [{slug, check}], model, subject, reusedFrom?, rows}`.
pub struct Ran {
    pub outcomes: Vec<J>,
    pub charts: J,
    pub answers: Answers,
    pub tests: Vec<J>,
}

/// Runs the proofs. `draw` asks for the diagram of each state machine the proposal's own proofs check.
pub fn run(set: &[Listed], s: &Setup, draw: bool) -> Fail<Ran> {
    let work = work(set, s.models, &s.code.keys().cloned().collect::<Vec<_>>());
    let mut outcomes: Vec<(usize, J)> = work.known.iter().map(|(i, r)| (*i, outcome(set[*i], r, &J::Null))).collect();
    outcomes.extend(work.driven.iter().map(|&i| (i, outcome(set[i], &(s.drive)(set[i].0), &J::Null))));
    let list: Vec<Todo> = work
        .pairs
        .iter()
        .map(|p| {
            let proofs: Vec<&J> = p.proofs.iter().map(|&i| set[i].0).collect();
            let drawn = p.proofs.iter().filter(|&&i| draw && set[i].1 == "proposal" && set[i].0.at("check").s("kind") == "machine").map(|&i| set[i].0.s("slug").to_string()).collect();
            Todo { name: format!("{}/{}", p.model, p.subject), model: s.models.at(&p.model), code: &s.code[&p.subject], proofs, drawn }
        })
        .collect();
    let mut store = Store::open(s);
    let mut results: Vec<Option<J>> = vec![];
    for t in &list {
        let kept = store.find(t); // also when fresh: it notes what the pair depends on before the code runs
        results.push(kept.filter(|_| !s.fresh));
    }
    let todo: Vec<usize> = (0..list.len()).filter(|&i| results[i].is_none()).collect();
    let (alone, shared): (Vec<usize>, Vec<usize>) = todo.iter().partition(|&&i| list[i].code.exclusive);
    let runs = AtomicU64::new(0);
    let ran = || {
        let n = runs.fetch_add(1, Ordering::Relaxed) + 1;
        if n.is_multiple_of(100) {
            (s.progress)(n);
        }
    };
    for (queue, jobs) in [(shared, s.jobs), (alone, 1)] {
        for (i, r) in at_once(queue, jobs, &list, &ran)? {
            results[i] = Some(r);
        }
    }
    let results: Vec<J> = results.into_iter().map(|r| r.expect("every pair ran")).collect();
    store.keep(&list, &todo, &results)?;
    let (mut charts, mut answers, mut tests) = (json!({}), Answers::new(), vec![]);
    for ((p, t), r) in work.pairs.iter().zip(&list).zip(results) {
        for x in r.list("outcomes") {
            let i = *p.proofs.iter().find(|&&i| set[i].0["slug"] == x["proof"]).expect("a proof of the pair");
            outcomes.push((i, outcome(set[i], x, r.at("reusedFrom"))));
        }
        if r.has("chart") && !charts.has(&p.model) {
            charts.put(&p.model, r["chart"].clone());
        }
        let table = answers.entry(p.subject.clone()).or_default();
        table.extend(r.list("rows").iter().map(|x| (canonical(x.at("input")), x.clone())));
        // One that could not run on this machine is no test.
        let rows: J = r.list("rows").iter().filter(|x| !x.has("setup")).cloned().collect();
        let proofs: Vec<J> = t.proofs.iter().map(|x| json!({ "slug": x["slug"], "check": x["check"] })).collect();
        tests.push(json!({ "proofs": proofs, "model": t.model, "subject": p.subject }).with_if(r.has("reusedFrom"), "reusedFrom", r.at("reusedFrom").clone()).with("rows", rows));
    }
    outcomes.sort_by_key(|x| x.0);
    Ok(Ran { outcomes: outcomes.into_iter().map(|x| x.1).collect(), charts, answers, tests })
}

struct Todo<'a> {
    name: String,
    model: &'a J,
    code: &'a Code,
    proofs: Vec<&'a J>,
    drawn: Vec<String>,
}

fn at_once(queue: Vec<usize>, jobs: usize, list: &[Todo], ran: &(dyn Fn() + Sync)) -> Fail<Vec<(usize, J)>> {
    let threads = jobs.min(queue.len());
    let (queue, done) = (Mutex::new(VecDeque::from(queue)), Mutex::new((vec![], None::<String>)));
    let work = || {
        let mut runners = Runners::default();
        loop {
            let next = queue.lock().expect("the queue").pop_front();
            let Some(i) = next else { return };
            let r = one(&list[i], &mut runners, ran);
            let mut done = done.lock().expect("the results");
            match r {
                Ok(r) => done.0.push((i, r)),
                Err(e) => {
                    queue.lock().expect("the queue").clear();
                    done.1.get_or_insert(e);
                }
            }
        }
    };
    std::thread::scope(|t| {
        for _ in 0..threads {
            // Room for the deepest recursion LSL allows.
            std::thread::Builder::new().stack_size(256 << 20).spawn_scoped(t, work).expect("a thread");
        }
    });
    let (results, failed) = done.into_inner().expect("the results");
    failed.map_or(Ok(results), Err)
}

/// One pair: `{outcomes, chart?, rows}`.
fn one(t: &Todo, runners: &mut Runners, ran: &(dyn Fn() + Sync)) -> Fail<J> {
    let options = Options { tools: TOOLS.map(String::from).to_vec(), cases: t.code.cases.clone(), only_cases: t.code.only_cases, ..Options::default() };
    let mut pair = Pair::new(t.model, &t.proofs, &t.drawn, &options)?;
    let (mut oracle, mut seen) = (Oracle::default(), vec![]);
    loop {
        if let Ok(done) = pair.run(&mut oracle) {
            return Ok(done.with("rows", seen));
        }
        if oracle.solve.is_empty() {
            let need = std::mem::take(&mut oracle.need);
            let got = runners.run(t.code, &need, ran)?;
            oracle.answer(rows(&got));
            seen.extend(got);
        } else {
            let printed = tools::run(&oracle.solve)?;
            oracle.solved(&printed);
        }
    }
}

// Reusing the pairs in which nothing changed -------------------------------------------------------------------------

/// The files a pattern names, relative to `root` with `/`, sorted: `*` and `?` stay in one folder, `**` crosses them.
pub fn files_matching(root: &Path, pattern: &str) -> Vec<String> {
    let path = pattern.replace('\\', "/");
    let parts: Vec<&str> = path.strip_prefix("./").unwrap_or(&path).split('/').filter(|s| !s.is_empty()).collect();
    let drive = pattern.as_bytes().first().is_some_and(u8::is_ascii_alphabetic) && pattern[1..].starts_with(':');
    if drive || pattern.starts_with('/') || parts.contains(&"..") || parts.is_empty() {
        return vec![]; // only the repository's own files
    }
    let mut re = String::from("^");
    for (i, s) in parts.iter().enumerate() {
        let last = i == parts.len() - 1;
        if *s == "**" {
            re += if last { ".+" } else { "(?:[^/]+/)*" };
            continue;
        }
        let mut star = false;
        for c in s.chars() {
            match c {
                '*' if star => {}
                '*' => re += "[^/]*",
                '?' => re += "[^/]",
                c => re += &regex::escape(&c.to_string()),
            }
            star = c == '*';
        }
        re += if last { "" } else { "/" };
    }
    let re = Regex::new(&(re + "$")).expect("a pattern");
    let fixed: Vec<&str> = parts[..parts.len() - 1].iter().copied().take_while(|s| !s.contains(['*', '?'])).collect();
    fn walk(root: &Path, dir: &str, parts: &[&str], re: &Regex, out: &mut Vec<String>) {
        for name in names(&root.join(dir)) {
            let path = if dir.is_empty() { name.clone() } else { format!("{dir}/{name}") };
            // Installed packages and git's own files count only when the pattern names them.
            if root.join(&path).is_dir() {
                if !["node_modules", ".git"].contains(&name.as_str()) || parts.contains(&name.as_str()) {
                    walk(root, &path, parts, re, out);
                }
            } else if re.is_match(&path) {
                out.push(path);
            }
        }
    }
    let mut out = vec![];
    walk(root, &fixed.join("/"), &parts, &re, &mut out);
    out.sort();
    out
}

/// This build of Lastro: another one is another engine.
fn engine() -> String {
    std::env::current_exe().ok().and_then(|p| read(&p).ok()).map(|b| sha256_hex(&b)).unwrap_or_default()
}

struct Store<'a> {
    s: &'a Setup<'a>,
    pairs: Map<String, J>,
    engine: String,
    hashes: HashMap<String, String>,
    listed: HashMap<String, Vec<String>>,
    /// Read before the code runs: a file edited meanwhile must not be taken for the one that was proved.
    keys: HashMap<String, Option<String>>,
}

impl<'a> Store<'a> {
    fn open(s: &'a Setup<'a>) -> Self {
        let pairs = read_json(&s.store).ok().and_then(|f| f.at("pairs").as_object().cloned()).unwrap_or_default();
        Store { s, pairs, engine: String::new(), hashes: HashMap::new(), listed: HashMap::new(), keys: HashMap::new() }
    }

    /// What the pair's result depends on; None when it must run: no sources, or one that names no file.
    fn key(&mut self, t: &Todo) -> Option<String> {
        let c = t.code;
        if c.sources.is_empty() {
            return None;
        }
        let root = &self.s.root;
        let mut found: Vec<String> = vec![];
        for p in &c.sources {
            let l = self.listed.entry(p.clone()).or_insert_with(|| files_matching(root, p));
            if l.is_empty() {
                return None;
            }
            found.extend(l.iter().cloned());
        }
        found.sort();
        found.dedup();
        let hash = |f: &Path| read(f).ok().map(|b| sha256_hex(&b));
        let mut sources = vec![];
        for f in found {
            let h = self.hashes.entry(f.clone()).or_insert_with(|| hash(&root.join(&f)).unwrap_or_default());
            sources.push(json!([f, h]));
        }
        if self.engine.is_empty() {
            self.engine = engine();
        }
        let mut proofs: Vec<J> = t.proofs.iter().map(|x| json!({ "id": x["slug"], "check": x["check"], "lean": x.at("lean") })).collect();
        proofs.sort_by(|a, b| a.s("id").cmp(b.s("id")));
        let subject = json!({ "module": c.label, "export": c.export, "code": hash(&c.module), "sources": c.sources, "exclusive": c.exclusive }).with_if(!c.cases.is_empty() || c.only_cases, "cases", json!([c.cases, c.only_cases]));
        Some(hash_of(&json!({ "engine": self.engine, "subject": subject, "sources": sources, "model": t.model, "proofs": proofs, "drawn": t.drawn })))
    }

    /// The file with the tests of a pair's kept result.
    fn tests(&self, pair: &str) -> PathBuf {
        self.s.store.with_extension("").join(format!("{}.json", &sha256_hex(pair.as_bytes())[..16]))
    }

    fn find(&mut self, t: &Todo) -> Option<J> {
        let key = self.key(t);
        self.keys.insert(t.name.clone(), key.clone());
        let kept = self.pairs.get(&t.name)?;
        if key.is_none() || kept.at("key").as_str() != key.as_deref() {
            return None;
        }
        // Written before the index, for the same key: without them the pair runs again.
        let tests = read_json(&self.tests(&t.name)).ok().filter(|x| x["key"] == kept["key"])?;
        let outcomes: Vec<J> = kept.list("outcomes").iter().map(|x| x.clone().with("passed", true)).collect();
        Some(json!({ "outcomes": outcomes, "rows": tests["rows"], "reusedFrom": kept["at"] }).with_if(kept.has("chart"), "chart", kept.at("chart").clone()))
    }

    fn keep(&mut self, list: &[Todo], ran: &[usize], results: &[J]) -> Fail<()> {
        let mut changed = false;
        for &i in ran {
            let (t, r) = (&list[i], &results[i]);
            let outcomes = r.list("outcomes");
            let key = self.keys.get(&t.name).cloned().flatten();
            if key.is_some() && outcomes.len() == t.proofs.len() && outcomes.iter().all(|x| x.filled("passed")) {
                let short = |x: &J| json!({ "proof": x["proof"], "verdict": x["verdict"] }).with_if(x.filled("note"), "note", x.at("note").clone());
                write(&self.tests(&t.name), json!({ "key": key, "rows": r["rows"] }).to_string() + "\n")?;
                let kept = json!({ "key": key, "at": now(), "outcomes": outcomes.iter().map(short).collect::<Vec<_>>() }).with_if(r.has("chart"), "chart", r.at("chart").clone());
                self.pairs.insert(t.name.clone(), kept);
            } else if self.pairs.shift_remove(&t.name).is_none() {
                continue;
            } else {
                let _ = std::fs::remove_file(self.tests(&t.name));
            }
            changed = true;
        }
        if !changed {
            return Ok(());
        }
        let tmp = self.s.store.with_extension(format!("json.{}.tmp", std::process::id()));
        write(&tmp, json!({ "lastro": "reuse/v2", "pairs": self.pairs }).to_string() + "\n")?;
        std::fs::rename(&tmp, &self.s.store).map_err(|e| format!("{}: {e}", self.s.store.display()))
    }
}


#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn patterns_name_the_repositorys_own_files() {
        let root = Path::new(env!("CARGO_MANIFEST_DIR"));
        assert_eq!(files_matching(root, "./src/l?b.rs"), ["src/lib.rs"]);
        assert!(files_matching(root, "src/**/*.rs").contains(&"src/host/mod.rs".into()));
        assert_eq!(files_matching(root, "**/main.rs"), Vec::<String>::new());
        assert!(files_matching(root, "../**").is_empty() && files_matching(root, "C:/x").is_empty());
        assert!(jobs(Some("0"), None, None).unwrap_err().contains("--jobs accepts") && jobs(None, Some(3), None) == Ok(3));
    }
}
