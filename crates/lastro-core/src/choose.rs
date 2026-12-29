//! Which technology decides a statement the engine cannot enumerate.
//!
//! Z3 and cvc5 both read it. Z3 decides; cvc5 when Z3 cannot, and first when the statement is about texts. When they
//! contradict each other nothing passes. Lean 4 takes what neither decides and what needs induction. What nobody
//! decides is left to samples. Every technology that came before the one that decided leaves its reason.

use crate::lean;
use crate::lsl::Env;
use crate::oracle::{Oracle, Pending};
use crate::smt::{parse_answer, Answer};
use crate::terms::Unsupported;
use serde::Serialize;

/// The technologies, in the order they are tried.
pub const TOOLS: [&str; 3] = ["z3", "cvc5", "lean"];

/// A technology that came before the one that decided, and why it did not.
#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct Tried {
    pub tool: &'static str,
    pub why: String,
}

#[derive(Debug, Clone, PartialEq)]
pub enum Outcome {
    Proved,
    /// The inputs a solver read back; empty when the values have no LSL form.
    Refuted(Env),
    Undecided,
    /// Z3 and cvc5 contradict each other.
    Conflict,
}

#[derive(Debug, Clone)]
pub struct Decided {
    /// `z3`, `cvc5` or `lean`; `samples` when none decided, `conflict` when the solvers disagree.
    pub by: &'static str,
    pub outcome: Outcome,
    pub tried: Vec<Tried>,
}

/// One statement, in the notation of each technology or with the reason it has none.
pub struct Statement<'a> {
    pub smt: Result<String, Unsupported>,
    pub lean: Box<dyn Fn() -> Result<String, Unsupported> + 'a>,
    pub texts: bool,
    pub induction: bool,
    /// Whether a value that breaks it refutes it. A step that breaks an invariant may start where no run gets.
    pub refutable: bool,
    /// What it uses that not every technology expresses.
    pub using: String,
}

/// The reasons in one sentence, for the note a person reads: technologies with the same reason come together.
pub fn reasons(tried: &[Tried]) -> Option<String> {
    let mut by: Vec<(&str, Vec<&str>)> = vec![];
    for t in tried {
        match by.iter_mut().find(|(why, _)| *why == t.why) {
            Some((_, tools)) => tools.push(t.tool),
            None => by.push((&t.why, vec![t.tool])),
        }
    }
    (!by.is_empty()).then(|| format!("did not decide: {}", by.iter().map(|(why, tools)| format!("{} ({why})", tools.join(", "))).collect::<Vec<_>>().join("; ")))
}

/// Nothing could be asked: the same reason for all three.
pub fn none(why: &str) -> Decided {
    Decided { by: "samples", outcome: Outcome::Undecided, tried: TOOLS.iter().map(|tool| Tried { tool, why: why.into() }).collect() }
}

pub fn decide(q: &Statement, tools: &[String], oracle: &mut Oracle) -> Result<Decided, Pending> {
    let here = |tool: &str| tools.iter().any(|t| t == tool);
    let mut tried = vec![];
    if q.induction {
        tried.extend(TOOLS[..2].iter().map(|tool| Tried { tool, why: format!("it needs induction ({})", q.using) }));
    } else {
        // Both solvers at once: the second confirms the first or contradicts it.
        let mut answers = vec![];
        let mut pending = false;
        for tool in &TOOLS[..2] {
            let answer = match &q.smt {
                _ if !here(tool) => Err("it is not here: a browser only enumerates".to_string()),
                Err(e) => Err(format!("it does not express {} ({})", q.using, e.0)),
                Ok(script) => match oracle.run(tool, script.clone()) {
                    Err(Pending) => {
                        pending = true;
                        continue;
                    }
                    Ok(printed) => {
                        let s = parse_answer(&printed);
                        match (s.answer, s.error) {
                            (Answer::Unsat, _) => Ok(Outcome::Proved),
                            (Answer::Sat, _) => Ok(Outcome::Refuted(s.values)),
                            (_, Some(e)) => Err(format!("it does not express {} ({e})", q.using)),
                            _ => Err("it could not decide".into()),
                        }
                    }
                },
            };
            answers.push((*tool, answer));
        }
        if pending {
            return Err(Pending);
        }
        if let [(_, Ok(a)), (_, Ok(b))] = answers.as_slice() {
            if (a == &Outcome::Proved) != (b == &Outcome::Proved) {
                let says = |o: &Outcome| if o == &Outcome::Proved { "it proves the statement" } else { "it refutes the statement" };
                let tried = vec![Tried { tool: "z3", why: says(a).into() }, Tried { tool: "cvc5", why: says(b).into() }];
                return Ok(Decided { by: "conflict", outcome: Outcome::Conflict, tried });
            }
        }
        if q.texts {
            answers.reverse();
        }
        for (i, (tool, answer)) in answers.iter().enumerate() {
            match answer {
                Ok(Outcome::Refuted(_)) if !q.refutable => tried.push(Tried { tool, why: "one step alone does not keep it".into() }),
                Ok(outcome) => {
                    if q.texts && i == 0 && *tool == "cvc5" {
                        tried.push(Tried { tool: "z3", why: "the statement is about texts, which cvc5 takes first".into() });
                    }
                    return Ok(Decided { by: tool, outcome: outcome.clone(), tried });
                }
                Err(why) => tried.push(Tried { tool, why: why.clone() }),
            }
        }
    }
    let why = match (q.lean)() {
        _ if !here("lean") => "it is not here: a browser only enumerates".into(),
        Err(e) => format!("it does not express {} ({})", q.using, e.0),
        Ok(file) => match lean::accepted(&oracle.run("lean", file)?) {
            Ok(()) => return Ok(Decided { by: "lean", outcome: Outcome::Proved, tried }),
            Err(why) => format!("it did not accept the proof: {why}"),
        },
    };
    tried.push(Tried { tool: "lean", why });
    Ok(Decided { by: "samples", outcome: Outcome::Undecided, tried })
}
