//! `lastro`: the one command line, for people and for any agent, whatever language the code is in. Every command prints
//! one JSON object on stdout and keeps its state in the repository.
//!
//! Exit codes: 0 done · 1 not ok (pending review, contradictions, failing proofs) · 2 usage or error · 3 an AI's answer
//! is needed.

use super::ai::{ask, mode, Stop};
use super::evidence::{self, Context};
use super::pairs::{self, Answers, Ran, Setup};
use super::runner::Code;
use super::workspace::{is_open, Workspace};
use super::{absolute, capture, config, drive, env, now, read_json, read_text, review, reviewer, scan, share, text, ui, worktree, write};
use super::numbers::{settle, Numbers};
use crate::js::{canonical, compact, json, pretty, trim, Get, Set, J};
use crate::lsl::Env;
use crate::machine::{Exploration, MachineEvent, MachineRequest};
use crate::oracle::{Oracle, Row};
use crate::pipeline::ask::{self as asks, Ask};
use crate::pipeline::proposal::{self as prop, affects_of, passed_proofs, pending, stage};
use crate::pipeline::{bundle, catalog, chat, demonstrate, derive, ids, language, lifecycle, notation, prove, recorded, summary, survey, Fail};
use crate::tools;
use std::collections::BTreeMap;
use std::path::{Path, PathBuf};

const USAGE: &str = include_str!("../text/usage.txt");

/// Flags that never take a value.
const BOOLEAN: [&str; 12] = ["help", "failed", "stream", "fresh", "force", "submitter-cannot-approve", "quotes", "json", "surfaces", "serve", "hub", "strict"];

/// The commands that write the workspace: they first settle the numbers another item has on main.
const WRITES: [&str; 12] = ["draft", "propose", "link", "worktree", "snapshot", "bootstrap", "review", "demonstrate", "derive", "prove", "waive", "apply"];

/// An exit code and the answer.
type Done = (i32, J);
type Emit<'a> = &'a (dyn Fn(J) + Sync);

struct Args {
    /// What is not a flag.
    all: Vec<String>,
    flags: BTreeMap<String, String>,
}

impl Args {
    fn parse(argv: &[String]) -> Args {
        let (mut all, mut flags, mut i) = (vec![], BTreeMap::new(), 0);
        while i < argv.len() {
            match argv[i].strip_prefix("--") {
                None => all.push(argv[i].clone()),
                Some(k) => {
                    let value = argv.get(i + 1).filter(|v| !v.starts_with("--") && !BOOLEAN.contains(&k));
                    i += usize::from(value.is_some());
                    flags.insert(k.into(), value.cloned().unwrap_or_else(|| "true".into()));
                }
            }
            i += 1;
        }
        Args { all, flags }
    }

    fn flag(&self, k: &str) -> Option<&str> {
        self.flags.get(k).map(String::as_str)
    }

    fn on(&self, k: &str) -> bool {
        self.flags.contains_key(k)
    }

    /// The n-th argument after the command.
    fn rest(&self, n: usize) -> Option<&str> {
        self.all.get(n + 1).map(String::as_str)
    }

    /// The arguments after the command, from the n-th.
    fn from(&self, n: usize) -> &[String] {
        self.all.get(n + 1..).unwrap_or(&[])
    }

    fn number<T: std::str::FromStr>(&self, k: &str) -> Fail<Option<T>> {
        self.flag(k).map(|v| v.parse().map_err(|_| format!("--{k} accepts a whole number, not \"{v}\""))).transpose()
    }
}

/// A comma-separated list.
fn listed(s: &str) -> Vec<String> {
    s.split(',').map(trim).filter(|x| !x.is_empty()).map(String::from).collect()
}

fn usage_error<T>(why: impl Into<String>) -> Result<T, Stop> {
    Err(Stop::new(2, json!({ "error": why.into(), "usage": USAGE })))
}

fn stop<T>(code: i32, body: J) -> Result<T, Stop> {
    Err(Stop::new(code, body))
}

/// The entries of one command in the usage, with the general options after the last blank line.
fn usage_of(command: &str) -> Option<String> {
    let lines: Vec<&str> = USAGE.lines().collect();
    let end = lines.iter().rposition(|l| l.is_empty())?;
    let (mut entries, mut mine) = (vec![], false);
    for l in &lines[..end] {
        if let Some(e) = l.strip_prefix("  ").filter(|e| e.starts_with(|c: char| c.is_ascii_lowercase())) {
            mine = e == command || e.starts_with(&format!("{command} "));
        } else if !l.starts_with("   ") {
            mine = false;
        }
        if mine {
            entries.push(*l);
        }
    }
    (!entries.is_empty()).then(|| [entries, lines[end..].to_vec()].concat().join("\n"))
}

/// Runs one command and prints its answer; gives the exit code.
pub fn main(argv: &[String]) -> i32 {
    let streaming = argv.iter().any(|a| a == "--stream");
    let (code, body) = answer(argv, &|event| print_line(&event.to_string()));
    let plain = ["show", "help"].contains(&body.s("status")) && !argv.iter().any(|a| a == "--json");
    if plain {
        print_line(body.s(if body.s("status") == "help" { "usage" } else { "text" }));
    } else if streaming {
        let mut event = json!({ "event": "result" });
        body.as_object().into_iter().flatten().for_each(|(k, v)| event.put(k, v.clone()));
        print_line(&compact(&event));
    } else {
        print_line(&pretty(&body));
    }
    code
}

/// A reader that closed the pipe early is no error of the command.
fn print_line(s: &str) {
    use std::io::Write;
    let _ = std::io::stdout().lock().write_all(format!("{s}\n").as_bytes());
}

/// One command's exit code and answer. What people read of it comes in the project's language.
pub fn answer(argv: &[String], emit: Emit) -> Done {
    let args = Args::parse(&argv.iter().filter(|a| *a != "-h").cloned().collect::<Vec<_>>());
    let command = args.all.first().map_or("", String::as_str);
    // The usage, before anything reads or writes the workspace.
    if argv.iter().any(|a| a == "--help" || a == "-h") {
        let usage = if command.is_empty() { Some(USAGE.to_string()) } else { usage_of(command) };
        return match usage {
            Some(u) => (0, json!({ "status": "help", "usage": u }).with_if(!command.is_empty(), "command", command)),
            None => (2, json!({ "error": format!("unknown command {command}"), "usage": USAGE })),
        };
    }
    let ws = Workspace::open(&absolute(args.flag("dir").unwrap_or(".lastro")));
    let (code, mut body) = Command { args: &args, ws: &ws, emit }.run(command).unwrap_or_else(|s| (s.code, s.body));
    let lang = ws.language();
    let mut warnings = ws.warnings();
    warnings.extend(lang.at("warning").as_str().map(String::from));
    if !warnings.is_empty() {
        body.list_mut("warnings").extend(warnings.into_iter().map(J::from));
    }
    (code, language::body(lang.s("texts"), body))
}

/// Whether an argument is the path of a module, not a proposal.
fn is_module(x: Option<&str>) -> bool {
    x.is_some_and(|x| [".js", ".mjs", ".cjs", ".ts", ".dll", ".go"].iter().any(|e| x.ends_with(e)))
}

/// Feature proofs that are not regression tests yet, when there are any.
fn unsettled(features: &[J]) -> Vec<(&'static str, Vec<&str>)> {
    let with = |status: &str| features.iter().flat_map(|f| f.list("proofs")).filter(|x| x.s("status") == status).map(|x| x.s("slug")).collect::<Vec<_>>();
    [("pendingProofs", with("pending")), ("failedProofs", with("failed"))].into_iter().filter(|x| !x.1.is_empty()).collect()
}

/// Every field of `more` at the end of `body`.
fn joined(mut body: J, more: &J) -> J {
    more.as_object().into_iter().flatten().for_each(|(k, v)| body.put(k, v.clone()));
    body
}

fn or_null(x: &J, k: &str) -> J {
    x.at(k).clone()
}

/// One proposal as the command line prints it: what a reviewer needs, nothing more.
fn view(p: &J, features: &[J]) -> J {
    let proof = |slug: &str| features.iter().flat_map(|f| f.list("proofs")).find(|x| x.s("slug") == slug).map_or(J::Null, |x| x["description"].clone());
    let change = |c: &J| {
        let mut o = json!({ "feature": c["feature"], "slug": c["slug"], "change": c["change"], "name": c["name"] });
        for k in ["renamedFrom", "stale"].into_iter().filter(|k| c.filled(k)) {
            o.put(k, c[k].clone());
        }
        o.with("intents", c["intents"].clone())
    };
    let intent = |i: &J| {
        let also: J = i.list("also").iter().map(|a| json!({ "change": a["change"], "feature": a["feature"] })).collect();
        let replaces: J = affects_of(i).iter().flat_map(|a| a.list("replaces")).map(|r| r.clone().with("description", proof(r.s("proof")))).collect();
        let mut o = json!({ "id": i["id"], "change": i["change"], "feature": i["feature"] }).with_if(i.has("also"), "also", also);
        for k in ["status", "approvals", "name", "description", "provability"] {
            o.put(k, i[k].clone());
        }
        o.put("replaces", replaces);
        for k in ["grounds", "previous"].into_iter().filter(|k| i.filled(k)) {
            o.put(k, i[k].clone());
        }
        o.with_if(i.filled("views"), "views", i.list("views").iter().map(|v| json!({ "kind": v["kind"], "title": v["title"] })).collect::<J>())
    };
    let decision = |d: &J| {
        let labels: J = d.list("options").iter().map(|o| o["label"].clone()).collect();
        json!({ "id": d["id"], "origin": d["origin"], "question": d["question"], "options": labels, "chosen": or_null(d, "chosen"), "recommended": d["recommended"] })
    };
    let thread = |t: &J| json!({ "id": t["id"], "on": t["on"], "by": t["by"], "comments": t["comments"] });
    let mine = |x: &J| {
        json!({ "slug": x["slug"], "intent": or_null(x, "intent"), "feature": x["feature"], "kind": x["check"]["kind"], "description": x["description"], "status": x["status"] })
            .with_if(x.filled("replaces"), "replaces", or_null(x, "replaces"))
    };
    let waiting = pending(p);
    let last = p.list("revisions").last().map(|r| json!({ "added": r["added"], "changed": r["changed"], "removed": r["removed"] }));
    let out = json!({
        "proposal": { "id": p["id"], "slug": p["slug"], "name": p["name"], "status": p["status"], "stage": stage(p), "submittedBy": p["submittedBy"], "policy": p["policy"], "approved": p.filled("hash"), "branch": or_null(p, "branch") },
        "features": p.list("features").iter().map(change).collect::<J>(),
        "intents": p.list("intents").iter().map(intent).collect::<J>(),
        "decisions": p.list("decisions").iter().map(decision).collect::<J>(),
        "threads": p.list("threads").iter().filter(|t| !t.filled("resolved")).map(thread).collect::<J>(),
        "supersedes": p.list("supersedes"),
        "proofs": p.list("proofs").iter().map(mine).collect::<J>(),
        "pending": waiting,
        "ready": p.s("status") != "draft" && waiting.is_empty(),
        "revision": lifecycle::revision(p),
    })
    .with_if(last.is_some(), "lastRevision", last)
    .with("pullRequests", p.list("pullRequests"))
    .with("sealed", lifecycle::is_sealed(p));
    if !p.filled("snapshots") && !p.has("lastRun") {
        return out;
    }
    // After a proof run: the snapshots, the sign-offs still due and the unexpected changes to accept.
    let due = prop::due_of(p);
    let unexpected = |u: &J| json!({ "id": u["id"], "intent": u["intent"], "input": or_null(u, "input"), "before": or_null(u, "before"), "after": or_null(u, "after"), "acceptedBy": or_null(u, "acceptedBy") });
    out.with("evidence", json!({
        "snapshots": p.list("snapshots").iter().map(|x| x["path"].clone()).collect::<J>(), "signoffsDue": due.signoffs,
        "unexpected": p.list("unexpected").iter().map(unexpected).collect::<J>(), "changesRequested": due.changes_requested, "judgment": prop::judgment_intents(p),
    }))
}

fn reused(outcomes: &[J]) -> J {
    let r = prove::reused(outcomes);
    json!({}).with_if(!r.is_empty(), "reused", r)
}

fn picked(outcomes: &[J], keep: impl Fn(&J) -> bool) -> J {
    outcomes.iter().filter(|x| keep(x)).cloned().collect()
}

fn run_body(run: &J) -> J {
    let all = run.list("outcomes");
    let ran = |x: &J| x.s("verdict") != "not-run";
    let counts = |x: &J| x.s("role") != "superseded";
    let body = json!({
        "ok": run["ok"], "failures": picked(all, |x| counts(x) && !x.filled("passed") && ran(x)), "notRun": picked(all, |x| counts(x) && !ran(x)),
        "regressions": run["regressions"], "replacedStillPass": run["replacedStillPass"], "unproved": run["unproved"],
    });
    joined(body, &reused(all))
}

/// 1 when a proof failed and the project requires them, else 0. The verdicts never change.
fn exit_for(ok: bool, level: &str) -> i32 {
    i32::from(!ok && level == "required")
}

fn demonstrations(set: &J) -> J {
    let one = |d: &J| {
        let intent = if d.filled("intent") { d["intent"].clone() } else { J::Null };
        json!({ "intent": intent, "feature": d["feature"], "kind": d["kind"], "status": d["status"] }).with_if(d.filled("stale"), "stale", true)
    };
    set.list("demonstrations").iter().map(one).collect()
}

fn feedback(p: &J, features: &[J]) -> String {
    let brief = summary::feedback(p, features);
    let failed = p.has("lastRun") && !p["lastRun"].filled("ok");
    if survey::is_bootstrap(p) && failed { format!("{}\n\n{brief}", survey::FEEDBACK_NOTE) } else { brief }
}

/// The body of the Markdown section with this heading, up to the next heading of its level or a higher one.
fn section(markdown: &str, title: &str) -> Fail<String> {
    let level = |l: &str| Some(l.chars().take_while(|c| *c == '#').count()).filter(|n| (1..=6).contains(n) && l[*n..].starts_with([' ', '\t', '\r']));
    let same = |a: &str| trim(a).to_lowercase() == trim(title).to_lowercase();
    let lines: Vec<&str> = markdown.split('\n').collect();
    let start = lines.iter().position(|l| level(l).is_some_and(|n| same(&l[n..]))).ok_or_else(|| format!("no section \"{title}\""))?;
    let own = level(lines[start]).unwrap_or(1);
    let end = lines[start + 1..].iter().position(|l| level(l).is_some_and(|n| n <= own)).map_or(lines.len(), |n| start + 1 + n);
    Ok(lines[start + 1..end].join("\n"))
}

struct Command<'a> {
    args: &'a Args,
    ws: &'a Workspace,
    emit: Emit<'a>,
}

impl Command<'_> {
    fn run(&self, command: &str) -> Result<Done, Stop> {
        let ws = self.ws;
        let legacy = ws.legacy();
        if !["", "init"].contains(&command) && !legacy.is_empty() {
            let why = format!("{} holds {} from the old workspace format, which this version does not read. Delete them and run `lastro propose <prose-file>` again.", ws.dir.display(), legacy.join(", "));
            return stop(2, json!({ "error": why, "legacy": legacy }));
        }
        // A .lastro.yaml that is not valid stops every command, naming the key and what it accepts.
        ws.project()?;
        if !WRITES.contains(&command) {
            return self.answer(command);
        }
        if let Some(x) = ws.repeated_proof() {
            return stop(2, json!({ "error": format!("two features have a proof called {x}, and a proof's slug is unique in the repository now: run `lastro init` to convert it") }));
        }
        let told = settle(ws)?;
        told.iter().for_each(|x| eprintln!("lastro: {} {} is {} now: main has another {} with {}", x.s("kind"), x.s("slug"), x.s("to"), x.s("kind"), x.s("from")));
        let said = |body: J| body.with_if(!told.is_empty(), "renumbered", told.clone());
        self.answer(command).map(|(code, body)| (code, said(body))).map_err(|s| Stop::new(s.code, said(s.body)))
    }

    fn answer(&self, command: &str) -> Result<Done, Stop> {
        let ws = self.ws;
        match command {
            "init" => self.init(),
            "config" => self.config(),
            "draft" => self.draft(),
            "propose" => self.propose(),
            "link" => self.link(),
            "worktree" => self.worktree(),
            "map" => self.map(),
            "explore" => self.explore(),
            "snapshot" => self.snapshot(),
            "scan" => self.scan(),
            "bootstrap" if self.args.on("surfaces") => self.surfaces(),
            "bootstrap" => self.bootstrap(),
            "status" => self.status(),
            "review" => self.review(),
            "share" => self.share(),
            "demonstrate" => self.demonstrate(),
            "derive" if self.args.on("quotes") => self.quotes(),
            "derive" if self.args.on("features") => self.derive_features(),
            "derive" => self.derive(),
            "prove" if self.args.on("features") => self.prove_features(),
            "prove" => self.prove(),
            "show" => self.show(),
            "tests" => self.tests(),
            "feedback" => {
                let p = self.proposal(self.args.rest(0))?;
                let ok = p.at("lastRun").filled("ok");
                Ok((i32::from(!ok), json!({ "status": "feedback", "proposal": p["slug"], "feedback": feedback(&p, &ws.features()?) })))
            }
            "waive" => self.waive(),
            "apply" => self.apply(),
            "export" => self.export(),
            "import" => self.import(),
            "regress" => {
                let cfg = ws.config()?;
                let features = ws.features()?;
                let (ran, _) = self.prove_set(&cfg, self.args.rest(0), &prove::regressions(&features), false)?;
                let run = prove::regress(&features, ran.outcomes);
                let (ok, level) = (run.filled("ok"), cfg.s("enforcement"));
                Ok((exit_for(ok, level), joined(json!({ "status": if ok { "no-regressions" } else { "regressions" }, "enforcement": level }), &run_body(&run))))
            }
            "whoami" => Ok((0, reviewer::find())),
            "ui" => self.ui(),
            "plan" | "spec" => usage_error(format!("`lastro {command}` was replaced: use `lastro propose`, `lastro review` and `lastro derive`")),
            "" => usage_error("no command"),
            _ => usage_error(format!("unknown command {command}")),
        }
    }

    // What several commands share ------------------------------------------------------------------------------------

    fn proposal(&self, r: Option<&str>) -> Fail<J> {
        self.ws.proposal(r)
    }

    /// Asks the AI, in the project's language.
    fn ask(&self, a: &Ask) -> Result<J, Stop> {
        self.ask_by(a, mode(self.args.flag("llm"))?)
    }

    fn ask_by(&self, a: &Ask, mode: &str) -> Result<J, Stop> {
        // Demonstrations are the calling agent's own work, in its own words.
        let tag = if a.step == "demonstrate" { language::DEFAULT.into() } else { self.tag() };
        ask(&self.ws.dir, a, mode, &tag, "run the same lastro command again")
    }

    fn tag(&self) -> String {
        self.ws.language().s("ai").into()
    }

    fn submitter(&self, previous: &J) -> String {
        let before = Some(previous.s("submittedBy")).filter(|s| !s.is_empty()).map(String::from);
        self.args.flag("as").map(String::from).or(before).or_else(|| env("LASTRO_USER")).unwrap_or_else(|| "submitter".into())
    }

    /// Writes a proposal just extracted and says what it holds.
    fn proposed(&self, p: &J, features: &[J], first: J) -> Result<Done, Stop> {
        let v = view(&self.ws.write_proposal(p)?, features);
        Ok((i32::from(!v.filled("ready")), joined(first, &v)))
    }

    /// The configuration with the models and subjects a proposal brings.
    fn with_setup(&self, cfg: &J, p: &J) -> J {
        let (models, subjects) = survey::setup_of(p, &cfg["models"], &cfg["subjects"]);
        cfg.clone().with("models", models).with("subjects", subjects)
    }

    /// The code under proof, by subject: the configuration's, or the one the command line names.
    fn code(&self, cfg: &J, module: Option<&str>) -> Result<BTreeMap<String, Code>, Stop> {
        let subjects = cfg.at("subjects");
        let all = subjects.keys();
        let here = std::env::current_dir().unwrap_or_default();
        let given = match (self.args.flag("cmd"), self.args.flag("table"), module) {
            (Some(c), _, _) => Some(json!({ "command": c })),
            (_, Some(t), _) => Some(json!({ "module": t })),
            (_, _, Some(m)) => Some(json!({ "module": m }).with_if(self.args.on("export"), "export", self.args.flag("export"))),
            _ => None,
        };
        if let Some(mut r) = given {
            if all.len() > 1 {
                return stop(2, json!({ "error": format!("the workspace declares {} subjects ({}); a module on the command line needs exactly one", all.len(), all.join(", ")) }));
            }
            let own = all.first().map_or(&J::Null, |n| &subjects[n]);
            for k in ["sources", "exclusive", "cases", "onlyCases"].into_iter().filter(|k| own.has(k)) {
                r.put(k, own[k].clone());
            }
            let name = all.first().cloned().or_else(|| cfg["models"].keys().first().cloned()).unwrap_or_else(|| "default".into());
            return Ok(BTreeMap::from([(name, Code::of(&here, &r)?)]));
        }
        if all.is_empty() {
            return stop(2, json!({ "error": "no subject: pass the module under proof, or declare subjects in docs/subjects (lastro init --subject)" }));
        }
        let of = |n: &String| Ok((n.clone(), Code::of(&self.ws.root, &subjects[n])?));
        Ok(all.iter().map(of).collect::<Fail<_>>()?)
    }

    fn prove_set(&self, cfg: &J, module: Option<&str>, set: &[prove::Listed], draw: bool) -> Result<(Ran, BTreeMap<String, Code>), Stop> {
        let code = self.code(cfg, module)?;
        // Before anything runs: without its tools the engine proves nothing.
        if let Some(why) = tools::missing_message(&tools::missing()?) {
            return Err(why.into());
        }
        let streaming = self.args.on("stream");
        let progress = |n: u64| {
            if streaming {
                (self.emit)(json!({ "event": "progress", "runs": n }));
            }
        };
        let drivers = cfg.at("drivers");
        let setup = Setup {
            models: &cfg["models"],
            code,
            jobs: pairs::jobs(self.args.flag("jobs"), cfg.at("jobs").as_u64(), None)?,
            root: self.ws.root.clone(),
            store: self.ws.file("reuse.json"),
            fresh: self.args.on("fresh"),
            progress: &progress,
            drive: &|x| if draw { drive::proof(x, drivers, self.ws) } else { prove::not_run("no driver runner: driven scenarios and properties run with their proposal, by `lastro prove <P>`") },
        };
        Ok((pairs::run(set, &setup, draw)?, setup.code))
    }

    /// The proposal with one side's snapshots, taken whenever the workspace has models or drivers. A failure to take them
    /// never fails the command, unless they are what it was asked for.
    fn take(&self, cfg: &J, p: &J, features: &[J], side: &str, strict: bool, ran: Option<(BTreeMap<String, Code>, Answers)>) -> Result<J, Stop> {
        let none = cfg.at("subjects").keys().is_empty();
        if !strict && !cfg.has("drivers") && none && ran.is_none() {
            return Ok(p.clone());
        }
        let taken = || -> Result<J, Stop> {
            let (code, answers) = match ran {
                Some(r) => r,
                None if none => Default::default(),
                None => (self.code(cfg, None)?, Answers::new()),
            };
            let mut cx = Context { ws: self.ws, models: &cfg["models"], code: &code, drivers: cfg.at("drivers"), features, answers };
            Ok(prop::with_status(evidence::take(p, side, &mut cx)?))
        };
        taken().or_else(|e| if strict { Err(e) } else { Ok(p.clone()) })
    }

    // The commands, in the order of the usage -----------------------------------------------------------------------

    fn init(&self) -> Result<Done, Stop> {
        let (a, ws) = (self.args, self.ws);
        // Without --model the workspace starts empty: a bootstrap brings models later.
        let model = a.flag("model").map(|m| read_json(&absolute(m))).transpose()?;
        if a.on("subject") && model.is_none() {
            return stop(2, json!({ "error": "--subject needs --model <model.json>" }));
        }
        let cfg = ws.config_or_empty()?;
        let (mut models, mut subjects) = (cfg["models"].clone(), cfg["subjects"].clone());
        if let Some(m) = &model {
            models.put(m.s("name"), m.clone());
            if let Some(s) = a.flag("subject") {
                let (module, export) = s.split_once('#').unwrap_or((s, ""));
                let name = a.flag("subject-name").unwrap_or(m.s("name"));
                let mut r = json!({ "module": module }).with_if(!export.is_empty(), "export", export);
                for k in ["sources", "exclusive", "cases", "onlyCases"].into_iter().filter(|k| subjects.at(name).has(k)) {
                    r.put(k, subjects[name][k].clone());
                }
                subjects.put(name, r);
            }
        }
        let tag = match a.flag("language") {
            Some("true") => return stop(2, json!({ "error": "language needs a BCP 47 tag, such as en-US or pt-BR" })),
            Some(t) if !language::is_tag(t) => return stop(2, json!({ "error": format!("{t} is not a BCP 47 tag, such as en-US or pt-BR") })),
            t => t.map(language::normalize),
        };
        let approvals = a.number::<u64>("approvals")?.map(|n| n.max(1));
        // A new project gets its .lastro.yaml written whole; in one that has it, only the keys asked for change.
        if !ws.exists() {
            write(&ws.config_path(), config::initial(tag.as_deref().unwrap_or(language::DEFAULT), approvals.unwrap_or(1), !a.on("submitter-cannot-approve")))?;
        } else {
            let keys = [("language", tag.map(J::from)), ("review.approvals", approvals.map(J::from)), ("review.submitterCanApprove", a.on("submitter-cannot-approve").then_some(J::Bool(false)))];
            keys.iter().try_for_each(|(k, v)| v.as_ref().map_or(Ok(()), |v| ws.set_key(k, v)))?;
        }
        ws.write_config(&models, &subjects)?;
        ws.init_docs()?;
        let converted = ws.convert()?;
        let any = converted.keys().iter().any(|k| converted[k] != 0);
        let after = ws.config()?;
        let installed: Vec<String> = tools::install(&|line| eprintln!("{line}"))?.iter().map(|t| format!("{} {}", t.tool, t.version)).collect();
        Ok((0, json!({
            "status": "initialized", "installed": installed, "dir": text(&ws.dir), "config": text(&ws.config_path()), "docs": text(&ws.doc("")),
            "models": after["models"].keys(), "subjects": after["subjects"].keys(), "review": after["review"], "enforcement": after["enforcement"], "language": ws.language()["language"],
        }).with_if(any, "converted", converted)))
    }

    /// The configuration, or one key of it, or that key changed.
    fn config(&self) -> Result<Done, Stop> {
        let ws = self.ws;
        if !ws.exists() {
            return stop(2, json!({ "error": format!("no workspace at {}: run `lastro init` first", ws.root.display()) }));
        }
        let c = ws.config()?;
        let value = self.args.rest(1);
        let Some(key) = self.args.rest(0) else {
            let docs = if c.has("docs") { c["docs"].clone() } else { "docs".into() };
            let body = json!({ "status": "config", "file": text(&ws.config_path()), "language": ws.language()["language"], "review": c["review"], "proofs": { "enforcement": c["enforcement"] }, "docs": docs, "demonstrations": { "guides": ws.guides_folder()? } });
            return Ok((0, body.with_if(c.has("plugin"), "plugin", or_null(&c, "plugin"))));
        };
        let status = if value.is_some() { "configured" } else { "config" };
        if key == "language" {
            let l = value.map_or_else(|| Ok(ws.language()), |v| ws.set_language(v))?;
            return Ok((0, json!({ "status": status, "language": l["language"], "texts": l["texts"], "shipped": language::SHIPPED.map(|s| s.0) })));
        }
        let whole = |v: &str| v.strip_prefix('-').unwrap_or(v).bytes().all(|b| b.is_ascii_digit()).then(|| v.parse::<i64>().ok()).flatten();
        let (current, read, accepts): (&J, Option<J>, String) = match key {
            "review.approvals" => (&c["review"]["approvals"], value.and_then(whole).map(|n| n.max(1).into()), "a whole number".into()),
            "review.submitterCanApprove" => (&c["review"]["submitterCanApprove"], value.and_then(|v| v.parse::<bool>().ok()).map(J::from), "true or false".into()),
            "proofs.enforcement" => (&c["enforcement"], value.filter(|v| config::ENFORCEMENT.contains(v)).map(J::from), config::ENFORCEMENT.join(", ")),
            _ => return usage_error(format!("unknown config key {key}: use language, review.approvals, review.submitterCanApprove, proofs.enforcement")),
        };
        let Some(v) = value else { return Ok((0, json!({ "status": status, "key": key, "value": current }))) };
        let Some(read) = read else { return stop(2, json!({ "error": format!("{}: {key} accepts {accepts}, not \"{v}\"", config::FILE) })) };
        ws.set_key(key, &read)?;
        Ok((0, json!({ "status": status, "key": key, "value": read })))
    }

    /// The prose file named first, whether it is one of `docs/proposals/`, and its name.
    fn prose_file(&self, command: &str) -> Result<(PathBuf, bool, String), Stop> {
        let Some(f) = self.args.rest(0) else { return stop(2, json!({ "error": format!("{command} needs a prose file") })) };
        let mut path = absolute(f);
        // A proposal's document as it was called before ids had numbers.
        if let Some(now) = path.file_name().and_then(|n| n.to_str()?.strip_prefix("P-")).map(|n| path.with_file_name(n)).filter(|p| !path.exists() && p.exists()) {
            path = now;
        }
        let name = path.file_name().map(|n| n.to_string_lossy().into_owned()).unwrap_or_default();
        let kept = path.parent() == Some(self.ws.doc("proposals").as_path());
        Ok((path, kept, name))
    }

    fn draft(&self) -> Result<Done, Stop> {
        let ws = self.ws;
        let cfg = ws.config()?;
        let (path, kept, name) = self.prose_file("draft")?;
        let file = read_text(&path)?;
        let prose = summary::prose_of(&file);
        let slug = lifecycle::draft_slug(prose, if kept { &name } else { "" });
        let previous = ws.proposals()?.into_iter().find(|p| p.s("slug") == slug).unwrap_or_default();
        let mut p = lifecycle::draft(prose, &slug, &self.submitter(&previous), &ws.features()?, &cfg["review"], &previous)?;
        language::put(&mut p, &self.tag());
        p = ws.write_proposal(&p)?;
        let doc = text(&ws.document(&p));
        Ok((0, json!({
            "status": if previous.is_null() { "drafted" } else { "draft-updated" }, "file": text(&ws.record(&p, ".json")), "prose": doc,
            "proposal": { "id": p["id"], "slug": p["slug"], "name": p["name"], "status": p["status"], "stage": stage(&p) },
            "next": format!("lastro propose {doc} once the plan is formal"),
        })))
    }

    fn propose(&self) -> Result<Done, Stop> {
        let (a, ws) = (self.args, self.ws);
        let cfg = ws.config()?;
        let (path, kept, name) = self.prose_file("propose")?;
        let whole = read_text(&path)?;
        let file = a.flag("section").map_or(Ok(whole.clone()), |t| section(&whole, t))?;
        let prose = summary::prose_of(&file);
        let mut features = ws.features()?;
        // A prose file in docs/proposals/ named <slug>.md names its proposal: it is extracted again if it exists.
        let named = name.strip_suffix(".md").map(|n| n.strip_prefix("P-").unwrap_or(n)).filter(|n| kept && crate::js::is_slug(n));
        let all = ws.proposals()?;
        let mut previous = match a.flag("proposal") {
            Some(r) => self.proposal(Some(r))?,
            None => all.iter().find(|p| Some(p.s("slug")) == named).cloned().unwrap_or_default(),
        };
        let slug = Some(previous.s("slug")).filter(|i| !i.is_empty()).or(named).map(String::from);
        if lifecycle::is_sealed(&previous) {
            return stop(1, json!({ "status": "sealed", "error": format!("{} is sealed: its pull requests are merged. Write the next change as a new proposal", previous.s("slug")), "pullRequests": previous["pullRequests"] }));
        }
        if previous.s("status") == "closed" {
            return stop(1, json!({ "status": "closed", "error": format!("{} is closed: write the next change as a new proposal", previous.s("slug")) }));
        }
        // Amending an applied proposal takes its apply back first, so it is read against the features it changed.
        let mut taken_back = None;
        if previous.s("status") == "applied" {
            let back = lifecycle::unapply(&previous, &features)?;
            self.write_features(&features, &back.features, &back.written, &back.removed)?;
            taken_back = Some(json!({ "written": back.written, "removed": back.removed }));
            features = back.features;
            // Written at once: if the extraction waits for an answer, the next run finds it taken back already.
            previous = ws.write_proposal(&back.proposal)?;
            // Its document has the new prose, which that next run reads again.
            if kept {
                write(&ws.document(&previous), &whole)?;
            }
        }
        // Extracting a draft is its first review: nothing of the draft is carried, but its slug and number stay.
        let carried = if previous.s("status") == "draft" { &J::Null } else { &previous };
        let submitter = self.submitter(&previous);
        let models = &cfg["models"];
        let out = self.ask(&asks::propose(prose, &features, carried, models))?;
        let mut warnings = vec![];
        let input = prop::Extraction { slug: slug.as_deref(), prose, submitted_by: &submitter, features: &features, policy: &cfg["review"], models };
        let mut p = prop::from_extraction(&input, &out, &mut warnings)?;
        let pid = p.s("slug").to_string();
        if previous.is_null() && (all.iter().any(|x| x.s("slug") == pid) || (named.is_none() && ws.document(&p).exists())) {
            return stop(2, json!({ "error": format!("{pid} already exists: a proposal's slug is unique; re-extract it with --proposal {pid} or name this one differently") }));
        }
        if !carried.is_null() {
            p = prop::carry_review(carried, &p);
            // Every review carried over and nothing waits: the approval stands, bound to the current features.
            if pending(&p).is_empty() && !p.filled("hash") {
                p = prop::approve(&p, &features)?;
            }
        }
        for k in ["branch", "document", "pullRequests"].into_iter().filter(|k| previous.has(k)) {
            p.put(k, previous[k].clone());
        }
        p = lifecycle::with_revision(&previous, &p, &now());
        language::put(&mut p, &self.tag());
        p = ws.write_proposal(&p)?;
        p = self.take(&cfg, &p, &features, "before", false, None)?;
        let (code, body) = self.proposed(&p, &features, json!({ "status": "proposed", "file": text(&ws.record(&p, ".json")) }))?;
        let body = body.with_if(taken_back.is_some(), "takenBack", taken_back).with_if(!warnings.is_empty(), "warnings", warnings);
        Ok((code, body.with_if(p.filled("snapshots"), "snapshots", p.list("snapshots").len())))
    }

    /// Writes the features that changed and removes the files of the ones that are gone.
    fn write_features(&self, before: &[J], after: &[J], written: &[String], removed: &[String]) -> Fail<()> {
        let of = |l: &[J], slug: &String| l.iter().find(|f| f.s("slug") == slug).cloned();
        removed.iter().filter_map(|id| of(before, id)).try_for_each(|f| self.ws.remove_feature(&f))?;
        written.iter().filter_map(|id| of(after, id)).try_for_each(|f| self.ws.write_feature(&f))
    }

    fn link(&self) -> Result<Done, Stop> {
        let (state, urls) = (self.args.flag("state"), self.args.from(1));
        if urls.is_empty() {
            return usage_error("link needs a proposal and at least one pull request url");
        }
        if let Some(s) = state.filter(|s| !["open", "merged", "closed"].contains(s)) {
            return stop(2, json!({ "error": format!("unknown state {s}: open, merged or closed") }));
        }
        let p = lifecycle::link(&self.proposal(self.args.rest(0))?, urls, state)?;
        self.ws.write_proposal(&p)?;
        Ok((0, json!({ "status": "linked", "proposal": p["slug"], "pullRequests": p["pullRequests"], "sealed": lifecycle::is_sealed(&p) })))
    }

    /// The branch and the worktree of a proposal, both called by its slug.
    fn worktree(&self) -> Result<Done, Stop> {
        let Some(r) = self.args.rest(0) else { return usage_error("worktree needs a proposal") };
        let p = self.proposal(Some(r))?;
        let (made, folder, branch) = worktree::open(self.ws, &p)?;
        Ok((0, json!({ "status": if made { "created" } else { "exists" }, "proposal": p["slug"], "branch": branch, "folder": text(&folder) })))
    }

    fn map(&self) -> Result<Done, Stop> {
        let p = self.args.rest(0).map(|r| self.proposal(Some(r))).transpose()?;
        let live = p.as_ref().map_or(&[][..], |p| p.list("features"));
        let ids = |change: Option<&str>| live.iter().filter(|c| change.is_none_or(|k| c.s("change") == k)).map(|c| c.s("feature").to_string()).collect::<Vec<_>>();
        let mut linked = self.ws.features()?;
        for f in &mut linked {
            if let Some(c) = live.iter().find(|c| c.s("change") == "modify" && c["feature"] == f["slug"]) {
                catalog::put_links(f, c.list("surfaces"), &c.strs("dependsOn"));
            }
        }
        linked.extend(live.iter().filter(|c| c.s("change") == "add").map(|c| json!({ "slug": c["slug"], "name": c["name"], "surfaces": c.list("surfaces"), "dependsOn": c.list("dependsOn") })));
        let map = match catalog::feature_map(&linked, &ids(Some("remove"))) {
            Ok(m) => m,
            Err(e) => {
                // "...: a -> b -> a": the cycle as a list.
                let cycle: Vec<&str> = e.rsplit(": ").next().unwrap_or("").split(" -> ").collect();
                return Ok((1, json!({ "status": "invalid-map", "error": e, "cycle": cycle })));
            }
        };
        let affected = if p.is_some() { catalog::affected_by(&map, &ids(None)) } else { vec![] };
        let unreachable: J = map.list("features").iter().filter(|f| !f.filled("reachable")).map(|f| f["slug"].clone()).collect();
        let mut body = json!({ "status": "map" });
        if let Some(p) = &p {
            body = joined(body, &json!({ "proposal": p["slug"], "changed": ids(None), "affected": affected }));
        }
        Ok((0, joined(body, &json!({ "features": map["features"], "unreachable": unreachable, "text": catalog::render_map(&map, &affected) }))))
    }

    /// A state machine over a recorded step table: `{machine, clauses, table, limit?, path?}`.
    fn explore(&self) -> Result<Done, Stop> {
        let said = match self.args.rest(0) {
            Some(f) => read_text(&absolute(f))?,
            None => std::io::read_to_string(std::io::stdin()).map_err(|e| e.to_string())?,
        };
        let bad = |e: serde_json::Error| format!("explore needs {{machine, clauses, table}}: {e}");
        let q: J = serde_json::from_str(&said).map_err(bad)?;
        let options = json!({ "tools": crate::choose::TOOLS }).with_if(q.has("limit"), "limit", or_null(&q, "limit"));
        let request: MachineRequest = serde_json::from_value(json!({ "machine": q["machine"], "clauses": q.list("clauses"), "options": options })).map_err(bad)?;
        let event = |e: &J| MachineEvent { actor: e.at("actor").as_u64().unwrap_or(1) as u32, event: e.s("event").into(), input: serde_json::from_value(or_null(e, "input")).unwrap_or_default() };
        let path: Vec<MachineEvent> = q.list("path").iter().map(event).collect();
        let table: BTreeMap<String, &J> = q.list("table").iter().map(|r| (canonical(r.at("input")), r)).collect();
        let row = |input: &Env| {
            let key = canonical(&json!(input));
            let r = table.get(&key).map_or_else(|| json!({ "input": input, "error": format!("the table has no row for {key}") }), |r| json!({ "input": input, "output": r.at("output") }));
            serde_json::from_value::<Row>(r).expect("a row")
        };
        let mut oracle = Oracle::default();
        let feed = |oracle: &mut Oracle| -> Fail<()> {
            if oracle.solve.is_empty() {
                let need = std::mem::take(&mut oracle.need);
                oracle.answer(need.iter().map(row).collect());
            } else {
                let printed = tools::run(&oracle.solve)?;
                oracle.solved(&printed);
            }
            Ok(())
        };
        let mut x = Exploration::new(request.clone());
        let report = loop {
            match x.run(&mut oracle) {
                Ok(r) => break r,
                Err(_) => feed(&mut oracle)?,
            }
        };
        let (chart, mermaid) = loop {
            match crate::chart::draw(&request.machine, &request.clauses, &path, &mut oracle) {
                Ok(c) => break c,
                Err(_) => feed(&mut oracle)?,
            }
        };
        Ok((0, json!({ "status": "explored", "report": report, "statechart": chart, "mermaid": mermaid })))
    }

    fn snapshot(&self) -> Result<Done, Stop> {
        let before = self.proposal(self.args.rest(0))?;
        let side = if self.args.rest(1) == Some("after") { "after" } else { "before" };
        let cfg = self.with_setup(&self.ws.config()?, &before);
        let p = self.take(&cfg, &before, &self.ws.features()?, side, true, None)?;
        self.ws.write_proposal(&p)?;
        let body = json!({ "status": "snapshots", "proposal": p["slug"], "side": side, "snapshots": picked(p.list("snapshots"), |x| x.s("side") == side) });
        Ok((0, if side == "after" { joined(body, &json!({ "comparisons": p.list("comparisons"), "unexpected": p.list("unexpected") })) } else { body }))
    }

    fn digest(&self) -> Fail<J> {
        let a = self.args;
        scan::scan(&self.ws.root, &scan::Options { scope: a.flag("scope").map(listed).unwrap_or_default(), max_commits: a.number("max-commits")?, since: a.flag("since").map(String::from), max_files: None })
    }

    fn excerpts(&self, digest: &J) -> Fail<Vec<J>> {
        Ok(scan::excerpts(&self.ws.root, digest, self.args.number("budget")?))
    }

    fn scan(&self) -> Result<Done, Stop> {
        let d = self.digest()?;
        let manifests: J = d.list("manifests").iter().map(|m| json!({ "path": m["path"], "kind": m["kind"], "name": or_null(m, "name") })).collect();
        Ok((0, json!({
            "status": "scanned", "root": text(&self.ws.root), "head": d["head"], "scope": d["scope"], "totals": d["totals"],
            "read": { "files": d.list("files").len(), "tests": d.list("tests").len(), "commits": d.list("commits").len() },
            "truncated": d["truncated"], "manifests": manifests, "areas": d["areas"], "suggestedScopes": survey::suggest_scopes(&d), "digest": d["hash"],
        })))
    }

    fn surfaces(&self) -> Result<Done, Stop> {
        let cfg = self.ws.config()?;
        let features = self.ws.features()?;
        if survey::without_surfaces(&features).is_empty() {
            return Ok((0, json!({ "status": "nothing-to-bootstrap", "note": "every feature has surfaces" })));
        }
        let digest = self.digest()?;
        let out = self.ask(&survey::surfaces(&digest, &self.excerpts(&digest)?, &features))?;
        let s = survey::Survey { slug: None, digest: &digest, submitted_by: &self.submitter(&J::Null), features: &features, policy: &cfg["review"], models: &cfg["models"], subjects: &cfg["subjects"] };
        let p = survey::surfaces_proposal(&s, &out)?;
        let file = text(&self.ws.record(&p, ".json"));
        self.proposed(&p, &features, json!({ "status": "proposed", "file": file }))
    }

    fn bootstrap(&self) -> Result<Done, Stop> {
        let ws = self.ws;
        let cfg = ws.config_or_empty()?;
        // Like init, a bootstrap starts the workspace of a repository that has none.
        if !ws.exists() {
            write(&ws.config_path(), config::initial(language::DEFAULT, 1, true))?;
            ws.write_config(&cfg["models"], &cfg["subjects"])?;
        }
        let features = ws.features()?;
        let digest = self.digest()?;
        let previous = self.args.flag("proposal").map(|r| self.proposal(Some(r))).transpose()?.unwrap_or_default();
        if !previous.is_null() && !survey::is_bootstrap(&previous) {
            return stop(2, json!({ "error": format!("{} was written from prose; re-extract it with `lastro propose`", previous.s("slug")) }));
        }
        let out = self.ask(&survey::survey(&digest, &self.excerpts(&digest)?, &features, &cfg["models"]))?;
        let s = survey::Survey { slug: None, digest: &digest, submitted_by: &self.submitter(&previous), features: &features, policy: &cfg["review"], models: &cfg["models"], subjects: &cfg["subjects"] };
        let mut p = survey::proposal(&s, &out, &mut vec![])?;
        if !previous.is_null() {
            p = prop::carry_review(&previous, &p);
            p.put("slug", previous["slug"].clone());
        }
        language::put(&mut p, &self.tag());
        let cut = digest["truncated"].filled("files") || digest["truncated"].filled("commits");
        let mut first = json!({ "status": "proposed", "file": text(&ws.record(&p, ".json")), "report": text(&ws.document(&p)), "origin": or_null(&p, "origin"), "setup": or_null(&p, "setup") });
        if cut {
            first.put("note", "The repository was cut to fit (see truncated). Bootstrap it one area at a time with --scope.");
            first.put("suggestedScopes", survey::suggest_scopes(&digest));
        }
        self.proposed(&p, &features, first.with("truncated", digest["truncated"].clone()))
    }

    fn status(&self) -> Result<Done, Stop> {
        let features = self.ws.features()?;
        if let Some(r) = self.args.rest(0).or(self.args.flag("proposal")) {
            let v = view(&self.proposal(Some(r))?, &features);
            return Ok((i32::from(!v.filled("ready")), joined(json!({ "status": "status" }), &v)));
        }
        let all = self.ws.proposals()?;
        let one = |p: &J| json!({ "id": p["id"], "slug": p["slug"], "name": p["name"], "status": p["status"], "stage": stage(p), "pending": pending(p).len() });
        let mut body = json!({ "status": "status", "features": features.len(), "proofs": features.iter().map(|f| passed_proofs(f).count()).sum::<usize>() });
        unsettled(&features).into_iter().for_each(|(k, v)| body.put(k, v));
        let unproved: Vec<&str> = features.iter().filter(|f| passed_proofs(f).next().is_none()).map(|f| f.s("slug")).collect();
        Ok((i32::from(all.iter().any(is_open)), body.with("unproved", unproved).with("proposals", all.iter().map(one).collect::<J>())))
    }

    fn review(&self) -> Result<Done, Stop> {
        let (a, ws) = (self.args, self.ws);
        let Some(who) = a.flag("as") else { return stop(2, json!({ "error": "review needs --as <name>" })) };
        let (Some(r), Some(action)) = (a.rest(0), a.rest(1)) else { return usage_error("review needs a proposal and an action") };
        let xs = a.from(2);
        let first = xs.first().map_or("", String::as_str);
        let others = xs.get(1..).unwrap_or(&[]);
        let said = others.join(" ");
        let act = match action {
            "approve" => json!({ "intents": xs }),
            "approve-all" => json!({}),
            "amend" => json!({ "intent": first, "description": said }).with_if(a.on("kinds"), "kinds", listed(a.flag("kinds").unwrap_or(""))).with_if(a.on("drop"), "drop", listed(a.flag("drop").unwrap_or(""))),
            "reject" | "request-changes" => json!({ "intent": first, "note": said }),
            "answer" => json!({ "decision": first, "option": others.first().and_then(|n| n.parse::<i64>().ok()) }),
            "comment" => json!({ "on": first, "text": said }).with_if(a.on("kind"), "kind", a.flag("kind").unwrap_or("")),
            "reply" => json!({ "thread": first, "text": said }),
            "resolve" => json!({ "thread": first }),
            "problem" => json!({ "text": xs.join(" ") }),
            "rewrite" => json!({ "feature": first, "after": said }),
            "recombine" => json!({ "feature": first, "instructions": said }),
            "signoff" => json!({ "intent": first, "references": others }),
            "accept" => json!({ "change": first }),
            "reference" => json!({ "reference": first }),
            _ => return usage_error(format!("unknown review action {action}")),
        };
        let features = ws.features()?;
        let mut p = review::act(&self.proposal(Some(r))?, who, &act.with("type", action), &mut |q| self.ask(q))?;
        if action != "problem" {
            if let Some(phrase) = a.flag("said") {
                let targets = if action == "approve" { xs } else { &xs[..xs.len().min(1)] };
                p = chat::record(&p, who, action, targets, phrase, &now())?;
            }
            match action {
                "reference" => review::keep_references(ws, &xs[..xs.len().min(1)])?,
                "signoff" => review::keep_references(ws, others)?,
                _ => {}
            }
            let (next, current) = review::settle(p, &features)?;
            p = next;
            if !current {
                ws.write_proposal(&p)?;
                let id = p.s("slug");
                return stop(1, json!({ "status": "stale", "error": format!("the features changed since {id} was extracted: run `lastro propose <prose-file> --proposal {id}` again") }));
            }
        }
        p = ws.write_proposal(&p)?;
        ws.refresh_summary(&p, &features)?;
        Ok((0, joined(json!({ "status": "reviewed", "reviewer": who }), &view(&p, &features))))
    }

    fn share(&self) -> Result<Done, Stop> {
        let (a, ws) = (self.args, self.ws);
        let p = self.proposal(a.rest(0))?;
        if let Some(url) = a.flag("at") {
            let q = share::record(&p, url)?;
            ws.write_proposal(&q)?;
            return Ok((0, json!({ "status": "published", "proposal": q["slug"], "published": q["document"]["url"] })));
        }
        let local = match ui::running_hub(&ws.dir) {
            Some(h) => format!("http://127.0.0.1:{}/w/{}/", h["port"], share::component(h.s("name"))),
            None => format!("http://127.0.0.1:{}/", ui::ensure(&ws.dir, a.flag("port"), a.flag("idle"))?.0),
        };
        let base = share::base(&local, env("LASTRO_REVIEW_URL").as_deref())?;
        let head = json!({ "status": "share", "proposal": p["slug"], "name": p["name"], "link": { "url": share::link(&base, &p, None), "onlyThisComputer": base.only_here } });
        if let Some(l) = a.flag("intents") {
            return Ok((0, head.with("intents", share::summaries(&p, &listed(l), &base, ws.language().s("texts"))?)));
        }
        let made = match capture::find() {
            None => share::document(ws, &p, &base, None, Some(share::NO_BROWSER.into()))?,
            // The review app draws its own images, from a server of this command alone.
            Some(exe) => match ui::start(None).and_then(|s| Ok((s, capture::Browser::open(&exe)?))) {
                Err(e) => share::document(ws, &p, &base, None, Some(e))?,
                Ok((server, mut browser)) => {
                    let (port, dir) = (server.port, ws.dir.clone());
                    std::thread::spawn(move || server.serve(&dir, std::time::Duration::ZERO));
                    let page = |n: usize, side: Option<&str>| format!("http://127.0.0.1:{port}/#/share/{}/{n}{}", share::component(p.s("slug")), side.map(|s| format!("/{s}")).unwrap_or_default());
                    let mut draw = |n: usize, out: &Path, side: Option<&str>| browser.shot(&page(n, side), out).unwrap_or(false);
                    share::document(ws, &p, &base, Some(&mut draw), None)?
                }
            },
        };
        let published = or_null(p.at("document"), "url");
        Ok((0, head.with("document", made["document"].clone()).with("files", made["files"].clone()).with("published", published).with_if(made.has("note"), "note", or_null(&made, "note"))))
    }

    fn demonstrate(&self) -> Result<Done, Stop> {
        let (a, ws) = (self.args, self.ws);
        let p = self.proposal(a.rest(0))?;
        let mut set = ws.demonstrations(&p)?;
        let split = |k: &str| a.flag(k).map(listed);
        if let Some(skip) = split("skip") {
            set = demonstrate::skip(&p, &set, &skip);
            ws.write_demonstration_set(&p, &set)?;
            if !a.on("intents") && !a.on("setup") {
                return Ok((0, json!({ "status": "skipped", "proposal": p["slug"], "demonstrations": demonstrations(&set) })));
            }
        }
        let mut setup = ws.setup()?;
        let targets = demonstrate::targets(&p, &set, split("intents").as_deref());
        if !targets.is_empty() || a.on("setup") {
            let guides = demonstrate::guides(&targets, &ws.guides_folder()?, &|f| read_text(&ws.root.join(f)).ok());
            let out = self.ask_by(&demonstrate::request(&p, &targets, &setup, a.on("setup"), &guides), "handoff")?;
            (set, setup) = demonstrate::merge(&set, &setup, &targets, &demonstrate::check(&p, &targets, &out)?);
            ws.write_demonstration_set(&p, &set)?;
            ws.write_setup(&setup)?;
        }
        let failed = set.list("demonstrations").iter().any(|d| d.s("status") == "failed");
        let body = json!({ "status": if failed { "needs-setup" } else { "demonstrated" }, "proposal": p["slug"], "folder": demonstrate::folder(&p), "demonstrations": demonstrations(&set), "tools": setup["tools"] });
        Ok((i32::from(failed), body.with_if(failed, "next", format!("lastro demonstrate {} --setup", p.s("slug")))))
    }

    /// Links every established proof with no quotes to the words it checks.
    fn quotes(&self) -> Result<Done, Stop> {
        let features = self.ws.features()?;
        let targets = derive::quote_targets(&features, &self.ws.proposals()?);
        if targets.is_empty() {
            return Ok((0, json!({ "status": "nothing-to-quote", "note": "every established proof has its quotes" })));
        }
        let d = derive::quotes_from(&features, &targets, &self.ask(&asks::quotes(&targets))?)?;
        d.list("features").iter().try_for_each(|f| self.ws.write_feature(f))?;
        Ok((0, json!({ "status": "quoted", "proofs": d["quoted"] })))
    }

    /// The subjects a proof may name: the declared ones, else one for each model.
    fn subject_names(cfg: &J) -> Vec<String> {
        let s = cfg["subjects"].keys();
        if s.is_empty() { cfg["models"].keys() } else { s }
    }

    fn derive_features(&self) -> Result<Done, Stop> {
        let ws = self.ws;
        let (cfg, features) = (ws.config()?, ws.features()?);
        let ids = self.args.flag("features").filter(|f| derive::is_feature_list(f)).map(listed).unwrap_or_default();
        let targets = derive::feature_targets(&features, &ids)?;
        if targets.is_empty() {
            return Ok((0, json!({ "status": "nothing-to-derive", "note": "every feature has passed proofs" })));
        }
        let subjects = Self::subject_names(&cfg);
        let out = self.ask(&asks::derive_features(&targets, &features, &cfg["models"], &subjects))?;
        let mut d = derive::proofs_from_features(&features, &targets, &cfg["models"], &subjects, &out)?;
        let had: Vec<&str> = features.iter().flat_map(|f| f.list("proofs")).map(|x| x.s("slug")).collect();
        for f in d.list_mut("features") {
            self.in_language(f, &had);
            ws.write_feature(f)?;
        }
        let of = |f: &J| {
            let proofs: Vec<J> = d.list("derived").iter().filter(|x| x["feature"] == f["slug"]).map(|x| json!({ "slug": x["slug"], "description": x["description"], "kind": x["check"]["kind"] })).collect();
            (!proofs.is_empty()).then(|| json!({ "slug": f["slug"], "name": f["name"], "proofs": proofs }))
        };
        let derived: Vec<J> = d.list("features").iter().filter_map(of).collect();
        Ok((0, json!({ "status": "derived", "features": derived, "unprovable": d["unprovable"], "next": "lastro prove --features" })))
    }

    /// The proofs derived now are written in the project's language; earlier ones keep theirs.
    fn in_language(&self, holder: &mut J, had: &[&str]) {
        let tag = self.tag();
        prop::list_as(holder, "proofs").filter(|x| !had.contains(&x.s("slug"))).for_each(|x| language::put(x, &tag));
    }

    fn derive(&self) -> Result<Done, Stop> {
        let ws = self.ws;
        let (cfg, features) = (ws.config()?, ws.features()?);
        let p = self.proposal(self.args.rest(0))?;
        if !p.filled("hash") {
            return stop(1, json!({ "status": "review-pending", "pending": pending(&p) }));
        }
        let all = self.with_setup(&cfg, &p);
        let subjects = Self::subject_names(&all);
        let out = self.ask(&asks::derive(&p, &features, &all["models"], &subjects))?;
        let mut next = derive::proofs_from(&p, &features, &all["models"], &subjects, &out, &Default::default())?;
        let had: Vec<&str> = p.list("proofs").iter().map(|x| x.s("slug")).collect();
        self.in_language(&mut next, &had);
        next = ws.write_proposal(&next)?;
        let v = view(&next, &features);
        if !next.filled("hash") {
            let id = next.s("slug");
            let note = format!("Derivation raised decisions. Answer them with `lastro review {id} --as <name> answer <D> <option>`, review the intents they reopened, and run `lastro derive {id}` again.");
            return Ok((1, joined(json!({ "status": "back-to-review", "note": note }), &v)));
        }
        Ok((0, joined(json!({ "status": "derived" }), &v)))
    }

    fn prove_features(&self) -> Result<Done, Stop> {
        let ws = self.ws;
        let cfg = ws.config()?;
        let features = ws.features()?;
        let named = self.args.flag("features").filter(|f| *f != "true" && !derive::is_feature_list(f));
        let (ran, _) = self.prove_set(&cfg, named.or(self.args.rest(0)), &prove::feature_set(&features), false)?;
        let after = prove::features_after(&features, ran.outcomes);
        after.list("features").iter().try_for_each(|f| ws.write_feature(f))?;
        let run = &after["run"];
        let all = run.list("outcomes");
        let ok = run.filled("ok");
        let passed: J = all.iter().filter(|x| x.s("role") == "feature" && x.filled("passed")).map(|x| x["proof"].clone()).collect();
        let body = json!({
            "status": if ok { "passed" } else { "failed" }, "ok": ok, "passed": passed, "failed": run["failed"], "regressions": run["regressions"],
            "failures": picked(all, |x| !x.filled("passed") && x.s("verdict") != "not-run"), "notRun": picked(all, |x| x.s("verdict") == "not-run"), "unproved": run["unproved"],
        });
        Ok((exit_for(ok, cfg.s("enforcement")), joined(body, &reused(all)).with_if(run.has("note"), "note", or_null(run, "note"))))
    }

    fn prove(&self) -> Result<Done, Stop> {
        let (a, ws) = (self.args, self.ws);
        let features = ws.features()?;
        let module_first = is_module(a.rest(0));
        let before = self.proposal(a.rest(0).filter(|_| !module_first))?;
        let cfg = self.with_setup(&ws.config()?, &before);
        let set = prove::listed(&before, &features)?;
        let own: Vec<&str> = before.list("proofs").iter().map(|x| x.s("slug")).collect();
        let streaming = a.on("stream");
        if streaming {
            (self.emit)(json!({ "event": "start", "proposal": before["slug"], "proofs": own }));
        }
        let (Ran { outcomes, charts, answers, tests }, code) = self.prove_set(&cfg, a.rest(usize::from(!module_first)), &set, true)?;
        for o in outcomes.iter().filter(|_| streaming) {
            let mut e = json!({ "event": "proof" });
            for k in ["proof", "role", "verdict", "passed", "counterexample", "reusedFrom"].into_iter().filter(|k| o.has(k)) {
                e.put(k, o[k].clone());
            }
            (self.emit)(e);
        }
        let proved = prove::finish(&before, &features, outcomes, charts);
        let p = self.take(&cfg, &proved, &features, "after", false, Some((code, answers)))?;
        let p = ws.write_proposal(&p)?;
        let run = &p["lastRun"];
        ws.append_run(&p, run, &tests)?;
        let written = ws.write_summary(&p, &features)?;
        let (due, level, ok) = (prop::due_of(&p), cfg.s("enforcement"), run.filled("ok"));
        let status = match (ok, p.s("status")) {
            (false, _) => "not-proved",
            (_, "proved") => "proved",
            _ => "waiting-for-review",
        };
        let body = joined(json!({ "status": status, "proposal": p["slug"], "enforcement": level }), &run_body(run))
            .with_if(!due.signoffs.is_empty(), "signoffsDue", due.signoffs)
            .with_if(!due.unexpected.is_empty(), "unexpected", picked(p.list("unexpected"), |u| due.unexpected.iter().any(|d| d == u.s("id"))))
            .with_if(!due.changes_requested.is_empty(), "changesRequested", due.changes_requested);
        Ok((exit_for(ok, level), body.with("summary", written).with("feedback", feedback(&p, &features))))
    }

    fn show(&self) -> Result<Done, Stop> {
        let Some(id) = self.args.rest(0) else { return stop(2, json!({ "error": "usage: lastro show <proof> [--json]" })) };
        let cfg = self.ws.config_or_empty()?;
        let (features, proposals) = (self.ws.features()?, self.ws.proposals()?);
        let of = |holder: &J| ids::find(holder.list("proofs"), "proof", id).cloned();
        let established = ids::find(features.iter().flat_map(|f| f.list("proofs")), "proof", id).cloned().map(|x| (x, cfg["models"].clone()));
        let found = established.or_else(|| proposals.iter().rev().find_map(|p| Some((of(p)?, self.with_setup(&cfg, p)["models"].clone()))));
        let Some((proof, models)) = found else { return stop(1, json!({ "status": "not-found", "error": format!("no proof {id} in the open proposals or in docs/features") })) };
        let r = notation::render(&proof, models.at(proof.s("model")))?;
        Ok((0, json!({ "status": "show", "proof": proof["slug"], "text": r["text"] }).with_if(self.args.on("json"), "lines", or_null(&r, "lines"))))
    }

    /// The recorded tests of a proof, in the last run that had it or in `--run`.
    fn tests(&self) -> Result<Done, Stop> {
        let (a, ws) = (self.args, self.ws);
        let Some(id) = a.rest(0) else { return stop(2, json!({ "error": "usage: lastro tests <proof> [--run <n>] [--failed]" })) };
        let (features, proposals, asked) = (ws.features()?, ws.proposals()?, a.number::<u64>("run")?);
        let all = proposals.iter().chain(&features).flat_map(|x| x.list("proofs"));
        let proof = &ids::slug_in(all, "proof", id);
        let has = |r: &J| r.list("outcomes").iter().any(|o| o.s("proof") == *proof);
        // The proposal that ran it last: its runs are the ones `--run` counts.
        let last = proposals.iter().map(|p| (p, ws.runs(p))).filter(|(_, runs)| runs.iter().any(has)).max_by_key(|(_, runs)| runs.last().map(|r| r.s("at").to_string()));
        let Some((p, runs)) = last else { return stop(1, json!({ "status": "not-found", "error": format!("no run of a proposal has the proof {id}") })) };
        let found = match asked {
            Some(n) => runs.iter().find(|r| r["run"] == n),
            None => runs.iter().rfind(|r| has(r)),
        };
        let slug = p.s("slug");
        let Some(run) = found else { return stop(1, json!({ "status": "not-found", "error": format!("{slug} has no run {}: its runs go from 1 to {}", asked.unwrap_or(0), runs.len()) })) };
        let n = run.at("run").as_u64().unwrap_or(0);
        let about = json!({ "proposal": slug, "proof": proof, "run": n, "at": run["at"] });
        let none = |why: String| stop(1, joined(json!({ "status": "no-tests", "error": why }), &about));
        let Some(t) = ws.tests(p, n, proof) else {
            return none(format!("run {n} of {slug} has no recorded tests: it ran before Lastro recorded them, or they went when the proposal was applied. Run `lastro prove {slug}` to record them"));
        };
        let rows = t.list("rows");
        if rows.is_empty() {
            let outcome = run.list("outcomes").iter().find(|o| o.s("proof") == *proof).unwrap_or(&J::Null);
            let why = if outcome.filled("note") { format!(" ({})", outcome.s("note")) } else { String::new() };
            return none(format!("the code of {proof} answered nothing in run {n}{why}"));
        }
        let check = t.list("proofs").iter().find(|x| x.s("slug") == *proof).unwrap_or(&J::Null);
        let all = recorded::results(check, t.at("model"), rows)?;
        let passed = all.iter().filter(|x| x.filled("passed")).count();
        let shown: J = all.iter().filter(|x| !a.on("failed") || !x.filled("passed")).cloned().collect();
        let body = joined(json!({ "status": "tests" }), &about).with_if(t.has("reusedFrom"), "reusedFrom", or_null(&t, "reusedFrom"));
        Ok((0, body.with("total", all.len()).with("passed", passed).with("failed", all.len() - passed).with("tests", shown)))
    }

    fn waive(&self) -> Result<Done, Stop> {
        let (a, ws) = (self.args, self.ws);
        let given = |k: &str| a.flag(k).filter(|v| *v != "true");
        let (Some(proof), Some(reason)) = (a.rest(0), given("reason")) else {
            return stop(2, json!({ "error": "usage: lastro waive <proof> --reason <text> [--as <name>] [--proposal <P>]" }));
        };
        let features = ws.features()?;
        let proof = &ids::slug_in(features.iter().flat_map(|f| f.list("proofs")), "proof", proof);
        let who = given("as").map_or_else(|| reviewer::find().s("reviewer").to_string(), String::from);
        let here = |p: &J| is_open(p) && p.at("lastRun").list("outcomes").iter().any(|x| x.s("proof") == *proof && x.s("role") == "regression" && x.s("verdict") == "not-run");
        let mut candidates = match a.flag("proposal") {
            Some(r) => vec![self.proposal(Some(r))?],
            None => ws.proposals()?.into_iter().filter(here).collect(),
        };
        if candidates.len() > 1 {
            let ids: Vec<&str> = candidates.iter().map(|p| p.s("slug")).collect();
            return stop(2, json!({ "error": format!("{proof} did not run in several proposals ({}): name one with --proposal", ids.join(", ")) }));
        }
        let Some(before) = candidates.pop() else { return stop(2, json!({ "error": format!("no open proposal has {proof} as a regression that did not run: name one with --proposal") })) };
        let p = prop::waive(&before, proof, &who, reason, &now())?;
        ws.write_proposal(&p)?;
        ws.refresh_summary(&p, &features)?;
        let waiver = p.list("waivers").iter().find(|w| w.s("proof") == *proof);
        let blocking: J = prop::blocking(&p).iter().map(|x| x["proof"].clone()).collect();
        Ok((0, json!({ "status": "waived", "proposal": p["slug"], "waiver": waiver, "blocking": blocking })))
    }

    fn apply(&self) -> Result<Done, Stop> {
        let ws = self.ws;
        let features = ws.features()?;
        let p = self.proposal(self.args.rest(0))?;
        let cfg = ws.config_or_empty()?;
        let level = cfg.s("enforcement");
        let done = prop::apply(&p, &features, level)?;
        self.write_features(&features, &done.features, &done.written, &done.removed)?;
        for f in done.features.iter().filter(|f| done.written.iter().any(|w| w == f.s("slug"))) {
            // The after demonstrations become the feature's current ones: the before of its next change.
            let after: Vec<PathBuf> = p.list("snapshots").iter().filter(|x| x["feature"] == f["slug"] && x.s("side") == "after").map(|x| ws.file(x.s("path"))).filter(|f| f.exists()).collect();
            if !after.is_empty() {
                ws.write_demonstrations(f, &after)?;
            }
        }
        let setup = p.at("setup");
        if setup.is_object() {
            let (models, subjects) = survey::setup_of(&p, &cfg["models"], &cfg["subjects"]);
            ws.write_config(&models, &subjects)?;
        }
        ws.write_proposal(&done.proposal)?;
        ws.keep_last_tests(&done.proposal);
        let written = ws.write_summary(&done.proposal, &features)?;
        let body = json!({ "status": "applied", "proposal": p["slug"], "enforcement": level, "written": done.written, "removed": done.removed, "baseline": prop::baseline_of(&done.features), "unproved": p.at("lastRun").list("unproved") })
            .with_if(!done.unpassed.is_empty(), "unpassed", done.unpassed)
            .with_if(setup.is_object(), "config", json!({ "models": setup.at("models").keys(), "subjects": setup.at("subjects").keys() }));
        Ok((0, body.with("summary", written)))
    }

    fn export(&self) -> Result<Done, Stop> {
        let p = self.proposal(self.args.rest(0))?;
        let b = bundle::build(&p, self.ws.files_of(&p)?)?;
        let out = absolute(self.args.flag("out").unwrap_or(&format!("{}.lastro-bundle.json", p.s("slug"))));
        write(&out, bundle::text(&b))?;
        Ok((0, json!({ "status": "exported", "proposal": p["slug"], "file": text(&out), "sha256": b["sha256"], "files": b.list("files").len() })))
    }

    fn import(&self) -> Result<Done, Stop> {
        let ws = self.ws;
        let Some(path) = self.args.rest(0) else { return stop(2, json!({ "error": "usage: lastro import <bundle> [--force]" })) };
        if !ws.exists() {
            return stop(2, json!({ "error": format!("no workspace at {}: run `lastro init` first", ws.dir.display()) }));
        }
        let b = read_json(&absolute(path)).map_err(|e| format!("cannot read the bundle {path}: {e}"))?;
        let local = ids::find(&ws.proposals()?, "proposal", b.s("proposal")).cloned().unwrap_or_default();
        let (mut p, files) = bundle::check(&b, &ws.features()?, &local, self.args.on("force"))?;
        ws.replace_files(&p, &files)?;
        // The number it had on the other computer, unless another proposal has it here.
        let came = p.s("id").to_string();
        let mut n = Numbers::open(ws)?;
        let elsewhere = ws.proposals()?.iter().any(|x| x.s("id") == came && x["slug"] != p["slug"]);
        if came.is_empty() || elsewhere || n.taken(&came, p.s("slug")) {
            p.drop_key("id");
        } else {
            n.keep(&came, p.s("slug"))?;
        }
        drop(n);
        ws.number_again(&mut p)?;
        let changed = (!came.is_empty() && p.s("id") != came).then(|| json!([{ "kind": "proposal", "slug": p["slug"], "from": came, "to": p["id"] }]));
        Ok((0, json!({ "status": "imported", "proposal": p["slug"], "id": p["id"], "stage": stage(&p), "files": files.len() }).with_if(!local.is_null(), "replaced", true).with_if(changed.is_some(), "renumbered", changed)))
    }

    fn ui(&self) -> Result<Done, Stop> {
        let (a, ws) = (self.args, self.ws);
        if !ws.exists() {
            return stop(2, json!({ "error": format!("no workspace at {}: run `lastro init` first", ws.dir.display()) }));
        }
        let port = a.number::<u16>("port")?;
        if a.on("serve") {
            return Ok((0, json!({ "status": "stopped", "port": ui::serve(&ws.dir, port, a.number("idle")?)? })));
        }
        if a.on("hub") {
            ui::hub(&ws.root, port)?;
            return Ok((0, json!({ "status": "stopped" })));
        }
        // The proposal's page: the one named, else the latest open one, else the list.
        let id = match a.rest(0) {
            Some(r) => Some(self.proposal(Some(r))?),
            None => ws.proposals()?.into_iter().rfind(is_open),
        }
        .map(|p| p.s("slug").to_string());
        // The repository's persistent server, when it answers and no port was asked for, has every worktree's page.
        let body = match ui::running_hub(&ws.dir).filter(|_| port.is_none()) {
            Some(h) => {
                let at = format!("http://127.0.0.1:{}/w/{}/", h["port"], share::component(h.s("name")));
                json!({ "status": "ui", "url": ui::page(&at, id.as_deref()), "pid": h["pid"], "port": h["port"], "reused": true, "hub": true })
            }
            None => {
                let (port, pid, reused) = ui::ensure(&ws.dir, a.flag("port"), a.flag("idle"))?;
                json!({ "status": "ui", "url": ui::page(&format!("http://127.0.0.1:{port}/"), id.as_deref()), "pid": pid, "port": port, "reused": reused })
            }
        };
        Ok((0, body.with_if(id.is_some(), "proposal", id)))
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn run(line: &[&str]) -> Done {
        answer(&line.iter().map(|s| s.to_string()).collect::<Vec<_>>(), &|_| {})
    }

    #[test]
    fn arguments_help_and_sections() {
        let a = Args::parse(&["prove", "x", "--fresh", "m.js", "--jobs", "3", "--stream"].map(String::from));
        assert_eq!((a.rest(0), a.rest(1), a.flag("jobs"), a.on("fresh")), (Some("x"), Some("m.js"), Some("3"), true));
        assert!(run(&["regress", "--help"]).1.s("usage").contains("regress [<module.js>]") && !run(&["regress", "-h"]).1.s("usage").contains("  whoami"));
        assert_eq!(run(&["nope", "--help"]).0, 2);
        assert_eq!(section("# A\nx\n## B\ny\n# C\nz", " a "), Ok("x\n## B\ny".into()));
        assert!(section("# A", "Missing").is_err());
    }
}
