//! LSL to SMT-LIB 2, for spaces too large to enumerate.
//!
//! The code under proof is opaque, so a solver never reasons about it. It proves the model: a function model whose
//! outputs are defined in LSL (`defines`), or a state machine whose transitions are written in LSL. The engine then
//! compares the code with that model. The scripts are deterministic for a given model and clause.

use crate::domain::{Domain, Table};
use crate::lsl::{json, Defs, Env, Expr, Type, Value};
use crate::machine::{MachineEvent, MachineModel};
use crate::terms::{no, Target, Terms, Typed, Unsupported};

type Term = Result<String, Unsupported>;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Answer {
    Sat,
    Unsat,
    Unknown,
}

#[derive(Debug, Clone)]
pub struct Solved {
    pub answer: Answer,
    pub values: Env,
    /// Why there is no answer, when the solver said it.
    pub error: Option<String>,
}

pub fn sym(name: &str) -> String {
    format!("|{name}|")
}

fn declare(lines: &mut Vec<String>, name: &str, d: &Domain, t: &Terms) -> Result<(), Unsupported> {
    let x = sym(name);
    lines.push(format!("(declare-const {x} {})", t.sort(&t.kind(name, d)?)));
    if let Some(c) = t.inside(&x, d)? {
        lines.push(format!("(assert {c})"));
    }
    Ok(())
}

/// A whole script: the assertions, the check and, when it is satisfiable, the values to read back.
fn script(mut lines: Vec<String>, values: &[String]) -> String {
    lines.insert(0, "(set-option :produce-models true)\n(set-logic ALL)".into());
    lines.push("(check-sat)".into());
    if !values.is_empty() {
        lines.push(format!("(get-value ({}))", values.iter().map(|v| sym(v)).collect::<Vec<_>>().join(" ")));
    }
    lines.push("(exit)".into());
    lines.join("\n") + "\n"
}

/// What a solver printed: its answer and the values it read back. Anything else is unknown, never a verdict.
pub fn parse_answer(text: &str) -> Solved {
    let (answer, rest) = match text.trim_start() {
        t if t.starts_with("sat") => (Answer::Sat, &t[3..]),
        t if t.starts_with("unsat") => (Answer::Unsat, ""),
        t => (Answer::Unknown, t),
    };
    let first = rest.lines().next().unwrap_or("").trim();
    let error = (answer == Answer::Unknown && !matches!(first, "" | "unknown" | "timeout")).then(|| first.trim_start_matches("(error ").trim_end_matches(')').trim_matches('"').to_string());
    let mut values = Env::new();
    if let (Answer::Sat, Some(Sexp::List(pairs))) = (answer, read_sexp(&mut rest.chars().peekable())) {
        for p in pairs {
            if let Sexp::List(pair) = p {
                if let [Sexp::Atom(name), value] = pair.as_slice() {
                    values.extend(value_of(value).map(|v| (name.clone(), v)));
                }
            }
        }
    }
    Solved { answer, values, error }
}

enum Sexp {
    Atom(String),
    Text(String),
    List(Vec<Sexp>),
}

fn read_sexp(c: &mut std::iter::Peekable<std::str::Chars>) -> Option<Sexp> {
    while c.next_if(|x| x.is_whitespace()).is_some() {}
    match c.next()? {
        '(' => {
            let mut all = vec![];
            loop {
                while c.next_if(|x| x.is_whitespace()).is_some() {}
                if c.next_if_eq(&')').is_some() {
                    return Some(Sexp::List(all));
                }
                all.push(read_sexp(c)?);
            }
        }
        '"' => {
            let mut out = String::new();
            loop {
                match c.next()? {
                    '"' if c.next_if_eq(&'"').is_none() => return Some(Sexp::Text(out)),
                    x => out.push(x),
                }
            }
        }
        '|' => Some(Sexp::Atom(c.by_ref().take_while(|x| *x != '|').collect())),
        first => {
            let mut out = String::from(first);
            while let Some(x) = c.next_if(|x| !x.is_whitespace() && !"()".contains(*x)) {
                out.push(x);
            }
            Some(Sexp::Atom(out))
        }
    }
}

/// None for a value LSL has no number for (a third, or more digits than a number holds).
fn value_of(s: &Sexp) -> Option<Value> {
    match s {
        Sexp::Text(t) => Some(Value::Str(unescape(t))),
        Sexp::Atom(a) if a == "true" || a == "false" => Some(Value::Bool(a == "true")),
        Sexp::Atom(a) => a.parse().ok().map(Value::Num),
        Sexp::List(l) => match (l.first(), &l[1..]) {
            (Some(Sexp::Atom(h)), [x]) if h == "-" => match value_of(x)? {
                Value::Num(n) => Some(Value::Num(-n)),
                _ => None,
            },
            (Some(Sexp::Atom(h)), [a, b]) if h == "/" => match (value_of(a)?, value_of(b)?) {
                (Value::Num(a), Value::Num(b)) => Some(Value::Num(a / b)),
                _ => None,
            },
            (Some(Sexp::Atom(h)), [x]) if h == "seq.unit" => Some(Value::List(vec![value_of(x)?])),
            (Some(Sexp::Atom(h)), parts) if h == "seq.++" => {
                let mut all = vec![];
                for p in parts {
                    match value_of(p)? {
                        Value::List(l) => all.extend(l),
                        _ => return None,
                    }
                }
                Some(Value::List(all))
            }
            (Some(Sexp::Atom(h)), [Sexp::Atom(e), _]) if h == "as" && e == "seq.empty" => Some(Value::List(vec![])),
            _ => None,
        },
    }
}

/// `\u{e1}` and `\u00e1` as the character they stand for.
fn unescape(t: &str) -> String {
    let mut parts = t.split("\\u");
    let mut out = parts.next().unwrap_or_default().to_string();
    for p in parts {
        let (code, rest) = match p.strip_prefix('{').and_then(|x| x.split_once('}')) {
            Some(x) => x,
            None if p.is_char_boundary(4) && p.len() >= 4 => p.split_at(4),
            None => ("", p),
        };
        out.extend(u32::from_str_radix(code, 16).ok().map(|c| char::from_u32(c).unwrap_or('\u{fffd}')));
        out.push_str(rest);
    }
    out
}

/// The script that refutes a goal over a model's inputs. unsat: it holds for every input; sat: the in.* values read
/// back break it.
pub fn goal_script(inputs: &Table, goal: &Expr, defs: &Defs) -> Term {
    let t = Terms::new(Target::Smt, defs);
    let mut lines = vec![];
    for (k, d) in inputs {
        declare(&mut lines, &format!("in.{k}"), d, &t)?;
    }
    let scope = |v: &str| v.strip_prefix("in.").and_then(|k| inputs.get(k)).and_then(|d| Some((sym(v), d.kind()?)));
    lines.push(format!("(assert (not {}))", t.term(goal, &scope, None)?.0));
    Ok(script(lines, &inputs.keys().map(|k| format!("in.{k}")).collect::<Vec<_>>()))
}

/// The script that refutes a clause for any input and output its model allows, whatever the code does.
pub fn clause_script(inputs: &Table, outputs: &Table, goal: &Expr, defs: &Defs) -> Term {
    let t = Terms::new(Target::Smt, defs);
    let all: Table = inputs.iter().map(|(k, d)| (format!("in.{k}"), d.clone())).chain(outputs.iter().map(|(k, d)| (format!("out.{k}"), d.clone()))).collect();
    let mut lines = vec![];
    for (k, d) in &all {
        declare(&mut lines, k, d, &t)?;
    }
    let scope = |v: &str| Some((sym(v), all.get(v)?.kind()?));
    lines.push(format!("(assert (not {}))", t.term(goal, &scope, None)?.0));
    Ok(script(lines, &all.keys().cloned().collect::<Vec<_>>()))
}

// State machines: induction and bounded search over the LSL transitions.

/// The whole-state variables: the shared ones, then each actor's own as <name>_<actor>.
fn whole_state(m: &MachineModel) -> Vec<(String, &Domain)> {
    let mut out: Vec<(String, &Domain)> = m.state.iter().map(|(k, d)| (k.clone(), d)).collect();
    for a in 1..=m.actor_count() {
        out.extend(m.local.iter().map(|(k, d)| (format!("{k}_{a}"), d)));
    }
    out
}

/// The (actor, event) choices of one step, in the canonical order.
fn choices(m: &MachineModel) -> Vec<(u32, &String)> {
    (1..=m.actor_count()).flat_map(|a| m.events.keys().map(move |e| (a, e))).collect()
}

fn declare_state(lines: &mut Vec<String>, m: &MachineModel, prefix: &str) -> Result<(), Unsupported> {
    let defs = Defs::new();
    let t = Terms::new(Target::Smt, &defs);
    whole_state(m).iter().try_for_each(|(k, d)| declare(lines, &format!("{prefix}.{k}"), d, &t))
}

fn state_term(m: &MachineModel, e: &Expr, prefix: &str) -> Term {
    let state = whole_state(m);
    let scope = |v: &str| {
        let (k, d) = state.iter().find(|(n, _)| Some(n.as_str()) == v.strip_prefix("in."))?;
        Some((sym(&format!("{prefix}.{k}")), d.kind()?))
    };
    plain(e, &scope)
}

/// The term of an expression without defs, as machines have none.
fn plain(e: &Expr, scope: &crate::terms::Scope) -> Term {
    if crate::lsl::defined(e, &Defs::new()).is_some() {
        return no("a division or a list position that may fail");
    }
    Ok(Terms::new(Target::Smt, &Defs::new()).term(e, scope, None)?.0)
}

/// How a step sees in.* for `actor` raising `event` from state `from`.
fn step_rename(m: &MachineModel, from: &str, actor: u32, event: &str, tag: &str, v: &str) -> Option<Typed> {
    let x = v.strip_prefix("in.")?;
    if let Some(d) = m.state.get(x) {
        Some((sym(&format!("{from}.{x}")), d.kind()?))
    } else if let Some(d) = m.local.get(x) {
        Some((sym(&format!("{from}.{x}_{actor}")), d.kind()?))
    } else if x == "actor" {
        Some((actor.to_string(), Type::Int))
    } else if x == "event" {
        constant(&Value::Str(event.into())).ok().map(|t| (t, Type::Text))
    } else {
        Some((sym(&format!("{tag}.{event}.{x}")), m.events.get(event)?.get(x)?.kind()?))
    }
}

fn constant(v: &Value) -> Term {
    Ok(Terms::new(Target::Smt, &Defs::new()).constant(v, None)?.0)
}

/// One step from `from` to `to`: some actor raises some enabled event. `tag` names its inputs and its choice.
fn transition(lines: &mut Vec<String>, m: &MachineModel, from: &str, to: &str, tag: &str) -> Term {
    let defs = Defs::new();
    let terms = Terms::new(Target::Smt, &defs);
    for (e, t) in &m.events {
        for (i, d) in t {
            declare(lines, &format!("{tag}.{e}.{i}"), d, &terms)?;
        }
    }
    lines.push(format!("(declare-const {} Int)", sym(&format!("{tag}.choice"))));
    let mut options = vec![];
    for (idx, (actor, event)) in choices(m).into_iter().enumerate() {
        let Some(tr) = m.transitions.as_ref().and_then(|t| t.get(event)) else { return no(format!("event {event} has no LSL transition")) };
        let rn = |v: &str| step_rename(m, from, actor, event, tag, v);
        let mut parts = vec![format!("(= {} {idx})", sym(&format!("{tag}.choice")))];
        if let Some(w) = &tr.when {
            parts.push(plain(w, &rn)?);
        }
        for k in m.state.keys() {
            let next = tr.next.get(k).map_or_else(|| Ok(sym(&format!("{from}.{k}"))), |e| plain(e, &rn))?;
            parts.push(format!("(= {} {next})", sym(&format!("{to}.{k}"))));
        }
        for b in 1..=m.actor_count() {
            for v in m.local.keys() {
                let next = tr.next.get(v).filter(|_| b == actor).map_or_else(|| Ok(sym(&format!("{from}.{v}_{b}"))), |e| plain(e, &rn))?;
                parts.push(format!("(= {} {next})", sym(&format!("{to}.{v}_{b}"))));
            }
        }
        options.push(format!("(and {})", parts.join(" ")));
    }
    Ok(format!("(or {})", options.join(" ")))
}

/// Induction step: a state where the invariant holds never steps to one where it does not. unsat proves it.
pub fn induction(m: &MachineModel, invariant: &Expr) -> Term {
    let mut lines = vec![];
    declare_state(&mut lines, m, "s")?;
    declare_state(&mut lines, m, "n")?;
    let tr = transition(&mut lines, m, "s", "n", "t")?;
    lines.push(format!("(assert {})", state_term(m, invariant, "s")?));
    lines.push(format!("(assert {tr})"));
    lines.push(format!("(assert (not {}))", state_term(m, invariant, "n")?));
    Ok(script(lines, &[]))
}

/// `depth` steps from the initial state, the invariant holding before the last state and broken in it.
fn bounded(m: &MachineModel, invariant: &Expr, depth: usize, fixed: &Env) -> Term {
    let mut lines = vec![];
    for t in 0..=depth {
        declare_state(&mut lines, m, &format!("s{t}"))?;
    }
    for (k, v) in m.initial_state() {
        lines.push(format!("(assert (= {} {}))", sym(&format!("s0.{k}")), constant(&v)?));
    }
    for t in 0..depth {
        let tr = transition(&mut lines, m, &format!("s{t}"), &format!("s{}", t + 1), &format!("t{t}"))?;
        lines.push(format!("(assert {tr})"));
    }
    for t in 0..depth {
        lines.push(format!("(assert {})", state_term(m, invariant, &format!("s{t}"))?));
    }
    for (k, v) in fixed {
        lines.push(format!("(assert (= {} {}))", sym(k), constant(v)?));
    }
    lines.push(format!("(assert (not {}))", state_term(m, invariant, &format!("s{depth}"))?));
    Ok(script(lines, &[]))
}

/// The canonical shortest violation at `depth`: each step's event as early as possible in the order breadth-first
/// search uses (actors ascending, events by name, inputs in domain order). One solver call per candidate.
pub fn canonical_path<E: From<Unsupported>>(m: &MachineModel, invariant: &Expr, depth: usize, mut solve: impl FnMut(String) -> Result<Answer, E>) -> Result<Option<Vec<MachineEvent>>, E> {
    let mut fixed = Env::new();
    let mut sat = |fixed: &Env| -> Result<bool, E> { Ok(solve(bounded(m, invariant, depth, fixed)?)? == Answer::Sat) };
    if !sat(&fixed)? {
        return Ok(None);
    }
    let all = choices(m);
    let mut path = vec![];
    for t in 0..depth {
        let mut chosen = 0;
        for idx in 0..all.len() {
            chosen = idx;
            fixed.insert(format!("t{t}.choice"), Value::Num(idx as f64));
            if sat(&fixed)? {
                break;
            }
        }
        let (actor, event) = all[chosen];
        let mut input = Env::new();
        for (i, d) in &m.events[event] {
            let name = format!("t{t}.{event}.{i}");
            for v in d.values().unwrap_or_default() {
                fixed.insert(name.clone(), v);
                if sat(&fixed)? {
                    break;
                }
            }
            input.insert(i.clone(), fixed.get(&name).cloned().unwrap_or(Value::Bool(false)));
        }
        path.push(MachineEvent { actor, event: event.clone(), input });
    }
    Ok(Some(path))
}

/// A step clause over every state in the declared domains, reachable or not, for one actor: unsat proves it. sat is no
/// refutation, since the state found may be unreachable.
pub fn step_clause(m: &MachineModel, requires: Option<&Expr>, ensures: &Expr, actor: u32) -> Term {
    let k = sym("t.k");
    let n = m.events.len();
    let mut lines = vec![format!("(declare-const {k} Int)"), format!("(assert (and (>= {k} 0) (< {k} {n})))")];
    declare_state(&mut lines, m, "s")?;
    declare_state(&mut lines, m, "n")?;
    let tr = transition(&mut lines, m, "s", "n", "t")?;
    lines.push(format!("(assert {tr})"));
    lines.push(format!("(assert (= {} (+ {} {k})))", sym("t.choice"), (actor as usize - 1) * n));
    let rename = |v: &str| -> Option<Typed> {
        if let Some(x) = v.strip_prefix("out.") {
            return match (m.state.get(x), m.local.get(x)) {
                (Some(d), _) => Some((sym(&format!("n.{x}")), d.kind()?)),
                (_, Some(d)) => Some((sym(&format!("n.{x}_{actor}")), d.kind()?)),
                _ => None,
            };
        }
        // in.event and in.<input> depend on which event the step raised.
        m.events.keys().enumerate().rev().fold(None, |acc: Option<Typed>, (i, event)| match (step_rename(m, "s", actor, event, "t", v), acc) {
            (None, acc) => acc,
            (Some(here), None) => Some(here),
            (Some(here), Some(rest)) => Some((format!("(ite (= {k} {i}) {} {})", here.0, rest.0), here.1)),
        })
    };
    let goal = match requires {
        Some(r) => format!("(=> {} {})", plain(r, &rename)?, plain(ensures, &rename)?),
        None => plain(ensures, &rename)?,
    };
    lines.push(format!("(assert (not {goal}))"));
    Ok(script(lines, &[]))
}

pub fn same_outputs(a: &Env, b: &Env, keys: &Table) -> bool {
    keys.keys().all(|k| json(&a.get(k)) == json(&b.get(k)))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn reads_the_answers_solvers_print() {
        let s = parse_answer("sat\n((|in.x| (- 3))\n (|in.y| \"a\"\"b\")\n (|in.z| true) (|in.n| 7))\n");
        assert_eq!(s.answer, Answer::Sat);
        assert_eq!(json(&s.values), r#"{"in.n":7,"in.x":-3,"in.y":"a\"b","in.z":true}"#);
        // cvc5 leaves out the bars, and both write decimals, texts and lists their own way.
        let s = parse_answer("sat\n((in.x 4) (in.d (/ 5 4)) (in.t (/ 1 3)) (in.s \"\\u{e1}(\") (in.l (seq.++ (seq.unit 1) (seq.unit (- 2)))) (in.e (as seq.empty (Seq Int))))");
        assert_eq!(json(&s.values), r#"{"in.d":1.25,"in.e":[],"in.l":[1,-2],"in.s":"á(","in.t":0.3333333333333333,"in.x":4}"#);
        assert_eq!(parse_answer("(error \"line 3: unknown function\")").error.unwrap(), "line 3: unknown function");
        assert_eq!(parse_answer("unsat\n(error \"no model\")").answer, Answer::Unsat);
        assert_eq!(parse_answer("timeout").answer, Answer::Unknown);
        assert_eq!(parse_answer("").answer, Answer::Unknown);
    }
}
