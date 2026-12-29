//! The protocol between the engine and a host, one JSON message at a time.
//!
//! The host opens a session with what to check and answers what the engine asks until it reports:
//!
//! ```text
//! -> {"session": 1, "verify": {plan, intents, options}}      or "machine", "pair", "chart", or "consistency"
//! <- {"session": 1, "need": [input, ...]}                    run the code on these inputs
//! -> {"session": 1, "rows": [{input, output | error | setup}, ...]}
//! <- {"session": 1, "solve": [{tool, script}, ...]}          run these solvers
//! -> {"session": 1, "solved": ["unsat", ...]}
//! <- {"session": 1, "report": {...}}                         the session is over
//! ```
//!
//! A native engine runs the solvers itself, so its host never sees `solve`; elsewhere the host names the tools it can
//! run in `options.tools`.
//!
//! `{"call": name, "args": [...]}` asks for one function of [`crate::pipeline::calls`] and is answered at once, with
//! `report` or `error`: that is all an SDK's own functions do.
//!
//! An answer with `error` ends the session. Sessions are independent, so a host may keep several open.

use crate::chart::draw;
use crate::machine::{Exploration, MachineClause, MachineEvent, MachineModel, MachineRequest};
use crate::pipeline::{calls::call, prove::Pair};
use crate::choose::TOOLS;
use crate::oracle::{Oracle, Pending, Row, Script};
use crate::verify::{consistency, verify, Options, Request};
use serde::Deserialize;
use serde_json::{json, Value};
use std::collections::HashMap;

#[derive(Deserialize)]
struct Message {
    #[serde(default)]
    session: u64,
    verify: Option<Request>,
    machine: Option<MachineRequest>,
    consistency: Option<Request>,
    call: Option<String>,
    #[serde(default)]
    args: Vec<Value>,
    pair: Option<PairOf>,
    chart: Option<ChartOf>,
    #[serde(default)]
    rows: Vec<Row>,
    #[serde(default)]
    solved: Vec<String>,
}

/// The proofs of one model on one subject.
#[derive(Deserialize)]
struct PairOf {
    model: Value,
    proofs: Vec<Value>,
    /// The proofs whose state machine is drawn.
    #[serde(default)]
    drawn: Vec<String>,
    #[serde(default)]
    options: Options,
}

/// A state machine to draw: `{chart, mermaid}`.
#[derive(Deserialize)]
struct ChartOf {
    machine: MachineModel,
    #[serde(default)]
    clauses: Vec<MachineClause>,
    #[serde(default)]
    path: Vec<MachineEvent>,
}

enum Work {
    Pair(Box<Pair>),
    Chart(Box<ChartOf>),
    Verify(Box<Request>),
    Machine(Box<Exploration>),
}

/// Runs scripts and returns what each one printed.
pub type Runner = fn(&[Script]) -> Result<Vec<String>, String>;

#[derive(Default)]
pub struct Engine {
    sessions: HashMap<u64, (Work, Oracle)>,
    runner: Option<Runner>,
}

/// Reads a message as deep as proofs get, past serde's own limit of 128; one deeper than `DEEPEST` could end the stack.
fn read(message: &str) -> Result<Message, String> {
    const DEEPEST: usize = 1000;
    let (mut depth, mut most, mut quoted, mut escaped) = (0usize, 0, false, false);
    for b in message.bytes() {
        match b {
            _ if escaped => escaped = false,
            b'\\' if quoted => escaped = true,
            b'"' => quoted = !quoted,
            b'{' | b'[' if !quoted => {
                depth += 1;
                most = most.max(depth);
            }
            b'}' | b']' if !quoted => depth = depth.saturating_sub(1),
            _ => {}
        }
    }
    if most > DEEPEST {
        return Err(format!("nested {most} deep, past {DEEPEST}"));
    }
    let mut from = serde_json::Deserializer::from_str(message);
    from.disable_recursion_limit();
    let m = Message::deserialize(&mut from).map_err(|e| e.to_string())?;
    from.end().map_err(|e| e.to_string())?;
    Ok(m)
}

impl Engine {
    /// An engine that runs the solvers itself.
    pub fn with_tools(runner: Runner) -> Self {
        Engine { runner: Some(runner), ..Engine::default() }
    }

    pub fn handle(&mut self, message: &str) -> String {
        let m: Message = match read(message) {
            Ok(m) => m,
            Err(e) => return json!({ "error": format!("invalid request: {e}") }).to_string(),
        };
        let id = m.session;
        let mut answer = self.answer(m);
        answer["session"] = id.into();
        answer.to_string()
    }

    fn answer(&mut self, m: Message) -> Value {
        if let Some(r) = m.consistency {
            return json!({ "report": consistency(&r.plan, &r.options) });
        }
        if let Some(name) = m.call {
            #[cfg(not(target_arch = "wasm32"))]
            let native = crate::host::calls::call(&name, &m.args);
            #[cfg(target_arch = "wasm32")]
            let native = None;
            return match native.unwrap_or_else(|| call(&name, m.args)) {
                Ok(v) => json!({ "report": v }),
                Err(e) => json!({ "error": e }),
            };
        }
        let all = || TOOLS.map(String::from).to_vec();
        let started = match (m.pair, m.chart) {
            (Some(mut p), _) => {
                if self.runner.is_some() {
                    p.options.tools = all();
                }
                match Pair::new(&p.model, &p.proofs.iter().collect::<Vec<_>>(), &p.drawn, &p.options) {
                    Ok(pair) => Some(Work::Pair(Box::new(pair))),
                    Err(e) => return json!({ "error": e }),
                }
            }
            (_, Some(c)) => Some(Work::Chart(Box::new(c))),
            _ => None,
        };
        let (mut work, mut oracle) = match (m.verify, m.machine) {
            _ if started.is_some() => (started.expect("just started"), Oracle::default()),
            (Some(mut r), _) => {
                if let Err(e) = r.options.cases_of(&r.plan.model) {
                    return json!({ "error": e });
                }
                if self.runner.is_some() {
                    r.options.tools = all();
                }
                (Work::Verify(Box::new(r)), Oracle::default())
            }
            (_, Some(mut r)) => {
                if self.runner.is_some() {
                    r.options.tools = all();
                }
                (Work::Machine(Box::new(Exploration::new(r))), Oracle::default())
            }
            _ => match self.sessions.remove(&m.session) {
                Some(open) => open,
                None => return json!({ "error": format!("session {} is not open", m.session) }),
            },
        };
        oracle.answer(m.rows);
        oracle.solved(&m.solved);
        let report = loop {
            let report = match &mut work {
                Work::Pair(p) => p.run(&mut oracle).map(Ok),
                Work::Chart(c) => draw(&c.machine, &c.clauses, &c.path, &mut oracle).map(|(chart, mermaid)| Ok(json!({ "chart": chart, "mermaid": mermaid }))),
                Work::Verify(r) => verify(r, &mut oracle).map(serde_json::to_value),
                Work::Machine(x) => x.run(&mut oracle).map(serde_json::to_value),
            };
            match self.runner {
                Some(run) if report.is_err() && !oracle.solve.is_empty() => match run(&oracle.solve) {
                    Ok(printed) => oracle.solved(&printed),
                    Err(e) => return json!({ "error": e }),
                },
                _ => break report,
            }
        };
        match report {
            Ok(Ok(report)) => json!({ "report": report }),
            Ok(Err(e)) => json!({ "error": e.to_string() }),
            Err(Pending) => {
                // Solvers first: what they answer may need the code run on more inputs.
                let ask = if oracle.solve.is_empty() { json!({ "need": oracle.need }) } else { json!({ "solve": oracle.solve }) };
                self.sessions.insert(m.session, (work, oracle));
                ask
            }
        }
    }
}
