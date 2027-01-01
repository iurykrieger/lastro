//! What each recorded test of a proof shows: whether the rule's `when` held for its input and, line by line of its
//! `ensures`, the value the rule expects, the one the code gave and whether they match. Computed from the rule and the
//! recorded answer; the verdict itself stays in [`crate::verify`] and [`crate::machine`], which judge the same way.

use super::derive::{is_machine, machine_clause};
use super::notation::{conditions, expression, parse, value};
use super::Fail;
use crate::js::{canonical, json, Get, Set, J};
use crate::lsl::{self, eval, holds, reads_outputs, walk, Ctx, Defs, Env, Expr, LslError, Op, Value};
use crate::machine::{Claim, MachineClause, MachineEvent, MachineModel};
use crate::oracle::Answer;
use crate::verify::{excludes, read, Model};
use std::collections::{HashMap, HashSet, VecDeque};

/// States a machine's tests are followed through, from the initial one.
const STATES: usize = 100_000;

/// The tests of one proof over the recorded rows `{input, output | error, ...}`, in their order: each row with
/// `applies`, `passed`, `lines: [{line, expected, obtained, passed}]` and, when the run itself is wrong, `problem`.
pub fn results(proof: &J, model: &J, rows: &[J]) -> Fail<Vec<J>> {
    let bad = |e: serde_json::Error| format!("model {}: {e}", model.s("name"));
    if is_machine(model) {
        let m: MachineModel = serde_json::from_value(model.clone()).map_err(bad)?;
        let c: MachineClause = serde_json::from_value(machine_clause(proof.s("slug"), proof.at("check"))).map_err(|e| format!("{}: {e}", proof.s("slug")))?;
        return Ok(steps(&m, &c.claim, model, rows));
    }
    let m: Model = serde_json::from_value(model.clone()).map_err(bad)?;
    let check = proof.at("check");
    let scenario = check.s("kind") == "scenario";
    let requires = if check.has("requires") { Some(parse(check.at("requires"))?) } else { None };
    let ensures = parse(check.at(if scenario { "expect" } else { "ensures" }))?;
    let own = canonical(check.at("input"));
    let one = |row: &J| {
        let input = env(row.at("input"));
        let (output, problem) = match read(&m, &input, &answer(row)) {
            Ok(o) => (o, None),
            Err(f) => (serde_json::from_value(f.output).unwrap_or_default(), Some(f.problem)),
        };
        let look = Look { ctx: Ctx { input: &input, output: &output, defs: &m.defs }, state: false, model };
        look.judge(requires.as_ref(), &ensures, problem).onto(row)
    };
    Ok(rows.iter().filter(|r| !scenario || canonical(r.at("input")) == own).map(one).collect())
}

fn env(v: &J) -> Env {
    serde_json::from_value(v.clone()).unwrap_or_default()
}

fn answer(row: &J) -> Answer {
    row.at("error").as_str().map_or_else(|| Answer::Output(row.at("output").clone()), |e| Answer::Threw(e.into()))
}

/// One test, judged.
struct Judged {
    applies: bool,
    passed: bool,
    lines: Vec<J>,
    problem: Option<String>,
}

impl Judged {
    /// The rule asks nothing of this input.
    fn none() -> Judged {
        Judged { applies: false, passed: true, lines: vec![], problem: None }
    }

    fn onto(self, row: &J) -> J {
        // A code that threw already says so in its error.
        let problem = self.problem.filter(|_| !row.has("error"));
        row.clone().with("applies", self.applies).with("passed", self.passed).with_if(problem.is_some(), "problem", problem).with("lines", self.lines)
    }
}

/// An evaluation, and which part of an expression the code answers for: its outputs, or the whole state of a machine.
struct Look<'a> {
    ctx: Ctx<'a>,
    state: bool,
    model: &'a J,
}

fn flipped(op: Op) -> Op {
    match op {
        Op::Lt => Op::Gt,
        Op::Le => Op::Ge,
        Op::Gt => Op::Lt,
        Op::Ge => Op::Le,
        op => op,
    }
}

fn negated(op: Op) -> Op {
    match op {
        Op::Eq => Op::Neq,
        Op::Neq => Op::Eq,
        Op::Lt => Op::Ge,
        Op::Le => Op::Gt,
        Op::Gt => Op::Le,
        _ => Op::Lt,
    }
}

fn sign(op: Op) -> &'static str {
    match op {
        Op::Neq => "≠ ",
        Op::Lt => "< ",
        Op::Le => "≤ ",
        Op::Gt => "> ",
        Op::Ge => "≥ ",
        _ => "",
    }
}

impl Look<'_> {
    fn eval(&self, e: &Expr) -> Result<Value, LslError> {
        eval(e, &self.ctx, &Env::new())
    }

    fn given(&self, e: &Expr) -> bool {
        if self.state {
            return !walk(e, self.ctx.defs).iter().any(|x| matches!(x, Expr::Var { .. }));
        }
        !reads_outputs(e, self.ctx.defs)
    }

    /// The two sides of an operation when the code answers for exactly one: that one, the other and whether they swapped.
    fn sides<'e>(&self, args: &'e [Expr]) -> Option<(&'e Expr, &'e Expr, bool)> {
        let [a, b] = args else { return None };
        match (self.given(a), self.given(b)) {
            (false, true) => Some((a, b, false)),
            (true, false) => Some((b, a, true)),
            _ => None,
        }
    }

    /// What a line that must be `want` expects, and of which part of it: None when it compares no output with a value.
    fn compared<'e>(&self, e: &'e Expr, want: bool) -> Option<(String, &'e Expr)> {
        let Expr::Op { op, args } = e else { return None };
        match op {
            Op::Eq | Op::Neq | Op::Lt | Op::Le | Op::Gt | Op::Ge => {
                let (seen, other, swapped) = self.sides(args)?;
                let op = if swapped { flipped(*op) } else { *op };
                let op = if want { op } else { negated(op) };
                // Not true is false.
                if let (Op::Neq, Value::Bool(b)) = (op, self.eval(other).ok()?) {
                    return Some(((!b).to_string(), seen));
                }
                Some((format!("{}{}", sign(op), value(&self.eval(other).ok()?)), seen))
            }
            Op::In if !self.given(&args[0]) && args[1..].iter().all(|a| self.given(a)) => {
                let all: Vec<String> = args[1..].iter().map(|a| self.eval(a).map(|v| value(&v))).collect::<Result<_, _>>().ok()?;
                Some((format!("{} {{{}}}", if want { "∈" } else { "∉" }, all.join(", ")), &args[0]))
            }
            Op::Iff => {
                let (seen, other, _) = self.sides(args)?;
                let want = (self.eval(other).ok()? == Value::Bool(true)) == want;
                Some(self.compared(seen, want).unwrap_or((want.to_string(), seen)))
            }
            Op::Implies if want && self.given(&args[0]) && self.eval(&args[0]) == Ok(Value::Bool(true)) => self.compared(&args[1], true),
            _ => None,
        }
    }

    fn judge(&self, requires: Option<&Expr>, ensures: &Expr, mut problem: Option<String>) -> Judged {
        if let Some(r) = requires {
            if problem.is_some() && excludes(requires, self.ctx.input, self.ctx.defs) {
                return Judged::none();
            }
            match holds(r, &self.ctx) {
                Ok(false) if problem.is_none() => return Judged::none(),
                Err(e) if problem.is_none() => problem = Some(e.to_string()),
                _ => {}
            }
        }
        let mut passed = problem.is_none();
        let mut lines = vec![];
        for c in conditions(ensures) {
            let (expected, seen) = self.compared(c, true).unwrap_or(("true".into(), c));
            let ok = problem.is_none() && holds(c, &self.ctx) == Ok(true);
            passed &= ok;
            lines.push(json!({ "line": expression(c, self.model), "expected": expected, "obtained": self.eval(seen).ok().map(|v| value(&v)), "passed": ok }));
        }
        Judged { applies: true, passed, lines, problem }
    }
}

/// The tests of a machine's proof: each row is a step, from every state the recorded steps lead to. A step taken from
/// several states shows the one that decides.
fn steps(m: &MachineModel, claim: &Claim, model: &J, rows: &[J]) -> Vec<J> {
    let at: HashMap<String, usize> = rows.iter().enumerate().map(|(i, r)| (canonical(r.at("input")), i)).collect();
    let mut found: Vec<Option<Judged>> = rows.iter().map(|_| None).collect();
    // What a step shows when it is taken from several states: a failure, or for a state to reach, that it got there.
    let reach = matches!(claim, Claim::Reach { .. });
    let says = |j: &Judged| (j.applies, j.passed == reach);
    let (initial, events) = (m.initial_state(), m.all_events());
    let (mut queue, mut seen) = (VecDeque::from([initial.clone()]), HashSet::from([lsl::json(&initial)]));
    while let Some(s) = queue.pop_front() {
        for e in &events {
            let Some(&i) = at.get(&canonical(&json!(m.step_input(&s, e)))) else { continue };
            let next = m.next(&s, e, &answer(&rows[i]));
            if let Ok(Some(n)) = &next {
                if seen.len() < STATES && seen.insert(lsl::json(n)) {
                    queue.push_back(n.clone());
                }
            }
            let j = step(m, claim, model, &s, e, next, s == initial);
            if found[i].as_ref().is_none_or(|old| says(&j) > says(old)) {
                found[i] = Some(j);
            }
        }
    }
    // ponytail: past STATES states, a step only random walks reach shows as one the rule asks nothing of.
    let mut all: Vec<Judged> = found.into_iter().map(|j| j.unwrap_or_else(Judged::none)).collect();
    // One step that reaches the state is enough: the others were never asked to.
    if reach && all.iter().any(|j| j.applies && j.passed) {
        all.iter_mut().filter(|j| !j.passed).for_each(|j| *j = Judged::none());
    }
    all.into_iter().zip(rows).map(|(j, r)| j.onto(r)).collect()
}

fn step(m: &MachineModel, claim: &Claim, model: &J, s: &Env, e: &MachineEvent, next: Result<Option<Env>, String>, first: bool) -> Judged {
    let (defs, none) = (Defs::new(), Env::new());
    let on = |state: &Env, x: &Expr, problem| Look { ctx: Ctx { input: state, output: &none, defs: &defs }, state: true, model }.judge(None, x, problem);
    match claim {
        Claim::Step { requires, ensures } => {
            let input = m.step_input(s, e);
            let (output, problem) = match next {
                Ok(None) => return Judged::none(),
                Ok(Some(n)) => (m.step_output(&n, e.actor), None),
                Err(why) => (Env::new(), Some(why)),
            };
            Look { ctx: Ctx { input: &input, output: &output, defs: &defs }, state: false, model }.judge(requires.as_ref(), ensures, problem)
        }
        // The state after the step; the initial one belongs to the steps that leave it.
        Claim::Invariant { holds: x } | Claim::Reach { condition: x } => {
            let before = first.then(|| on(s, x, None));
            if let Some(j) = before.filter(|j| j.passed == matches!(claim, Claim::Reach { .. })) {
                return j;
            }
            match next {
                Ok(None) => Judged::none(),
                Ok(Some(n)) => on(&n, x, None),
                Err(why) => on(&none, x, Some(why)),
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn shown(ensures: J, output: J) -> (String, J, bool) {
        let model = json!({ "name": "t", "inputs": { "when": { "type": "bool" } }, "outputs": { "n": { "type": "int", "min": 0, "max": 9 } } });
        let t = results(&json!({ "slug": "p", "check": { "kind": "clause", "ensures": ensures } }), &model, &[json!({ "input": { "when": false }, "output": output })]).unwrap();
        let l = &t[0]["lines"][0];
        (l.s("expected").into(), l["obtained"].clone(), t[0].filled("passed"))
    }

    #[test]
    fn a_line_says_what_it_expects() {
        let n = json!({ "var": "out.n" });
        let is = |x: u8| json!({ "op": "eq", "args": [n, { "const": x }] });
        let when = json!({ "var": "in.when" });
        assert_eq!(shown(is(2), json!({ "n": 3 })), ("2".into(), json!("3"), false));
        assert_eq!(shown(json!({ "op": "iff", "args": [is(2), when] }), json!({ "n": 3 })), ("≠ 2".into(), json!("3"), true));
        // The value may come first, and an output may come inside an operation.
        assert_eq!(shown(json!({ "op": "lt", "args": [{ "const": 2 }, n] }), json!({ "n": 3 })), ("> 2".into(), json!("3"), true));
        assert_eq!(shown(json!({ "op": "in", "args": [n, { "const": 1 }, { "const": 2 }] }), json!({ "n": 3 })), ("∈ {1, 2}".into(), json!("3"), false));
        assert_eq!(shown(json!({ "op": "implies", "args": [when, is(2)] }), json!({ "n": 3 })), ("true".into(), json!("true"), true));
        // Outside its domain, a test fails whatever its lines say.
        assert_eq!(shown(json!({ "op": "gt", "args": [n, { "const": 2 }] }), json!({ "n": 12 })), ("> 2".into(), json!("12"), false));
    }

    #[test]
    fn a_machine_shows_the_state_where_it_fails() {
        // Two actors, each with a variable of its own: a step sees one of them, the invariant both.
        let model = json!({ "kind": "machine", "name": "m", "actors": 2, "state": {}, "local": { "in": { "type": "bool" } }, "initial": { "in": false }, "events": { "enter": {} } });
        let rows = [json!({ "input": { "in": false, "actor": 1, "event": "enter" }, "output": { "in": true } }), json!({ "input": { "in": false, "actor": 2, "event": "enter" }, "output": { "in": true } })];
        let both = json!({ "op": "and", "args": [{ "var": "in.in_1" }, { "var": "in.in_2" }] });
        let of = |clause: &str, e: J| results(&json!({ "slug": "p", "check": { "kind": "machine", "clause": clause, "ensures": e } }), &model, &rows).unwrap();
        assert!(of("invariant", json!({ "op": "not", "args": [both] })).iter().all(|t| !t.filled("passed")));
        let reach = of("reach", json!({ "op": "not", "args": [{ "var": "in.in_1" }] }));
        assert!(reach.iter().all(|t| t.filled("passed")) && reach.iter().any(|t| t.filled("applies")));
    }
}
