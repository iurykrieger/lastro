//! Proving: what runs in a proof run, what each pair of model and subject came to, and what the run means for the
//! proposal. The code itself is run by the host (see [`Pair`]).

use super::derive::{is_machine, machine_clause, plan_of};
use super::proposal::{forward_intents, is_approved, list_as, live_changes, passed_proofs, with_status};
use super::{ids as names, refuse, Fail};
use crate::chart;
use crate::js::{canonical, json, Get, Set, J};
use crate::lsl::Env;
use crate::machine::{Exploration, MachineClause, MachineEvent, MachineModel, MachineOptions, MachineRequest};
use crate::oracle::{Oracle, Pending};
use crate::verify::{verify, Options, Request, Source};

/// A proof of the run and why it is there: `proposal`, `regression`, `superseded` or `feature`.
pub type Listed<'a> = (&'a J, &'static str);

/// The proofs of a proposal's run: its own, every feature's (one that fails is a regression) and the ones it replaces,
/// which run only to note the ones that still pass.
pub fn listed<'a>(p: &'a J, features: &'a [J]) -> Fail<Vec<Listed<'a>>> {
    let id = p.s("slug");
    if !is_approved(p) {
        return refuse(&[format!("{id} is not approved")]);
    }
    if p.list("proofs").is_empty() && forward_intents(p).iter().any(|i| i.s("provability") != "beyond-proof") {
        return refuse(&[format!("{id} has no proofs: run derive first")]);
    }
    let gone = p.strs("supersedes");
    let superseded = |x: &J| gone.iter().any(|g| g == x.s("slug"));
    let removed: Vec<&str> = live_changes(p).iter().filter(|c| c.s("change") == "remove").map(|c| c.s("feature")).collect();
    let existing = || features.iter().flat_map(passed_proofs);
    let mut set: Vec<Listed> = p.list("proofs").iter().map(|x| (x, "proposal")).collect();
    set.extend(existing().filter(|x| !superseded(x) && !removed.contains(&x.s("feature"))).map(|x| (x, "regression")));
    set.extend(existing().filter(|x| superseded(x)).map(|x| (x, "superseded")));
    Ok(set)
}

/// Every passed proof of every feature.
pub fn regressions(features: &[J]) -> Vec<Listed<'_>> {
    features.iter().flat_map(passed_proofs).map(|x| (x, "regression")).collect()
}

/// The outcome of one proof in a run.
pub fn outcome((x, role): Listed, r: &J, reused_from: &J) -> J {
    json!({ "proof": x["slug"], "feature": x["feature"] })
        .with_if(x.filled("intent"), "intent", x.at("intent").clone())
        .with("role", role)
        .with("verdict", r["verdict"].clone())
        .with("passed", r["passed"].clone())
        .with_if(r.has("counterexample"), "counterexample", r.at("counterexample").clone())
        .with_if(r.filled("note"), "note", r.at("note").clone())
        .with_if(!reused_from.is_null(), "reusedFrom", reused_from.clone())
}

pub fn not_run(why: impl Into<String>) -> J {
    json!({ "verdict": "not-run", "passed": false, "note": why.into() })
}

/// What a run has to do: the proofs driven through a surface, the pairs of model and subject, and the outcomes known
/// without running anything. Each is given by its place in the list.
#[derive(Default)]
pub struct Work {
    pub driven: Vec<usize>,
    pub pairs: Vec<PairWork>,
    pub known: Vec<(usize, J)>,
}

/// The proofs of one model on one subject: what runs together, over one table of inputs and answers.
pub struct PairWork {
    pub model: String,
    pub subject: String,
    pub proofs: Vec<usize>,
}

pub fn work(set: &[Listed], models: &J, subjects: &[String]) -> Work {
    let mut w = Work::default();
    for (i, (x, _)) in set.iter().enumerate() {
        let (model, subject) = (x.s("model"), x.s("subject"));
        if ["driven", "property"].contains(&x.at("check").s("kind")) {
            w.driven.push(i);
        } else if !models.has(model) {
            w.known.push((i, not_run(format!("model {model} is not declared"))));
        } else if !subjects.iter().any(|s| s == subject) {
            w.known.push((i, not_run(format!("subject {subject} is not available"))));
        } else if let Some(pair) = w.pairs.iter_mut().find(|p| p.model == model && p.subject == subject) {
            pair.proofs.push(i);
        } else {
            w.pairs.push(PairWork { model: model.into(), subject: subject.into(), proofs: vec![i] });
        }
    }
    w
}

/// Every proof of a feature, or one, by id or slug: what a test of the application checks.
pub fn asked<'a>(id: &str, features: &'a [J]) -> Fail<Vec<Listed<'a>>> {
    let all = |f: &'a J| f.list("proofs").iter().map(|x| (x, "feature"));
    let set: Vec<Listed> = match names::find(features, "feature", id) {
        Some(f) => all(f).collect(),
        None => names::find(features.iter().flat_map(|f| f.list("proofs")), "proof", id).map(|x| (x, "feature")).into_iter().collect(),
    };
    if set.is_empty() { Err(format!("{id} is not a proof of this workspace, nor a feature with proofs")) } else { Ok(set) }
}

/// Why a test that checked these outcomes fails; empty when every proof passed.
pub fn failure(outcomes: &[J]) -> String {
    let one = |x: &J| {
        let mut l = vec![format!("{} is {}", x.s("proof"), x.s("verdict"))];
        if x.has("counterexample") {
            let c = x.at("counterexample");
            l.push(format!("  counterexample: for {} the code {}", canonical(c.at("input")), super::summary::answered(c)));
        }
        if x.filled("note") {
            l.push(format!("  {}", x.s("note")));
        }
        l.join("\n")
    };
    outcomes.iter().filter(|x| !x.filled("passed")).map(one).collect::<Vec<_>>().join("\n")
}

// One pair -----------------------------------------------------------------------------------------------------------

/// The proofs of one model on one subject, being checked. [`Pair::run`] goes on from where a missing answer stopped it
/// and ends with `{outcomes: [{proof, verdict, passed, counterexample?, note?}], chart?}`.
pub struct Pair {
    outcomes: Vec<J>,
    machine: Option<Box<Exploration>>,
    /// The machine clauses the diagram shows, once the machine was checked.
    chart: Option<(MachineModel, Vec<MachineClause>)>,
    plan: Option<Box<Request>>,
}

fn passed(verdict: &str) -> bool {
    ["proved", "evidenced"].contains(&verdict)
}

impl Pair {
    /// `drawn` names the proofs whose machine is drawn; empty draws none.
    pub fn new(model: &J, proofs: &[&J], drawn: &[String], options: &Options) -> Fail<Pair> {
        let name = model.s("name");
        let bad = |e: serde_json::Error| format!("model {name}: {e}");
        let mut pair = Pair { outcomes: vec![], machine: None, chart: None, plan: None };
        let machine: Vec<&&J> = proofs.iter().filter(|x| x.at("check").s("kind") == "machine").collect();
        if !machine.is_empty() && !is_machine(model) {
            pair.outcomes = machine.iter().map(|x| not_run(format!("model {name} is not a state machine")).with("proof", x["slug"].clone())).collect();
        } else if !machine.is_empty() {
            let m: MachineModel = serde_json::from_value(model.clone()).map_err(bad)?;
            let mut clauses: Vec<MachineClause> = vec![];
            for x in machine {
                let c = machine_clause(x.s("slug"), x.at("check")).with_if(x.filled("lean"), "lean", x.at("lean").clone());
                clauses.push(serde_json::from_value(c).map_err(|e| format!("{}: {e}", x.s("slug")))?);
            }
            let shown: Vec<MachineClause> = clauses.iter().filter(|c| drawn.contains(&c.id)).cloned().collect();
            pair.chart = (!shown.is_empty()).then(|| (m.clone(), shown));
            let options = MachineOptions { limit: options.exhaustive_limit.map(|n| n as usize), seed: options.seed, tools: options.tools.clone(), ..Default::default() };
            pair.machine = Some(Box::new(Exploration::new(MachineRequest { machine: m, clauses, options })));
        }
        if !options.cases.is_empty() || options.only_cases {
            if is_machine(model) {
                return Err(format!("model {name} is a state machine: its runs start from its initial state, not from test cases"));
            }
            options.cases_of(&serde_json::from_value(model.clone()).map_err(bad)?)?;
        }
        pair.plan = plan_of(proofs, model)?.map(|plan| Box::new(Request { plan, intents: vec![], uncovered: vec![], traces: vec![], source: Source::Code, options: options.clone() }));
        Ok(pair)
    }

    pub fn run(&mut self, oracle: &mut Oracle) -> Result<J, Pending> {
        if let Some(x) = &mut self.machine {
            let report = x.run(oracle)?;
            self.machine = None;
            for r in &report.clauses {
                let r = match &report.setup {
                    Some(why) => not_run(format!("setup: {why}")).with("proof", r.clause_id.clone()),
                    None => {
                        let what = match (r.method, r.kind) {
                            ("random-walk", _) => "steps",
                            (_, "step") => "steps checked",
                            _ => "states",
                        };
                        let note = [Some(format!("{}: {} {what}", r.method, r.checked)), r.note.clone(), report.errors.first().cloned()];
                        let path = r.path.as_ref().filter(|_| r.verdict == "violated");
                        json!({ "proof": r.clause_id, "verdict": r.verdict, "passed": passed(r.verdict) })
                            .with_if(path.is_some(), "counterexample", path.map(|p| json!({ "input": { "path": path_text(p) }, "output": r.state })))
                            .with("note", note.into_iter().flatten().filter(|n| !n.is_empty()).collect::<Vec<_>>().join("; "))
                    }
                };
                self.outcomes.push(r);
            }
        }
        if let Some(req) = &self.plan {
            let report = verify(req, oracle)?;
            for r in &report.clauses {
                let r = json!({ "proof": r.clause_id, "verdict": r.verdict, "passed": passed(r.verdict) })
                    .with_if(r.counterexample.is_some(), "counterexample", json!(r.counterexample))
                    .with_if(r.note.is_some(), "note", r.note.clone());
                self.outcomes.push(r);
            }
            for r in &report.scenarios {
                let input = || req.plan.scenarios.iter().find(|s| s.id == r.scenario_id).map(|s| json!(s.input));
                let r = match (&report.setup, r.status) {
                    (Some(_), _) => not_run("").with("proof", r.scenario_id.clone()),
                    (_, "passed") => json!({ "proof": r.scenario_id, "verdict": "evidenced", "passed": true }),
                    _ => json!({ "proof": r.scenario_id, "verdict": "violated", "passed": false, "counterexample": { "input": input(), "output": r.output } }).with_if(r.error.is_some(), "note", r.error.clone()),
                };
                self.outcomes.push(r);
            }
            if let Some(why) = &report.setup {
                let ids: Vec<&str> = req.plan.clauses.iter().map(|c| c.id.as_str()).chain(req.plan.scenarios.iter().map(|s| s.id.as_str())).collect();
                for o in self.outcomes.iter_mut().filter(|o| ids.contains(&o.s("proof"))) {
                    let id = o["proof"].clone();
                    *o = not_run(format!("setup: {why}")).with("proof", id);
                }
            }
            self.plan = None;
        }
        let done = json!({ "outcomes": self.outcomes });
        let Some((m, clauses)) = &self.chart else { return Ok(done) };
        if oracle.setup.is_some() || !m.problems().is_empty() {
            return Ok(done);
        }
        let bad = self.outcomes.iter().find(|o| clauses.iter().any(|c| c.id == o.s("proof")) && o.s("verdict") == "violated" && o.has("counterexample"));
        let path = bad.map(|o| parse_path(o["counterexample"]["input"].s("path"))).unwrap_or_default();
        Ok(done.with("chart", chart::mermaid(m, clauses, &path, oracle)?))
    }
}

/// `read@1 write{"v":1}@2`
fn path_text(path: &[MachineEvent]) -> String {
    let one = |e: &MachineEvent| format!("{}{}@{}", e.event, if e.input.is_empty() { String::new() } else { crate::lsl::json(&e.input) }, e.actor);
    path.iter().map(one).collect::<Vec<_>>().join(" ")
}

fn parse_path(s: &str) -> Vec<MachineEvent> {
    // ponytail: an event input with a space inside a text ends the path early, so the diagram marks less of it.
    s.split(' ')
        .map_while(|t| {
            let (head, actor) = t.rsplit_once('@')?;
            let (event, input) = head.split_at(head.find('{').unwrap_or(head.len()));
            let input: Env = if input.is_empty() { Env::new() } else { serde_json::from_str(input).ok()? };
            Some(MachineEvent { actor: actor.parse().ok()?, event: event.into(), input })
        })
        .collect()
}

// What the run means ------------------------------------------------------------------------------------------------

fn ids(outcomes: &[J], role: &str, passed: bool) -> Vec<String> {
    outcomes.iter().filter(|x| x.s("role") == role && x.filled("passed") == passed).map(|x| x.s("proof").into()).collect()
}

fn not_run_ids(outcomes: &[J]) -> Vec<String> {
    outcomes.iter().filter(|x| x.s("verdict") == "not-run").map(|x| x.s("proof").into()).collect()
}

/// The status, verdict and evidence an outcome gives its proof.
fn settle(x: &mut J, r: &J) {
    x.put("status", if r.filled("passed") { "passed" } else { "failed" });
    x.put("verdict", r["verdict"].clone());
    x.put("evidence", match r.s("verdict") {
        "proved" => "formal",
        "not-run" => "none",
        _ => "empirical",
    });
}

/// The features left with no proof after apply.
fn unproved_after(p: &J, features: &[J]) -> Vec<String> {
    let gone = p.strs("supersedes");
    let changes = live_changes(p);
    let of = |f: &str| p.list("proofs").iter().any(|x| x.s("feature") == f);
    let change = |f: &J| changes.iter().find(|c| c["feature"] == f["slug"]).map_or("", |c| c.s("change"));
    let kept = features.iter().filter(|f| change(f) != "remove" && !of(f.s("slug")) && passed_proofs(f).all(|x| gone.iter().any(|g| g == x.s("slug")))).map(|f| f.s("slug"));
    let added = changes.iter().filter(|c| c.s("change") == "add" && !of(c.s("feature"))).map(|c| c.s("feature"));
    kept.chain(added).map(String::from).collect()
}

/// The proposal after a run: each proof with its verdict, `lastRun`, and the state machines drawn, by model.
pub fn finish(p: &J, features: &[J], outcomes: Vec<J>, charts: J) -> J {
    let broken = ids(&outcomes, "regression", false);
    let own: Vec<&J> = outcomes.iter().filter(|x| x.s("role") == "proposal").collect();
    let ok = own.iter().all(|x| x.filled("passed")) && broken.is_empty();
    let mut next = p.clone();
    // A waiver holds only while its regression still cannot run here.
    let still = |w: &J| outcomes.iter().any(|x| x.s("role") == "regression" && x.s("verdict") == "not-run" && x["proof"] == w["proof"]);
    if next.has("waivers") {
        next.list_mut("waivers").retain(still);
        if !next.filled("waivers") {
            next.drop_key("waivers");
        }
    }
    for x in list_as(&mut next, "proofs") {
        if let Some(r) = own.iter().find(|r| r["proof"] == x["slug"]) {
            settle(x, r);
        }
    }
    let run = json!({ "ok": ok, "outcomes": outcomes, "regressions": broken, "notRun": not_run_ids(&outcomes), "replacedStillPass": ids(&outcomes, "superseded", true), "unproved": unproved_after(p, features) });
    next.put("lastRun", run);
    if charts.as_object().is_some_and(|c| !c.is_empty()) {
        next.put("statecharts", charts);
    } else {
        next.drop_key("statecharts");
    }
    with_status(next)
}

/// The run of every feature's passed proofs alone.
pub fn regress(features: &[J], outcomes: Vec<J>) -> J {
    let broken = ids(&outcomes, "regression", false);
    let unproved: Vec<&str> = features.iter().filter(|f| passed_proofs(f).next().is_none()).map(|f| f.s("slug")).collect();
    json!({ "ok": broken.is_empty(), "outcomes": outcomes, "regressions": broken, "notRun": not_run_ids(&outcomes), "replacedStillPass": [], "unproved": unproved })
}

/// Said with every failing feature proof: it never goes back to the code.
pub const FEATURE_NOTE: &str = "These proofs come from the features' own descriptions, and the code is the reference: a failing one means the description is wrong (change it with a proposal) or the code has a bug the user decides about. Do not change the code to make it pass.";

/// Every proof of every feature: the passed ones as regressions, the others to pass for the first time.
pub fn feature_set(features: &[J]) -> Vec<Listed<'_>> {
    features.iter().flat_map(|f| f.list("proofs")).map(|x| (x, if x.s("status") == "passed" { "regression" } else { "feature" })).collect()
}

/// The features whose proofs changed after such a run, and the run: `{features, run}`.
pub fn features_after(features: &[J], outcomes: Vec<J>) -> J {
    let mut after = features.to_vec();
    let mut changed: Vec<J> = vec![];
    for f in &mut after {
        if f.list("proofs").iter().all(|x| x.s("status") == "passed") {
            continue;
        }
        for x in list_as(f, "proofs").filter(|x| x.s("status") != "passed") {
            if let Some(r) = outcomes.iter().find(|r| r["proof"] == x["slug"]) {
                settle(x, r);
            }
        }
        changed.push(f.clone());
    }
    let (failed, broken) = (ids(&outcomes, "feature", false), ids(&outcomes, "regression", false));
    let unproved: Vec<&str> = after.iter().filter(|f| passed_proofs(f).next().is_none()).map(|f| f.s("slug")).collect();
    let not_run = not_run_ids(&outcomes);
    let run = json!({ "ok": failed.is_empty() && broken.is_empty(), "outcomes": outcomes, "failed": failed, "regressions": broken, "notRun": not_run, "unproved": unproved });
    let run = run.with_if(!failed.is_empty(), "note", FEATURE_NOTE);
    json!({ "features": changed, "run": run })
}

/// The results a run reused from earlier ones, each with the date of the run it comes from.
pub fn reused(outcomes: &[J]) -> Vec<J> {
    outcomes.iter().filter(|x| x.filled("reusedFrom")).map(|x| json!({ "proof": x["proof"], "at": x["reusedFrom"] })).collect()
}

/// The inputs a pair's snapshots show, as canonical texts: a kept result keeps the code's answers for them.
pub fn shown_inputs(model: &J, proofs: &[&J]) -> Option<Vec<String>> {
    let m: crate::verify::Model = serde_json::from_value(model.clone()).ok()?;
    let given = |x: &&&J| x.at("check").s("kind") == "scenario";
    let scenarios: Vec<Env> = proofs.iter().filter(given).filter_map(|x| serde_json::from_value(x["check"]["input"].clone()).ok()).collect();
    Some(super::snapshots::example_inputs(&m, &scenarios).0.iter().map(|e| canonical(&json!(e))).collect())
}
