//! State machines: every interleaving of the actors, over the code's own step function.
//!
//! The engine walks the state space breadth first in one canonical order (actors ascending, events by name, inputs in
//! domain order) and asks the host for a whole level of steps at a time. Every reachable state visited is a proof. Past
//! the limit, a solver proves the model's LSL transitions when it has them and the code is compared with the model;
//! what is left goes to random walks with a fixed seed, which only evidence.
//!
//! A step that threw or left its domain violates every clause, except a step clause whose if-part leaves it out.

use crate::domain::{enumerate, sample, space_size, Domain, Rng, Table};
use crate::lsl::{eval, holds, json, validate, Ctx, Defs, Env, Expr, LslError, Value};
use crate::oracle::{Answer, Oracle, Pending};
use crate::choose::{self, decide, Decided, Outcome, Statement, Tried};
use crate::terms::{using, Unsupported};
use crate::{lean, smt};
use crate::verify::{excludes, ENGINE};
use serde::{Deserialize, Serialize};
use std::collections::{BTreeMap, HashSet};

#[derive(Debug, Clone, Deserialize)]
pub struct Transition {
    #[serde(default)]
    pub when: Option<Expr>,
    pub next: BTreeMap<String, Expr>,
}

#[derive(Debug, Clone, Deserialize)]
pub struct MachineModel {
    pub name: String,
    pub state: Table,
    #[serde(default)]
    pub local: Table,
    #[serde(default)]
    pub actors: Option<f64>,
    pub initial: Env,
    pub events: BTreeMap<String, Table>,
    #[serde(default)]
    pub transitions: Option<BTreeMap<String, Transition>>,
}

impl MachineModel {
    pub fn actor_count(&self) -> u32 {
        self.actors.unwrap_or(1.0).max(1.0) as u32
    }

    pub fn initial_state(&self) -> Env {
        let value = |k: &str| self.initial.get(k).cloned().unwrap_or(Value::Bool(false));
        let mut s: Env = self.state.keys().map(|k| (k.clone(), value(k))).collect();
        for a in 1..=self.actor_count() {
            s.extend(self.local.keys().map(|v| (format!("{v}_{a}"), value(v))));
        }
        s
    }

    /// Every variable one actor sees: the shared ones and its own.
    fn variables(&self) -> Table {
        self.state.iter().chain(&self.local).map(|(k, d)| (k.clone(), d.clone())).collect()
    }

    fn step_inputs(&self) -> Table {
        let mut t = self.variables();
        t.insert("actor".into(), Domain::Int { min: Some(1), max: Some(self.actor_count().into()) });
        t.insert("event".into(), Domain::Enum { values: self.events.keys().map(|e| Value::Str(e.clone())).collect() });
        for ev in self.events.values() {
            t.extend(ev.clone());
        }
        t
    }

    pub(crate) fn whole_state(&self) -> Table {
        let mut t = self.state.clone();
        for a in 1..=self.actor_count() {
            t.extend(self.local.iter().map(|(k, d)| (format!("{k}_{a}"), d.clone())));
        }
        t
    }

    /// Every event any actor can raise, in the canonical order.
    pub(crate) fn all_events(&self) -> Vec<MachineEvent> {
        let mut out = vec![];
        for actor in 1..=self.actor_count() {
            for (event, inputs) in &self.events {
                out.extend(enumerate(inputs).unwrap_or_default().into_iter().map(|input| MachineEvent { actor, event: event.clone(), input }));
            }
        }
        out
    }

    /// What the step function and a step clause see for one event in one state.
    pub(crate) fn step_input(&self, s: &Env, e: &MachineEvent) -> Env {
        let mut x = e.input.clone();
        x.insert("actor".into(), Value::Num(e.actor.into()));
        x.insert("event".into(), Value::Str(e.event.clone()));
        x.extend(self.state.keys().map(|k| (k.clone(), s[k].clone())));
        x.extend(self.local.keys().map(|v| (v.clone(), s[&format!("{v}_{}", e.actor)].clone())));
        x
    }

    /// The step output a step clause sees: every shared variable and the actor's own.
    pub(crate) fn step_output(&self, n: &Env, actor: u32) -> Env {
        let shared = self.state.keys().map(|k| (k.clone(), n[k].clone()));
        shared.chain(self.local.keys().map(|k| (k.clone(), n[&format!("{k}_{actor}")].clone()))).collect()
    }

    /// The next whole state from the code's answer: None when the event is not enabled.
    pub(crate) fn next(&self, s: &Env, e: &MachineEvent, a: &Answer) -> Result<Option<Env>, String> {
        let raw = match a {
            Answer::Threw(m) => return Err(format!("the step function threw on {}: {m}", show(e))),
            Answer::Output(serde_json::Value::Null | serde_json::Value::Bool(false)) => return Ok(None),
            Answer::Output(raw) => raw,
        };
        let out: Env = serde_json::from_value(raw.clone()).map_err(|_| format!("the step function returned {raw}, not an object, on {}", show(e)))?;
        let mut n = s.clone();
        let own = |k: &String| format!("{k}_{}", e.actor);
        let vars = self.state.iter().map(|(k, d)| (k, k.clone(), d)).chain(self.local.iter().map(|(k, d)| (k, own(k), d)));
        for (k, whole, d) in vars {
            let v = out.get(k).unwrap_or(&s[&whole]).clone();
            if !d.contains(&v) {
                return Err(format!("{k}={v} is outside its domain after {}", show(e)));
            }
            n.insert(whole, v);
        }
        Ok(Some(n))
    }

    /// The model's own step, from its LSL transitions: None when the event's guard is false.
    fn own_step(&self, x: &Env) -> Result<Option<Env>, LslError> {
        let event = match x.get("event") {
            Some(Value::Str(e)) => e.as_str(),
            _ => "",
        };
        let Some(t) = self.transitions.as_ref().and_then(|t| t.get(event)) else { return Ok(None) };
        let (defs, none) = (Defs::new(), Env::new());
        let ctx = Ctx { input: x, output: &none, defs: &defs };
        if let Some(w) = &t.when {
            if !holds(w, &ctx)? {
                return Ok(None);
            }
        }
        t.next.iter().map(|(k, e)| Ok((k.clone(), eval(e, &ctx, &none)?))).collect::<Result<Env, _>>().map(Some)
    }

    /// Problems with the model: its domains are finite, its initial state is in them, its transitions are well formed.
    pub fn problems(&self) -> Vec<String> {
        let mut errs = vec![];
        let mut finite = |t: &Table, at: &str| errs.extend(t.iter().filter(|(_, d)| d.size().is_none()).map(|(k, _)| format!("{at}.{k}: the domain must be finite")));
        finite(&self.state, "state");
        finite(&self.local, "local");
        for (e, t) in &self.events {
            finite(t, &format!("events.{e}"));
        }
        if self.events.is_empty() {
            errs.push("events: a machine needs at least one event".into());
        }
        for (k, d) in self.state.iter().chain(&self.local) {
            if !self.initial.get(k).is_some_and(|v| d.contains(v)) {
                errs.push(format!("initial.{k}: {} is not in its domain", self.initial.get(k).map_or("undefined".into(), json)));
            }
        }
        if self.actors.is_some_and(|a| a.fract() != 0.0 || a < 1.0) {
            errs.push("actors: must be a positive integer".into());
        }
        errs.extend(self.local.keys().filter(|k| self.state.contains_key(*k)).map(|k| format!("local.{k}: also a shared variable")));
        if let Some(ts) = &self.transitions {
            let (inputs, vars, defs) = (self.step_inputs(), self.variables(), Defs::new());
            errs.extend(self.events.keys().filter(|e| !ts.contains_key(*e)).map(|e| format!("transitions.{e}: every event needs a transition")));
            for (e, t) in ts {
                if !self.events.contains_key(e) {
                    errs.push(format!("transitions.{e}: no such event"));
                }
                if let Some(w) = &t.when {
                    errs.extend(validate(w, &inputs, &vars, &defs, "expr").into_iter().map(|x| format!("transitions.{e}.when: {x}")));
                }
                for (k, x) in &t.next {
                    if !vars.contains_key(k) {
                        errs.push(format!("transitions.{e}.next.{k}: no such variable"));
                    }
                    errs.extend(validate(x, &inputs, &vars, &defs, "expr").into_iter().map(|y| format!("transitions.{e}.next.{k}: {y}")));
                }
            }
        }
        errs
    }
}

#[derive(Debug, Clone, Deserialize)]
pub struct MachineClause {
    pub id: String,
    #[serde(flatten)]
    pub claim: Claim,
    /// The Lean proof of the clause (tactics), for when it comes to Lean.
    #[serde(default)]
    pub lean: Option<String>,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(tag = "kind", rename_all = "lowercase")]
pub enum Claim {
    Invariant {
        holds: Expr,
    },
    Step {
        #[serde(default)]
        requires: Option<Expr>,
        ensures: Expr,
    },
    Reach {
        condition: Expr,
    },
}

impl MachineClause {
    fn kind(&self) -> &'static str {
        match self.claim {
            Claim::Invariant { .. } => "invariant",
            Claim::Step { .. } => "step",
            Claim::Reach { .. } => "reach",
        }
    }

    pub fn problems(&self, m: &MachineModel) -> Vec<String> {
        let defs = Defs::new();
        match &self.claim {
            Claim::Invariant { holds: e } | Claim::Reach { condition: e } => validate(e, &m.whole_state(), &Table::new(), &defs, "expr"),
            Claim::Step { requires, ensures } => {
                let (inputs, outputs) = (m.step_inputs(), m.variables());
                requires.iter().chain([ensures]).flat_map(|e| validate(e, &inputs, &outputs, &defs, "expr")).collect()
            }
        }
    }
}

#[derive(Debug, Clone, Default, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct MachineOptions {
    /// Max reachable states visited breadth first (default 100,000).
    pub limit: Option<usize>,
    pub seed: Option<u32>,
    pub walks: Option<usize>,
    pub depth: Option<usize>,
    /// Max state/event pairs on which the code is compared with the model's transitions (default: `limit`).
    pub conformance_limit: Option<u64>,
    /// Max steps of the bounded search for a violation of the model (default 12).
    pub bounded_depth: Option<usize>,
    pub tools: Vec<String>,
}

#[derive(Debug, Clone, Deserialize)]
pub struct MachineRequest {
    pub machine: MachineModel,
    pub clauses: Vec<MachineClause>,
    #[serde(default)]
    pub options: MachineOptions,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct MachineEvent {
    pub actor: u32,
    pub event: String,
    pub input: Env,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct MachineClauseResult {
    pub clause_id: String,
    pub kind: &'static str,
    pub verdict: &'static str,
    pub evidence: &'static str,
    /// `bfs`, `z3`, `cvc5`, `lean` or `random-walk`; `conflict` when the solvers contradict each other.
    pub method: &'static str,
    pub checked: usize,
    /// A violation (or, for a reach clause, the witness): the events from the initial state.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub path: Option<Vec<MachineEvent>>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub state: Option<Env>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub failure_rate_upper_bound95: Option<f64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub note: Option<String>,
    /// The technologies that came before `method` and why each did not decide.
    #[serde(skip_serializing_if = "Vec::is_empty")]
    pub tried: Vec<Tried>,
}

#[derive(Debug, Clone, Serialize)]
pub struct MachineReport {
    pub engine: &'static str,
    pub model: String,
    pub method: &'static str,
    pub states: usize,
    pub transitions: usize,
    /// Every reachable state was visited.
    pub complete: bool,
    pub clauses: Vec<MachineClauseResult>,
    pub errors: Vec<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub setup: Option<String>,
}

fn show(e: &MachineEvent) -> String {
    let input = if e.input.is_empty() { String::new() } else { json(&e.input) };
    format!("{}{input} by actor {}", e.event, e.actor)
}

struct Node {
    state: Env,
    parent: usize,
    via: Option<MachineEvent>,
}

fn path_to(nodes: &[Node], mut i: usize) -> Vec<MachineEvent> {
    let mut path = vec![];
    while let Some(e) = &nodes[i].via {
        path.push(e.clone());
        i = nodes[i].parent;
    }
    path.reverse();
    path
}

/// The first failed step a clause has to answer for.
struct Broken {
    path: Vec<MachineEvent>,
    state: Env,
    problem: String,
}

/// Each clause's result so far, and what it rests on.
struct Board {
    /// How the states are being visited now.
    method: &'static str,
    results: Vec<MachineClauseResult>,
    /// Steps each clause applied to.
    applied: Vec<usize>,
    broken: Vec<Option<Broken>>,
    excluded: Vec<Option<String>>,
    errors: Vec<String>,
}

impl Board {
    /// The value of a check, or false with the clause violated when it cannot be evaluated.
    fn settle(&mut self, i: usize, v: Result<bool, LslError>) -> bool {
        v.unwrap_or_else(|e| {
            let r = &mut self.results[i];
            r.verdict = "violated";
            r.note = Some(format!("evaluation error: {e}"));
            false
        })
    }

    fn found(&mut self, i: usize, verdict: &'static str, evidence: &'static str, path: Vec<MachineEvent>, state: &Env) -> &mut MachineClauseResult {
        let r = &mut self.results[i];
        r.verdict = verdict;
        r.evidence = evidence;
        r.method = self.method;
        r.path = Some(path);
        r.state = Some(state.clone());
        r
    }

    fn on_state(&mut self, clauses: &[MachineClause], nodes: &[Node], at: usize) {
        let s = &nodes[at].state;
        let (none, defs) = (Env::new(), Defs::new());
        let ctx = Ctx { input: s, output: &none, defs: &defs };
        for (i, c) in clauses.iter().enumerate() {
            if self.results[i].verdict != "not-run" {
                continue;
            }
            match &c.claim {
                Claim::Invariant { holds: h } if self.settle(i, holds(h, &ctx).map(|b| !b)) => {
                    self.found(i, "violated", "counterexample", path_to(nodes, at), s);
                }
                Claim::Reach { condition } if self.settle(i, holds(condition, &ctx)) => {
                    self.found(i, "proved", "formal", path_to(nodes, at), s).note = Some("reached: the path is a witness".into());
                }
                _ => {}
            }
        }
    }

    fn on_step(&mut self, m: &MachineModel, clauses: &[MachineClause], nodes: &[Node], from: usize, e: &MachineEvent, next: &Env) {
        let input = m.step_input(&nodes[from].state, e);
        let output = m.step_output(next, e.actor);
        let defs = Defs::new();
        let ctx = Ctx { input: &input, output: &output, defs: &defs };
        for (i, c) in clauses.iter().enumerate() {
            let Claim::Step { requires, ensures } = &c.claim else { continue };
            if self.results[i].verdict != "not-run" || !self.settle(i, requires.as_ref().map_or(Ok(true), |q| holds(q, &ctx))) {
                continue;
            }
            self.applied[i] += 1;
            if self.settle(i, holds(ensures, &ctx).map(|b| !b)) {
                let mut path = path_to(nodes, from);
                path.push(e.clone());
                self.found(i, "violated", "counterexample", path, next);
            }
        }
    }

    fn on_failure(&mut self, m: &MachineModel, clauses: &[MachineClause], nodes: &[Node], from: usize, e: &MachineEvent, problem: String) {
        let input = m.step_input(&nodes[from].state, e);
        for (i, c) in clauses.iter().enumerate() {
            if matches!(&c.claim, Claim::Step { requires, .. } if excludes(requires.as_ref(), &input, &Defs::new())) {
                self.excluded[i].get_or_insert_with(|| problem.clone());
            } else if self.broken[i].is_none() {
                let mut path = path_to(nodes, from);
                path.push(e.clone());
                self.broken[i] = Some(Broken { path, state: nodes[from].state.clone(), problem: problem.clone() });
            }
        }
        if !self.errors.contains(&problem) && self.errors.len() < 10 {
            self.errors.push(problem);
        }
    }

    /// A clause that would pass over a failed step is violated by it.
    fn close(&mut self) {
        for i in 0..self.results.len() {
            if self.results[i].verdict != "violated" || self.results[i].path.is_none() {
                if let Some(b) = self.broken[i].take() {
                    let after = self.found(i, "violated", "counterexample", b.path, &b.state);
                    after.failure_rate_upper_bound95 = None;
                    after.note = Some(b.problem);
                }
            }
            if let Some(p) = self.excluded[i].take() {
                let r = &mut self.results[i];
                let note = format!("the code failed on a step the if-part leaves out (e.g. {p})");
                r.note = Some(r.note.take().map_or(note.clone(), |n| format!("{n}; {note}")));
            }
        }
    }
}

struct Walk {
    nodes: Vec<Node>,
    rng: Rng,
    ended: bool,
}

enum Phase {
    Start,
    Breadth,
    Solve,
    Walks(usize),
}

/// An exploration in progress. [`Exploration::run`] goes on from where the last missing answer stopped it.
pub struct Exploration {
    req: MachineRequest,
    phase: Phase,
    events: Vec<MachineEvent>,
    nodes: Vec<Node>,
    seen: HashSet<String>,
    /// The first state not expanded yet.
    at: usize,
    transitions: usize,
    walks: Vec<Walk>,
    steps: usize,
    board: Board,
}

impl Exploration {
    pub fn new(req: MachineRequest) -> Self {
        let results: Vec<MachineClauseResult> = req
            .clauses
            .iter()
            .map(|c| MachineClauseResult { clause_id: c.id.clone(), kind: c.kind(), verdict: "not-run", evidence: "none", method: "bfs", checked: 0, path: None, state: None, failure_rate_upper_bound95: None, note: None, tried: vec![] })
            .collect();
        let n = results.len();
        let board = Board { method: "bfs", results, applied: vec![0; n], broken: (0..n).map(|_| None).collect(), excluded: vec![None; n], errors: vec![] };
        Exploration { req, phase: Phase::Start, events: vec![], nodes: vec![], seen: HashSet::new(), at: 0, transitions: 0, walks: vec![], steps: 0, board }
    }

    fn report(&mut self, method: &'static str, complete: bool, setup: Option<String>) -> MachineReport {
        MachineReport {
            engine: ENGINE,
            model: self.req.machine.name.clone(),
            method,
            states: self.nodes.len(),
            transitions: self.transitions,
            complete,
            clauses: self.board.results.clone(),
            errors: self.board.errors.clone(),
            setup,
        }
    }

    fn limit(&self) -> usize {
        self.req.options.limit.unwrap_or(100_000)
    }

    pub fn run(&mut self, oracle: &mut Oracle) -> Result<MachineReport, Pending> {
        if let Some(why) = oracle.setup.clone() {
            for r in &mut self.board.results {
                *r = MachineClauseResult { verdict: "not-run", evidence: "none", checked: 0, path: None, state: None, failure_rate_upper_bound95: None, note: Some(format!("setup: {why}")), ..r.clone() };
            }
            return Ok(self.report("bfs", false, Some(why)));
        }
        loop {
            match self.phase {
                Phase::Start => {
                    let m = &self.req.machine;
                    self.board.errors = m.problems();
                    self.board.errors.extend(self.req.clauses.iter().flat_map(|c| c.problems(m).into_iter().map(|p| format!("{}: {p}", c.id))));
                    if !self.board.errors.is_empty() {
                        for r in &mut self.board.results {
                            r.note = Some("the model or the clause is invalid".into());
                        }
                        return Ok(self.report("bfs", false, None));
                    }
                    self.events = m.all_events();
                    self.nodes.push(Node { state: m.initial_state(), parent: 0, via: None });
                    self.seen.insert(json(&self.nodes[0].state));
                    self.board.on_state(&self.req.clauses, &self.nodes, 0);
                    self.phase = Phase::Breadth;
                }
                Phase::Breadth => {
                    if self.breadth(oracle)? {
                        self.close_breadth();
                        return Ok(self.report("bfs", true, None));
                    }
                    self.phase = Phase::Solve;
                }
                Phase::Solve => {
                    self.board.results = self.solve(oracle)?;
                    self.board.method = "random-walk";
                    let seed = self.req.options.seed.unwrap_or(42);
                    let start = self.req.machine.initial_state();
                    // Each walk has its own seed, so all of them advance together, one step at a time.
                    self.walks = (0..self.req.options.walks.unwrap_or(200))
                        .map(|w| Walk { nodes: vec![Node { state: start.clone(), parent: 0, via: None }], rng: Rng::new(seed.wrapping_add(w as u32)), ended: false })
                        .collect();
                    self.phase = Phase::Walks(0);
                }
                Phase::Walks(d) if d < self.req.options.depth.unwrap_or(50) => {
                    self.walk(oracle)?;
                    self.phase = Phase::Walks(d + 1);
                }
                Phase::Walks(_) => {
                    self.close_walks();
                    return Ok(self.report("random-walk", false, None));
                }
            }
        }
    }

    /// Expands level after level. False when there are more states than the limit.
    fn breadth(&mut self, oracle: &mut Oracle) -> Result<bool, Pending> {
        let limit = self.limit();
        while self.at < self.nodes.len() {
            let m = &self.req.machine;
            let level = self.at..self.nodes.len();
            let inputs: Vec<Env> = level.clone().flat_map(|i| self.events.iter().map(move |e| (i, e))).map(|(i, e)| m.step_input(&self.nodes[i].state, e)).collect();
            oracle.ask_all(&inputs)?;
            let mut asked = inputs.iter();
            for i in level {
                for e in &self.events {
                    let Some(answer) = asked.next().and_then(|x| oracle.known(x)) else { continue };
                    let n = match m.next(&self.nodes[i].state, e, &answer) {
                        Ok(None) => continue,
                        Ok(Some(n)) => n,
                        Err(problem) => {
                            self.board.on_failure(m, &self.req.clauses, &self.nodes, i, e, problem);
                            continue;
                        }
                    };
                    self.transitions += 1;
                    self.board.on_step(m, &self.req.clauses, &self.nodes, i, e, &n);
                    if self.seen.contains(&json(&n)) {
                        continue;
                    }
                    if self.nodes.len() >= limit {
                        return Ok(false);
                    }
                    self.seen.insert(json(&n));
                    self.nodes.push(Node { state: n, parent: i, via: Some(e.clone()) });
                    self.board.on_state(&self.req.clauses, &self.nodes, self.nodes.len() - 1);
                }
                self.at = i + 1;
            }
        }
        Ok(true)
    }

    fn close_breadth(&mut self) {
        let states = self.nodes.len();
        for (i, r) in self.board.results.iter_mut().enumerate() {
            r.checked = if r.kind == "step" { self.board.applied[i] } else { states };
            if r.verdict != "not-run" {
                continue;
            }
            if r.kind == "reach" {
                r.verdict = "violated";
                r.evidence = "formal";
                r.note = Some(format!("no reachable state satisfies the condition ({states} states visited)"));
            } else if r.kind == "step" && r.checked == 0 {
                r.verdict = "vacuous";
                r.note = Some("no reachable step makes the if-part true: the clause proves nothing".into());
            } else {
                r.verdict = "proved";
                r.evidence = "formal";
            }
        }
        self.board.close();
    }

    /// One more step of every walk.
    fn walk(&mut self, oracle: &mut Oracle) -> Result<(), Pending> {
        let m = &self.req.machine;
        let here = |w: &Walk| w.nodes[w.nodes.len() - 1].state.clone();
        let inputs: Vec<Env> = self.walks.iter().filter(|w| !w.ended).flat_map(|w| self.events.iter().map(move |e| m.step_input(&here(w), e))).collect();
        oracle.ask_all(&inputs)?;
        let mut asked = inputs.iter();
        for w in self.walks.iter_mut().filter(|w| !w.ended) {
            let last = w.nodes.len() - 1;
            let mut enabled = vec![];
            for e in &self.events {
                let Some(answer) = asked.next().and_then(|x| oracle.known(x)) else { continue };
                match m.next(&w.nodes[last].state, e, &answer) {
                    Ok(Some(n)) => enabled.push((e, n)),
                    Ok(None) => {}
                    Err(problem) => self.board.on_failure(m, &self.req.clauses, &w.nodes, last, e, problem),
                }
            }
            if enabled.is_empty() {
                w.ended = true;
                continue;
            }
            let (e, n) = enabled.swap_remove(w.rng.below(enabled.len()));
            self.steps += 1;
            self.board.on_step(m, &self.req.clauses, &w.nodes, last, e, &n);
            w.nodes.push(Node { state: n, parent: last, via: Some(e.clone()) });
            self.board.on_state(&self.req.clauses, &w.nodes, last + 1);
        }
        Ok(())
    }

    /// A clause that held on every walk is evidenced, never proved. A reach witness still proves the state reachable.
    fn close_walks(&mut self) {
        let o = &self.req.options;
        let how = format!("more than {} reachable states: explored by {} random walks of up to {} steps (seed {})", self.limit(), o.walks.unwrap_or(200), o.depth.unwrap_or(50), o.seed.unwrap_or(42));
        for (i, r) in self.board.results.iter_mut().enumerate() {
            if r.verdict != "not-run" {
                continue;
            }
            r.method = "random-walk";
            r.checked = self.steps;
            r.verdict = "evidenced";
            let applied = if r.kind == "step" { self.board.applied[i] } else { self.steps };
            if r.kind == "reach" {
                r.note = Some("not reached by the walks; the space is too large to show it unreachable".into());
            } else if r.kind == "step" && applied == 0 {
                r.verdict = "vacuous";
                r.note = Some("no step of the walks makes the if-part true".into());
            } else {
                r.evidence = "empirical";
                r.failure_rate_upper_bound95 = Some((3.0 / applied.max(1) as f64).min(1.0));
                r.note = Some(r.note.take().map_or(how.clone(), |n| format!("{how}; {n}")));
            }
        }
        self.board.close();
    }

    /// Proves the model and compares the code with it on the state/event pairs. Works on a copy of the results, so it
    /// can start over when an answer is missing.
    fn solve(&self, oracle: &mut Oracle) -> Result<Vec<MachineClauseResult>, Pending> {
        let mut out = self.board.results.clone();
        for (c, r) in self.req.clauses.iter().zip(&mut out) {
            if r.verdict != "not-run" {
                continue;
            }
            let d = self.decide_clause(c, oracle)?;
            r.tried = d.tried;
            let by = d.by;
            match d.outcome {
                Outcome::Conflict => {
                    r.verdict = "violated";
                    r.method = by;
                    r.note = Some("Z3 and cvc5 contradict each other on the model: one of them is wrong, so the clause does not pass".into());
                }
                Outcome::Proved => {
                    let k = self.conformance(oracle)?;
                    r.method = by;
                    r.checked = k.checked;
                    if let Some((input, code, model)) = k.mismatch {
                        r.verdict = "violated";
                        r.evidence = "counterexample";
                        r.note = Some(format!("{by} proves the model, but the code differs from it at {}: code {code}, model {model}", json(&input)));
                        r.state = Some(input);
                    } else if k.complete {
                        r.verdict = "proved";
                        r.evidence = "formal";
                        r.note = Some(format!("proved by {by} on the model; the code matches the model on all {} state/event pairs", k.checked));
                    } else {
                        r.verdict = "evidenced";
                        r.evidence = "empirical";
                        r.failure_rate_upper_bound95 = Some((3.0 / k.checked as f64).min(1.0));
                        r.note = Some(format!("proved by {by} on the model; the code matches it on {} sampled state/event pairs (too many to check them all)", k.checked));
                    }
                }
                _ => self.search(c, r, oracle)?,
            }
        }
        for r in &mut out {
            if let Some(why) = choose::reasons(&r.tried) {
                r.note = Some(r.note.take().map_or(why.clone(), |n| format!("{n}; {why}")));
            }
        }
        Ok(out)
    }

    fn decide_clause(&self, c: &MachineClause, oracle: &mut Oracle) -> Result<Decided, Pending> {
        let (m, proof, defs) = (&self.req.machine, c.lean.as_deref(), Defs::new());
        if m.transitions.is_none() {
            return Ok(choose::none("the model does not write its transitions in LSL"));
        }
        let mut read: Vec<&Expr> = m.transitions.iter().flat_map(|t| t.values()).flat_map(|t| t.when.iter().chain(t.next.values())).collect();
        let ask = |smt, lean: Box<dyn Fn() -> Result<String, Unsupported> + '_>, using: String, oracle: &mut Oracle| {
            decide(&Statement { smt, lean, texts: false, induction: false, refutable: false, using }, &self.req.options.tools, oracle)
        };
        match &c.claim {
            Claim::Reach { .. } => Ok(choose::none("a state is shown reachable by reaching it, which the walks try")),
            Claim::Invariant { holds } => {
                read.push(holds);
                ask(smt::induction(m, holds), Box::new(|| lean::invariant_file(m, holds, proof)), using(&read, &defs), oracle)
            }
            Claim::Step { requires, ensures } => {
                read.extend(requires.iter().chain([ensures]));
                let mut last = None;
                for a in 1..=m.actor_count() {
                    let smt = smt::step_clause(m, requires.as_ref(), ensures, a);
                    let d = ask(smt, Box::new(|| lean::step_file(m, requires.as_ref(), ensures, proof)), using(&read, &defs), oracle)?;
                    // Lean's theorem is about every actor.
                    if d.outcome != Outcome::Proved || d.by == "lean" {
                        return Ok(d);
                    }
                    last = Some(d);
                }
                Ok(last.expect("a machine has an actor"))
            }
        }
    }

    /// Nobody proved it: looks for a real violation of the invariant in the model, shortest first, that the code
    /// repeats.
    fn search(&self, c: &MachineClause, r: &mut MachineClauseResult, oracle: &mut Oracle) -> Result<(), Pending> {
        let m = &self.req.machine;
        let (Claim::Invariant { holds: inv }, Some(_)) = (&c.claim, &m.transitions) else { return Ok(()) };
        if !self.req.options.tools.iter().any(|t| t == "z3") {
            return Ok(());
        }
        for d in 1..=self.req.options.bounded_depth.unwrap_or(12) {
            let path = match smt::canonical_path(m, inv, d, |s| Ok::<_, Stop>(smt::parse_answer(&oracle.run("z3", s)?).answer)) {
                Ok(Some(path)) => path,
                Ok(None) => continue,
                Err(Stop::Pending) => return Err(Pending),
                Err(Stop::NotExpressible) => return Ok(()),
            };
            let (none, defs) = (Env::new(), Defs::new());
            match self.replay(&path, oracle)? {
                Ok(end) if holds(inv, &Ctx { input: &end, output: &none, defs: &defs }) == Ok(false) => {
                    r.verdict = "violated";
                    r.evidence = "counterexample";
                    r.method = "z3";
                    r.path = Some(path);
                    r.state = Some(end);
                    r.note = Some(format!("the model breaks the invariant in {d} step(s), and so does the code"));
                }
                end => {
                    let why = end.err().map(|e| format!(" ({e})")).unwrap_or_default();
                    r.note = Some(format!("the model breaks the invariant in {d} step(s), but the code does not follow that path{why}"));
                }
            }
            return Ok(());
        }
        Ok(())
    }

    /// Runs the code along a path from the initial state: the state it ends in, or what went wrong.
    fn replay(&self, path: &[MachineEvent], oracle: &mut Oracle) -> Result<Result<Env, String>, Pending> {
        let m = &self.req.machine;
        let mut s = m.initial_state();
        for e in path {
            match m.next(&s, e, &*oracle.ask(&m.step_input(&s, e))?) {
                Ok(Some(n)) => s = n,
                Ok(None) => return Ok(Err(format!("the code does not enable {}", show(e)))),
                Err(problem) => return Ok(Err(problem)),
            }
        }
        Ok(Ok(s))
    }

    /// Compares the code's step with the model's on every pair of a state and an event, or on a seeded sample of them.
    /// Two steps agree when both are disabled, or both give the same next value for every variable.
    fn conformance(&self, oracle: &mut Oracle) -> Result<Conformance, Pending> {
        let m = &self.req.machine;
        let vars = m.variables();
        let actors = m.actor_count();
        let per_event = m.events.values().try_fold(0u64, |n, t| n.checked_add(space_size(t)?));
        let total = space_size(&vars).zip(per_event).and_then(|(s, e)| s.checked_mul(e)?.checked_mul(actors.into()));
        let limit = self.req.options.conformance_limit.unwrap_or(self.limit() as u64);
        let complete = total.is_some_and(|t| t <= limit);
        let step = |mut st: Env, e: &MachineEvent| {
            st.extend(e.input.clone());
            st.insert("actor".into(), Value::Num(e.actor.into()));
            st.insert("event".into(), Value::Str(e.event.clone()));
            st
        };
        let inputs: Vec<Env> = if complete {
            let states = enumerate(&vars).unwrap_or_default();
            self.events.iter().flat_map(|e| states.iter().map(move |s| step(s.clone(), e))).collect()
        } else {
            let mut rng = Rng::new(self.req.options.seed.unwrap_or(42));
            let names: Vec<&String> = m.events.keys().collect();
            (0..2000)
                .map(|_| {
                    let actor = 1 + rng.below(actors as usize) as u32;
                    let event = names[rng.below(names.len())].clone();
                    let state = sample(&vars, &mut rng);
                    let input = sample(&m.events[&event], &mut rng);
                    step(state, &MachineEvent { actor, event, input })
                })
                .collect()
        };
        oracle.ask_all(&inputs)?;
        let next = |x: &Env, out: &Option<Env>| out.as_ref().map(|o| vars.keys().map(|k| (k.clone(), o.get(k).unwrap_or(&x[k]).clone())).collect::<Env>());
        for (i, x) in inputs.iter().enumerate() {
            let model = m.own_step(x);
            let shown = model.as_ref().map_or_else(|e| e.to_string(), json);
            let (same, code) = match oracle.known(x).as_deref() {
                Some(Answer::Output(raw)) => match serde_json::from_value::<Option<Env>>(raw.clone()) {
                    Ok(code) => (model.is_ok_and(|mine| next(x, &code) == next(x, &mine)), json(&code)),
                    Err(_) => (false, raw.to_string()),
                },
                Some(Answer::Threw(e)) => (false, json(&serde_json::json!({ "error": e }))),
                None => (false, "null".into()),
            };
            if !same {
                return Ok(Conformance { complete, checked: i + 1, mismatch: Some((x.clone(), code, shown)) });
            }
        }
        Ok(Conformance { complete, checked: inputs.len(), mismatch: None })
    }
}

struct Conformance {
    complete: bool,
    checked: usize,
    /// The first pair where the code and the model differ, with what each answered.
    mismatch: Option<(Env, String, String)>,
}

enum Stop {
    Pending,
    NotExpressible,
}

impl From<Pending> for Stop {
    fn from(_: Pending) -> Self {
        Stop::Pending
    }
}

impl From<Unsupported> for Stop {
    fn from(_: Unsupported) -> Self {
        Stop::NotExpressible
    }
}
