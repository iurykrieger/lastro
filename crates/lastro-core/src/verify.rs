//! Function models: every clause, scenario and intent of a proof plan against what the code answers.
//!
//! - Finite input space: every input, `proved` (formal). The engine enumerates the space itself, so `proved` needs an
//!   answer for each input of it.
//! - Otherwise: seeded samples, `evidenced` (empirical, rule of three).
//! - A run that threw or left its domain violates every clause that speaks of its input. It is never left out.
//! - A clause must reject at least one planted mutant, or it is `weak`; one whose if-part never holds is `vacuous`.
//! - Clauses no output can satisfy together come back as decisions.

use crate::choose::{self, decide, Outcome, Statement, Tried};
use crate::domain::{enumerate, sample, space_size, Domain, Rng, Table};
use crate::lean;
use crate::lsl::{defined, eval, fails_inside, holds, is_recursive, json, op, reads_outputs, substitute, walk, Ctx, Defs, Env, Expr, LslError, Op, Type, Value};
use crate::oracle::{Answer, Oracle, Pending};
use crate::smt;
use crate::terms::{using, Unsupported};
use serde::{Deserialize, Serialize};
use std::collections::{BTreeMap, BTreeSet, HashSet};

#[derive(Debug, Clone, Deserialize)]
pub struct Model {
    pub name: String,
    pub inputs: Table,
    pub outputs: Table,
    #[serde(default)]
    pub defs: Defs,
    /// The outputs as the model itself defines them, over in.*: what a solver can prove.
    #[serde(default)]
    pub defines: Option<BTreeMap<String, Expr>>,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Clause {
    pub id: String,
    #[serde(default)]
    pub intent_ids: Vec<String>,
    #[serde(default)]
    pub description: String,
    #[serde(default)]
    pub requires: Option<Expr>,
    pub ensures: Expr,
    #[serde(default)]
    pub assumes: Vec<String>,
    /// The Lean proof of the clause (tactics), for when it comes to Lean.
    #[serde(default)]
    pub lean: Option<String>,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Scenario {
    pub id: String,
    #[serde(default)]
    pub intent_ids: Vec<String>,
    pub input: Env,
    pub expect: Expr,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Assumption {
    pub id: String,
    #[serde(default)]
    pub intent_ids: Vec<String>,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct BeyondProof {
    pub intent_id: String,
    pub reason: String,
    #[serde(default)]
    pub note: String,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Plan {
    pub model: Model,
    pub clauses: Vec<Clause>,
    #[serde(default)]
    pub scenarios: Vec<Scenario>,
    #[serde(default)]
    pub assumptions: Vec<Assumption>,
    #[serde(default)]
    pub beyond_proof: Vec<BeyondProof>,
}

#[derive(Debug, Clone, Deserialize)]
pub struct Intent {
    pub id: String,
    #[serde(default)]
    pub statement: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Trace {
    pub input: Env,
    pub output: Env,
    #[serde(default, rename = "ref", skip_serializing_if = "Option::is_none")]
    pub reference: Option<String>,
}

/// Where the outputs come from.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Default, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Source {
    /// The host runs the code on every input the engine asks for.
    #[default]
    Code,
    /// A recorded table, given with the request: what it lacks is missing, never asked for.
    Table,
    /// Nothing to run: only recorded traces, or only the plan.
    None,
}

#[derive(Debug, Clone, Default, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct Options {
    /// Max input-space size enumerated (default 100,000).
    pub exhaustive_limit: Option<u64>,
    /// Inputs sampled when the space is larger (default 2,000).
    pub samples: Option<usize>,
    pub seed: Option<u32>,
    pub mutation: Option<bool>,
    /// Max output-space size for the consistency check (default 4,096).
    pub consistency_limit: Option<u64>,
    /// The solvers the host can run.
    pub tools: Vec<String>,
    /// Inputs the application's own tests use, checked before any sample.
    pub cases: Vec<serde_json::Value>,
    /// Checks the cases and nothing else.
    pub only_cases: bool,
}

impl Options {
    /// The cases as inputs of the model; an error names the first one that is not.
    pub fn cases_of(&self, model: &Model) -> Result<Vec<Env>, String> {
        if self.only_cases && self.cases.is_empty() {
            return Err(format!("only the test cases were to be checked, and there is none for the model {}", model.name));
        }
        let one = |(i, raw): (usize, &serde_json::Value)| {
            let refused = |why: String| format!("test case {} does not fit the model {}: {why} in {raw}", i + 1, model.name);
            let case = serde_json::from_value::<Env>(raw.clone()).map_err(|_| refused("it is not an input".into()))?;
            if let Some(k) = case.keys().find(|k| !model.inputs.contains_key(*k)) {
                return Err(refused(format!("the model has no input {k}")));
            }
            match model.inputs.iter().find(|(k, d)| !case.get(*k).is_some_and(|v| d.contains(v))) {
                Some((k, _)) if !case.contains_key(k) => Err(refused(format!("{k} is missing"))),
                Some((k, _)) => Err(refused(format!("{k} is outside its domain"))),
                None => Ok(case),
            }
        };
        self.cases.iter().enumerate().map(one).collect()
    }
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Request {
    pub plan: Plan,
    /// The approved intents, to roll the clauses up to.
    #[serde(default)]
    pub intents: Vec<Intent>,
    /// The ones with no derived obligation.
    #[serde(default)]
    pub uncovered: Vec<String>,
    #[serde(default)]
    pub traces: Vec<Trace>,
    #[serde(default)]
    pub source: Source,
    #[serde(default)]
    pub options: Options,
}

#[derive(Debug, Clone, Serialize)]
pub struct Counterexample {
    pub input: Env,
    /// Null when the code threw.
    pub output: serde_json::Value,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub error: Option<String>,
}

#[derive(Debug, Clone, Serialize)]
pub struct Mutants {
    pub total: usize,
    pub killed: usize,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ClauseResult {
    pub clause_id: String,
    pub verdict: &'static str,
    pub evidence: &'static str,
    pub method: &'static str,
    pub checked: usize,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub failure_rate_upper_bound95: Option<f64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub counterexample: Option<Counterexample>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub mutants: Option<Mutants>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub traces_checked: Option<usize>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub trace_violation: Option<Trace>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub note: Option<String>,
    /// The technologies that came before `method` and why each did not decide.
    #[serde(skip_serializing_if = "Vec::is_empty")]
    pub tried: Vec<Tried>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ScenarioResult {
    pub scenario_id: String,
    /// `passed`, `failed` or `not-run`.
    pub status: &'static str,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub output: Option<serde_json::Value>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub error: Option<String>,
}

#[derive(Debug, Clone, Serialize)]
pub struct Choice {
    pub label: String,
    pub consequence: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Decision {
    pub id: String,
    pub intent_ids: Vec<String>,
    pub question: String,
    pub options: Vec<Choice>,
    pub recommended: usize,
    pub origin: &'static str,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct IntentResult {
    pub intent_id: String,
    pub statement: String,
    pub verdict: &'static str,
    pub evidence: Vec<&'static str>,
    pub clauses: Vec<String>,
    pub assumptions: Vec<String>,
    pub scenarios: Vec<String>,
    pub confidence: f64,
    pub notes: Vec<String>,
}

#[derive(Debug, Clone, Default, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Coverage {
    /// Size of the declared input space, null when infinite.
    pub space: Option<u64>,
    /// Test cases of the application among the inputs, checked first; absent when every input was.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub cases: Option<usize>,
    /// Inputs with one answer, inside its domain.
    pub rows: usize,
    pub complete: bool,
    pub missing: usize,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub first_missing: Option<Env>,
    /// Inputs the code failed on: it threw, or its output was outside its domain.
    pub failed: usize,
    /// Inputs with two different answers: the code is not a function of its input.
    pub nondeterministic: usize,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Report {
    pub engine: &'static str,
    pub model: String,
    pub coverage: Coverage,
    /// SHA-256 of the inputs and answers the verdicts rest on.
    pub table_digest: String,
    pub clauses: Vec<ClauseResult>,
    pub scenarios: Vec<ScenarioResult>,
    pub intents: Vec<IntentResult>,
    pub decisions: Vec<Decision>,
    pub summary: BTreeMap<&'static str, usize>,
    /// Why the code cannot run on this machine: nothing was run.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub setup: Option<String>,
    pub ok: bool,
}

pub const ENGINE: &str = concat!("lastro-core ", env!("CARGO_PKG_VERSION"));

/// A run of the code: an output inside its domains, or what went wrong.
struct Run {
    input: Env,
    output: Result<Env, Failure>,
}

pub(crate) struct Failure {
    pub problem: String,
    pub output: serde_json::Value,
    pub error: Option<String>,
}

impl Run {
    fn counterexample(&self) -> Counterexample {
        match &self.output {
            Ok(o) => Counterexample { input: self.input.clone(), output: serde_json::to_value(o).unwrap_or_default(), error: None },
            Err(f) => Counterexample { input: self.input.clone(), output: f.output.clone(), error: f.error.clone() },
        }
    }
}

/// An output as the engine reads it, or why the run counts as failed.
pub(crate) fn read(model: &Model, input: &Env, a: &Answer) -> Result<Env, Failure> {
    let raw = match a {
        Answer::Threw(m) => return Err(Failure { problem: format!("subject threw for {}: {m}", json(input)), output: serde_json::Value::Null, error: Some(m.clone()) }),
        Answer::Output(o) => o,
    };
    let fail = |problem: String| Err(Failure { problem, output: raw.clone(), error: None });
    let Ok(out) = serde_json::from_value::<Env>(raw.clone()) else {
        return fail(format!("the output {raw} is not an object for {}", json(input)));
    };
    for (k, d) in &model.outputs {
        if !out.get(k).is_some_and(|v| d.contains(v)) {
            return fail(format!("output '{k}'={} outside its domain for {}", out.get(k).map_or("undefined".into(), json), json(input)));
        }
    }
    Ok(out)
}

struct Mutant<'a> {
    field: &'a str,
    apply: Box<dyn Fn(&Value) -> Value>,
}

/// "Plant one bug" on the output side: negate a boolean, force a field to a constant, shift a number by one.
fn mutants(model: &Model) -> Vec<Mutant<'_>> {
    let mut ms: Vec<Mutant> = vec![];
    for (field, d) in &model.outputs {
        let mut add = |apply: Box<dyn Fn(&Value) -> Value>| ms.push(Mutant { field, apply });
        if matches!(d, Domain::Bool) {
            add(Box::new(|v| Value::Bool(v != &Value::Bool(true))));
        }
        if d.size().is_some_and(|n| n <= 16) {
            for v in d.values().unwrap_or_default() {
                add(Box::new(move |_| v.clone()));
            }
        }
        if matches!(d, Domain::Int { .. }) {
            for delta in [1.0, -1.0] {
                add(Box::new(move |v| if let Value::Num(n) = v { Value::Num(n + delta) } else { v.clone() }));
            }
        }
    }
    ms
}

/// None when the if-part does not hold, else whether the then-part does.
fn check(c: &Clause, input: &Env, output: &Env, defs: &Defs) -> Result<Option<bool>, LslError> {
    let ctx = Ctx { input, output, defs };
    if let Some(r) = &c.requires {
        if !holds(r, &ctx)? {
            return Ok(None);
        }
    }
    holds(&c.ensures, &ctx).map(Some)
}

/// Whether the if-part, reading inputs only, already leaves this input out: a failure there is noted, not a violation.
pub fn excludes(requires: Option<&Expr>, input: &Env, defs: &Defs) -> bool {
    requires.is_some_and(|r| !reads_outputs(r, defs) && holds(r, &Ctx { input, output: &Env::new(), defs }) == Ok(false))
}

fn join(note: &mut Option<String>, more: String) {
    *note = Some(match note.take() {
        Some(n) => format!("{n}; {more}"),
        None => more,
    });
}

/// The inputs, whether they are all there are, and how many of the first ones are the application's test cases.
fn input_set(model: &Model, o: &Options) -> (Vec<Env>, bool, Option<usize>) {
    let mut inputs = o.cases_of(model).unwrap_or_default();
    let cases = Some(inputs.len()).filter(|n| *n > 0);
    if o.only_cases {
        return (inputs, false, cases);
    }
    if space_size(&model.inputs).is_some_and(|s| s <= o.exhaustive_limit.unwrap_or(100_000)) {
        return (enumerate(&model.inputs).unwrap_or_default(), true, None);
    }
    let mut rng = Rng::new(o.seed.unwrap_or(42));
    inputs.extend((0..o.samples.unwrap_or(2000)).map(|_| sample(&model.inputs, &mut rng)));
    (inputs, false, cases)
}

pub fn verify(req: &Request, oracle: &mut Oracle) -> Result<Report, Pending> {
    let plan = &req.plan;
    let model = &plan.model;
    let (inputs, exhaustive, cases) = if req.source == Source::None { (vec![], false, None) } else { input_set(model, &req.options) };

    if oracle.setup.is_none() && req.source == Source::Code {
        oracle.ask_all(inputs.iter().chain(plan.scenarios.iter().map(|s| &s.input)))?;
    }
    if let Some(why) = oracle.setup.clone() {
        return Ok(not_here(req, why));
    }

    // 1. What the code answered, over the input set.
    let mut coverage = Coverage { space: space_size(&model.inputs), cases, ..Coverage::default() };
    let mut runs: Vec<Run> = vec![];
    for input in inputs {
        let Some(a) = oracle.known(&input) else {
            coverage.missing += 1;
            coverage.first_missing.get_or_insert(input);
            continue;
        };
        if oracle.conflicting.contains(&json(&input)) {
            coverage.nondeterministic += 1;
        }
        let output = read(model, &input, &a);
        if output.is_ok() {
            coverage.rows += 1;
        } else {
            coverage.failed += 1;
        }
        runs.push(Run { input, output });
    }
    let covered = exhaustive && coverage.missing == 0 && coverage.nondeterministic == 0;
    coverage.complete = covered && coverage.failed == 0 && !runs.is_empty();

    // 2. Clauses.
    let ms = if req.options.mutation == Some(false) { vec![] } else { mutants(model) };
    let mut clauses: Vec<ClauseResult> = plan.clauses.iter().map(|c| check_clause(c, &runs, covered, &ms, &req.traces, &model.defs)).collect();
    if let Some(n) = cases {
        clauses.iter_mut().for_each(|r| of_cases(r, n, &runs, req));
    }
    if req.source == Source::Code && !exhaustive && !req.options.only_cases && !runs.is_empty() {
        solve_clauses(plan, &mut clauses, &runs, &req.options.tools, oracle)?;
    }

    // 3. Scenarios.
    let scenarios: Vec<ScenarioResult> = plan.scenarios.iter().map(|s| scenario(s, model, oracle)).collect();

    // 4. Do the clauses contradict each other?
    let decisions = consistency(plan, &req.options);

    // 5. Roll up per intent.
    let digest = digest(&runs);
    Ok(finish(req, coverage, digest, clauses, scenarios, decisions, None))
}

fn finish(req: &Request, coverage: Coverage, table_digest: String, clauses: Vec<ClauseResult>, scenarios: Vec<ScenarioResult>, decisions: Vec<Decision>, setup: Option<String>) -> Report {
    let intents: Vec<IntentResult> = req.intents.iter().map(|i| roll_up(i, req, &clauses, &scenarios)).collect();
    let mut summary: BTreeMap<&'static str, usize> = ["proved", "proved-under-assumptions", "evidenced", "violated", "beyond-proof", "gap"].into_iter().map(|v| (v, 0)).collect();
    for i in &intents {
        *summary.entry(i.verdict).or_default() += 1;
    }
    let ok = setup.is_none() && summary["violated"] == 0 && summary["gap"] == 0 && decisions.is_empty();
    Report { engine: ENGINE, model: req.plan.model.name.clone(), coverage, table_digest, clauses, scenarios, intents, decisions, summary, setup, ok }
}

/// The code cannot run on this machine: every clause and scenario is not-run, none proved and none violated.
fn not_here(req: &Request, why: String) -> Report {
    let note = format!("setup: {why}");
    let clauses = req.plan.clauses.iter().map(|c| ClauseResult { note: Some(note.clone()), ..not_run(c) }).collect();
    let scenarios = req.plan.scenarios.iter().map(|s| ScenarioResult { scenario_id: s.id.clone(), status: "not-run", output: None, error: Some(note.clone()) }).collect();
    let coverage = Coverage { space: space_size(&req.plan.model.inputs), ..Coverage::default() };
    finish(req, coverage, digest(&[]), clauses, scenarios, consistency(&req.plan, &req.options), Some(why))
}

fn not_run(c: &Clause) -> ClauseResult {
    ClauseResult {
        clause_id: c.id.clone(),
        verdict: "not-run",
        evidence: "none",
        method: "none",
        checked: 0,
        failure_rate_upper_bound95: None,
        counterexample: None,
        mutants: None,
        traces_checked: None,
        trace_violation: None,
        note: None,
        tried: vec![],
    }
}

/// Says how many test cases were used. They were chosen, not drawn, so they bound no failure rate.
fn of_cases(r: &mut ClauseResult, cases: usize, runs: &[Run], req: &Request) {
    let s = if cases == 1 { "" } else { "s" };
    if req.options.only_cases {
        r.failure_rate_upper_bound95 = None;
        r.method = "cases";
        return join(&mut r.note, format!("checked only on the {cases} test case{s} given"));
    }
    if r.failure_rate_upper_bound95.is_some() {
        r.failure_rate_upper_bound95 = Some((3.0 / r.checked.saturating_sub(cases).max(1) as f64).min(1.0));
    }
    join(&mut r.note, format!("{cases} test case{s} checked before {} samples", runs.len().saturating_sub(cases)));
}

fn check_clause(c: &Clause, runs: &[Run], exhaustive: bool, ms: &[Mutant], traces: &[Trace], defs: &Defs) -> ClauseResult {
    let mut r = not_run(c);
    if let Err(e) = try_clause(&mut r, c, runs, exhaustive, ms, traces, defs) {
        r.verdict = "violated";
        join(&mut r.note, format!("evaluation error: {e}"));
    }
    r
}

fn try_clause(r: &mut ClauseResult, c: &Clause, runs: &[Run], exhaustive: bool, ms: &[Mutant], traces: &[Trace], defs: &Defs) -> Result<(), LslError> {
    let bound = |n: usize| Some((3.0 / n as f64).min(1.0));
    if !runs.is_empty() {
        r.method = if exhaustive { "exhaustive" } else { "sampling" };
        let mut bad: Option<&Run> = None;
        let (mut failed, mut excluded): (Vec<&Failure>, Vec<&Failure>) = (vec![], vec![]);
        for run in runs {
            let ok = match &run.output {
                Ok(out) => match check(c, &run.input, out, defs)? {
                    None => continue,
                    Some(ok) => ok,
                },
                Err(f) if excludes(c.requires.as_ref(), &run.input, defs) => {
                    excluded.push(f);
                    continue;
                }
                Err(f) => {
                    failed.push(f);
                    false
                }
            };
            r.checked += 1;
            if !ok {
                bad.get_or_insert(run);
            }
        }
        if let Some(run) = bad {
            r.verdict = "violated";
            r.evidence = if exhaustive { "formal" } else { "empirical" };
            r.counterexample = Some(run.counterexample());
        } else if r.checked == 0 {
            r.verdict = "vacuous";
            r.note = Some("no run makes the if-part true: the clause holds vacuously and proves nothing".into());
        } else if exhaustive {
            r.verdict = "proved";
            r.evidence = "formal";
        } else {
            r.verdict = "evidenced";
            r.evidence = "empirical";
            r.failure_rate_upper_bound95 = bound(r.checked);
        }

        // The clause must reject at least one planted bug.
        if !ms.is_empty() && matches!(r.verdict, "proved" | "evidenced") {
            let mut killed = 0;
            for m in ms {
                for run in runs {
                    let Ok(out) = &run.output else { continue };
                    let mut planted = out.clone();
                    if let Some(v) = planted.get_mut(m.field) {
                        *v = (m.apply)(v);
                    }
                    if check(c, &run.input, &planted, defs)? == Some(false) {
                        killed += 1;
                        break;
                    }
                }
            }
            r.mutants = Some(Mutants { total: ms.len(), killed });
            if killed == 0 {
                r.verdict = "weak";
                r.evidence = "none";
                r.failure_rate_upper_bound95 = None;
                r.note = Some("no planted mutant was rejected: the clause verifies but rules out no bug (vibe verification)".into());
            }
        }
        if let Some(f) = failed.first() {
            join(&mut r.note, format!("{} failed runs (e.g. {})", failed.len(), f.problem));
        }
        if let Some(f) = excluded.first() {
            join(&mut r.note, format!("{} failed runs on inputs the if-part leaves out (e.g. {})", excluded.len(), f.problem));
        }
    }

    // Production traces: the model proof can hold while reality disagrees.
    if !traces.is_empty() {
        let mut applicable = 0;
        let mut bad = None;
        for t in traces {
            if let Some(ok) = check(c, &t.input, &t.output, defs)? {
                applicable += 1;
                if !ok {
                    bad.get_or_insert(t);
                }
            }
        }
        r.traces_checked = Some(applicable);
        if let Some(t) = bad {
            if r.verdict == "proved" {
                join(&mut r.note, "proved on the model, but a real trace violates it: a trusted piece (assumption) does not hold".into());
            }
            r.verdict = "violated";
            r.evidence = "empirical";
            r.trace_violation = Some(t.clone());
        } else if runs.is_empty() && applicable > 0 {
            r.method = "traces";
            r.checked = applicable;
            r.verdict = "evidenced";
            r.evidence = "empirical";
            r.failure_rate_upper_bound95 = bound(applicable);
        }
    }
    Ok(())
}

fn scenario(s: &Scenario, model: &Model, oracle: &Oracle) -> ScenarioResult {
    let result = |status, output, error| ScenarioResult { scenario_id: s.id.clone(), status, output, error };
    let Some(answer) = oracle.known(&s.input) else { return result("failed", None, Some("no subject to run".into())) };
    let out = match read(model, &s.input, &answer) {
        Ok(out) => out,
        Err(Failure { error: Some(m), .. }) => return result("failed", None, Some(m)),
        Err(f) => return result("failed", Some(f.output), Some(f.problem)),
    };
    let raw = serde_json::to_value(&out).unwrap_or_default();
    match holds(&s.expect, &Ctx { input: &s.input, output: &out, defs: &model.defs }) {
        Ok(ok) => result(if ok { "passed" } else { "failed" }, Some(raw), None),
        Err(e) => result("failed", Some(raw), Some(e.to_string())),
    }
}

/// The clause as one statement over the inputs, the outputs written as the model defines them. Where evaluating it
/// fails (a division by zero), it does not hold.
fn statement(model: &Model, defines: &BTreeMap<String, Expr>, c: &Clause) -> Result<Expr, Unsupported> {
    let missing: Vec<String> = model.outputs.keys().filter(|k| !defines.contains_key(*k)).map(|k| format!("out.{k}")).collect();
    if !missing.is_empty() {
        return Err(Unsupported(format!("the model does not define {} in LSL", missing.join(", "))));
    }
    let ensures = c.ensures.clone();
    let clause = c.requires.clone().map_or(ensures.clone(), |r| op(Op::Implies, vec![r, ensures]));
    let goal = substitute(&clause, &|v| v.strip_prefix("out.").and_then(|k| defines.get(k)).cloned());
    if fails_inside(&goal, &model.defs) {
        return Err(Unsupported("a recursive def divides or reads a position of a list".into()));
    }
    Ok(match defined(&goal, &model.defs) {
        Some(d) => op(Op::And, vec![d, goal]),
        None => goal,
    })
}

/// Whether a value of the model or the goal is a text no list of values bounds, or an operation on texts.
fn about_texts(model: &Model, goal: &Expr) -> bool {
    let free = model.inputs.values().any(|d| match d {
        Domain::List { items, .. } => matches!(**items, Domain::String { .. }),
        d => matches!(d, Domain::String { .. }),
    });
    let known = |v: &str| v.strip_prefix("in.").and_then(|k| model.inputs.get(k)).and_then(Domain::kind);
    let text = |e: &Expr| crate::lsl::type_of(e, &known, &model.defs) == Some(Type::Text);
    free || walk(goal, &model.defs).iter().any(|e| match e {
        Expr::Op { op: Op::Substring | Op::StartsWith | Op::EndsWith, .. } => true,
        Expr::Op { op: Op::Length | Op::Concat | Op::Contains, args } => text(&args[0]),
        _ => false,
    })
}

/// A space too large to enumerate: each clause is proved over the model's LSL definition, by the first technology that
/// decides it, and the code is compared with that definition on the sampled inputs. The code is never proved this way:
/// a clause proved on the model stays evidenced, and a definition that breaks the clause is a counterexample only if
/// the code breaks it too.
fn solve_clauses(plan: &Plan, results: &mut [ClauseResult], runs: &[Run], tools: &[String], oracle: &mut Oracle) -> Result<(), Pending> {
    let model = &plan.model;
    let mut pending = false;
    for (c, r) in plan.clauses.iter().zip(results.iter_mut()) {
        if !matches!(r.verdict, "evidenced" | "vacuous" | "weak") {
            continue;
        }
        let goal = match model.defines.as_ref().map(|d| statement(model, d, c).map(|g| (d, g))) {
            Some(Ok(x)) => x,
            not => {
                let why = not.and_then(Result::err).map_or("the model does not define its outputs in LSL".into(), |e| e.0);
                r.tried = choose::none(&why).tried;
                continue;
            }
        };
        let (defines, goal) = goal;
        let decided = decide(
            &Statement {
                smt: smt::goal_script(&model.inputs, &goal, &model.defs),
                lean: Box::new(|| lean::goal_file(&model.inputs, &goal, &model.defs, c.lean.as_deref())),
                texts: about_texts(model, &goal),
                induction: walk(&goal, &model.defs).iter().any(|e| matches!(e, Expr::Call { call, .. } if is_recursive(call, &model.defs))),
                refutable: true,
                using: using(&[&goal], &model.defs),
            },
            tools,
            oracle,
        );
        let Ok(decided) = decided else {
            pending = true;
            continue;
        };
        let by = decided.by;
        match decided.outcome {
            Outcome::Undecided => {}
            Outcome::Conflict => {
                r.verdict = "violated";
                r.evidence = "none";
                r.method = by;
                r.failure_rate_upper_bound95 = None;
                r.note = Some("Z3 and cvc5 contradict each other on the model's definition: one of them is wrong, so the clause does not pass".into());
            }
            Outcome::Refuted(values) => {
                let input: Env = model.inputs.iter().filter_map(|(k, d)| values.get(&format!("in.{k}")).filter(|v| d.contains(v)).map(|v| (k.clone(), v.clone()))).collect();
                if input.len() < model.inputs.len() {
                    join(&mut r.note, format!("{by} found that the model's definition breaks the clause, at values LSL cannot write"));
                    r.method = by;
                    r.tried = decided.tried;
                    continue;
                }
                let Ok(a) = oracle.ask(&input) else {
                    pending = true;
                    continue;
                };
                let run = Run { output: read(model, &input, &a), input };
                let breaks = match &run.output {
                    Ok(out) => !matches!(check(c, &run.input, out, &model.defs), Ok(None | Some(true))),
                    Err(_) => !excludes(c.requires.as_ref(), &run.input, &model.defs),
                };
                if breaks {
                    r.verdict = "violated";
                    r.evidence = "formal";
                    r.counterexample = Some(run.counterexample());
                    r.failure_rate_upper_bound95 = None;
                    r.note = Some(format!("{by} found an input where the model's definition breaks the clause, and the code breaks it there too"));
                } else {
                    join(&mut r.note, format!("{by} found that the model's definition breaks the clause at {}, but the code does not", json(&run.input)));
                }
                r.method = by;
            }
            Outcome::Proved => {
                // The definition satisfies the clause everywhere. Does the code follow the definition?
                let defined = |input: &Env| -> Result<Env, LslError> {
                    let ctx = Ctx { input, output: &Env::new(), defs: &model.defs };
                    defines.iter().map(|(k, e)| Ok((k.clone(), eval(e, &ctx, &Env::new())?))).collect()
                };
                let off = runs.iter().find(|x| x.output.as_ref().is_ok_and(|out| !defined(&x.input).is_ok_and(|d| smt::same_outputs(out, &d, &model.outputs))));
                if let Some(x) = off {
                    r.verdict = "violated";
                    r.evidence = "empirical";
                    r.counterexample = Some(x.counterexample());
                    r.failure_rate_upper_bound95 = None;
                    r.note = Some(format!("{by} proves the model's definition, but the code differs from it at {}", json(&x.input)));
                } else {
                    join(&mut r.note, format!("proved by {by} on the model's definition; the code matches the definition on {} sampled inputs (too many to check them all)", runs.len()));
                }
                r.method = by;
            }
        }
        r.tried = decided.tried;
    }
    if pending {
        return Err(Pending);
    }
    for r in results {
        if let Some(why) = choose::reasons(&r.tried) {
            join(&mut r.note, why);
        }
    }
    Ok(())
}

/// Inputs for which the clauses cannot all hold at once, whatever the program answers: one decision for each set of
/// clauses that clash. A clause that cannot be evaluated for an output does not rule it out.
pub fn consistency(plan: &Plan, o: &Options) -> Vec<Decision> {
    let model = &plan.model;
    if plan.clauses.is_empty() || space_size(&model.outputs).is_none_or(|s| s > o.consistency_limit.unwrap_or(4096)) {
        return vec![];
    }
    let outputs = enumerate(&model.outputs).unwrap_or_default();
    let mut seen = BTreeSet::new();
    let mut cards: Vec<Decision> = vec![];
    for input in input_set(model, o).0 {
        if outputs.iter().any(|out| plan.clauses.iter().all(|c| check(c, &input, out, &model.defs) != Ok(Some(false)))) {
            continue;
        }
        let applies = |c: &Clause| c.requires.as_ref().is_none_or(|r| outputs.iter().any(|out| holds(r, &Ctx { input: &input, output: out, defs: &model.defs }).unwrap_or(true)));
        let applicable: Vec<&Clause> = plan.clauses.iter().filter(|c| applies(c)).collect();
        let key = applicable.iter().map(|c| c.id.as_str()).collect::<Vec<_>>().join(",");
        if !seen.insert(key.clone()) {
            continue;
        }
        cards.push(Decision {
            id: format!("X{}", cards.len() + 1),
            intent_ids: unique(applicable.iter().flat_map(|c| &c.intent_ids)),
            question: format!("Clauses {key} cannot all hold for input {}. Which one should give way?", json(&input)),
            options: applicable.iter().map(|c| Choice { label: format!("Relax {}", c.id), consequence: c.description.clone() }).collect(),
            recommended: 0,
            origin: "consistency-check",
        });
    }
    cards
}

fn unique<'a>(ids: impl Iterator<Item = &'a String>) -> Vec<String> {
    let mut seen = HashSet::new();
    ids.filter(|x| seen.insert(*x)).cloned().collect()
}

fn roll_up(intent: &Intent, req: &Request, clauses: &[ClauseResult], scenarios: &[ScenarioResult]) -> IntentResult {
    let id = &intent.id;
    let plan = &req.plan;
    let own: Vec<&Clause> = plan.clauses.iter().filter(|c| c.intent_ids.contains(id)).collect();
    let results: Vec<&ClauseResult> = clauses.iter().filter(|r| own.iter().any(|c| c.id == r.clause_id)).collect();
    let assumptions = unique(plan.assumptions.iter().filter(|a| a.intent_ids.contains(id)).map(|a| &a.id).chain(own.iter().flat_map(|c| &c.assumes)));
    let s_ids: Vec<String> = plan.scenarios.iter().filter(|s| s.intent_ids.contains(id)).map(|s| s.id.clone()).collect();
    let ran: Vec<&ScenarioResult> = scenarios.iter().filter(|r| s_ids.contains(&r.scenario_id) && r.status != "not-run").collect();
    let beyond: Vec<&BeyondProof> = plan.beyond_proof.iter().filter(|b| &b.intent_id == id).collect();

    let mut evidence: Vec<&'static str> = vec![];
    for e in results.iter().map(|r| r.evidence).filter(|e| *e != "none") {
        if !evidence.contains(&e) {
            evidence.push(e);
        }
    }
    if !assumptions.is_empty() {
        evidence.push("trusted");
    }
    if !ran.is_empty() && !evidence.contains(&"empirical") {
        evidence.push("empirical");
    }
    let mut notes: Vec<String> = vec![];
    let done = |verdict, evidence, confidence, notes| IntentResult {
        intent_id: id.clone(),
        statement: intent.statement.clone(),
        verdict,
        evidence,
        clauses: own.iter().map(|c| c.id.clone()).collect(),
        assumptions: assumptions.clone(),
        scenarios: s_ids.clone(),
        confidence,
        notes,
    };
    if req.uncovered.contains(id) {
        return done("gap", vec!["none"], 0.0, vec!["approved intent with no derived obligation".into()]);
    }

    notes.extend(results.iter().filter(|r| r.verdict == "violated").map(|r| format!("{} violated", r.clause_id)));
    notes.extend(ran.iter().filter(|r| r.status == "failed").map(|r| format!("{} failed{}", r.scenario_id, r.error.as_ref().map(|e| format!(": {e}")).unwrap_or_default())));
    if !notes.is_empty() {
        return done("violated", evidence, 0.0, notes);
    }

    notes.extend(results.iter().filter(|r| matches!(r.verdict, "weak" | "vacuous")).map(|r| format!("{} {}: {}", r.clause_id, r.verdict, r.note.as_deref().unwrap_or_default())));
    notes.extend(results.iter().filter(|r| r.verdict == "not-run").map(|r| format!("{} not run ({})", r.clause_id, r.note.as_deref().unwrap_or("no subject/traces"))));
    let useful: Vec<&&ClauseResult> = results.iter().filter(|r| matches!(r.verdict, "proved" | "evidenced")).collect();
    if useful.is_empty() {
        if !beyond.is_empty() {
            notes.extend(beyond.iter().map(|b| format!("beyond proof ({}): {}", b.reason, b.note)));
            if !ran.is_empty() {
                notes.push(format!("{} scenario(s) passed as partial evidence", ran.len()));
            }
            return done("beyond-proof", if evidence.is_empty() { vec!["none"] } else { evidence }, 0.0, notes);
        }
        if !ran.is_empty() {
            notes.push("examples only (scenarios), no sampling: confidence not quantified".into());
            return done("evidenced", evidence, 0.0, notes);
        }
        if !assumptions.is_empty() {
            notes.push("backed by trusted pieces only".into());
            return done("evidenced", evidence, 0.0, notes);
        }
        return done("gap", vec!["none"], 0.0, notes);
    }
    if useful.len() == results.len() && useful.iter().all(|r| r.verdict == "proved") {
        return done(if assumptions.is_empty() { "proved" } else { "proved-under-assumptions" }, evidence, 1.0, notes);
    }
    let bound = useful.iter().filter_map(|r| r.failure_rate_upper_bound95).fold(0.0, f64::max);
    if useful.len() != results.len() {
        notes.push("not every clause carries a useful guarantee".into());
    }
    done("evidenced", evidence, 1.0 - bound, notes)
}

fn digest(runs: &[Run]) -> String {
    use sha2::{Digest, Sha256};
    let mut h = Sha256::new();
    for r in runs {
        let c = r.counterexample();
        h.update(json(&c.input));
        h.update(b"=>");
        h.update(c.error.map_or_else(|| json(&c.output), |e| format!("threw {e}")));
        h.update(b"\n");
    }
    let hex: String = h.finalize().iter().map(|b| format!("{b:02x}")).collect();
    format!("sha256:{hex}")
}
