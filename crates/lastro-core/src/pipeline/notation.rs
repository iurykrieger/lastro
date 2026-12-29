//! The readable notation: a deterministic view of one proof for people, generated from LSL and never parsed back. LSL
//! stays the only format the engine reads, proves, hashes and stores.
//!
//! ```text
//! proof P-above.F-next-id on next_feature_id
//! ensures
//!   -- "above every existing and reserved number"
//!   output.next > input.a
//!   and output.next > input.b
//! ```

use crate::js::{self, canonical, Get, J};
use crate::lsl::{Expr, Op, Value};
use crate::pipeline::Fail;

/// How tight an operator holds its operands, in halves so that an operand can sit between two levels.
fn precedence(op: Op) -> u8 {
    use Op::*;
    match op {
        Ite => 0,
        Implies | Iff => 2,
        Or => 4,
        And => 6,
        Not => 8,
        Eq | Neq | Lt | Le | Gt | Ge | In | StartsWith | EndsWith | Contains => 10,
        Add | Sub | Concat => 12,
        Mul | Div | Mod => 14,
        Length | Substring | Item => 18,
    }
}

fn word(op: Op) -> &'static str {
    use Op::*;
    match op {
        Implies => "implies",
        Iff => "exactly when",
        Or => "or",
        And => "and",
        Eq => "=",
        Neq => "!=",
        Lt => "<",
        Le => "<=",
        Gt => ">",
        Ge => ">=",
        Add => "+",
        Sub => "-",
        Mul => "*",
        Div => "div",
        Mod => "mod",
        Concat => "++",
        StartsWith => "starts with",
        EndsWith => "ends with",
        Contains => "contains",
        _ => "",
    }
}

fn associative(op: Op) -> bool {
    matches!(op, Op::And | Op::Or | Op::Add | Op::Mul | Op::Concat)
}

fn text(s: &str) -> String {
    format!("\"{}\"", s.replace('\\', "\\\\").replace('"', "\\\""))
}

/// A constant: texts quoted, numbers and booleans as written.
pub fn value(v: &Value) -> String {
    match v {
        Value::Str(s) => text(s),
        Value::Num(n) => js::number(*n),
        Value::Bool(b) => b.to_string(),
        Value::List(l) => format!("[{}]", l.iter().map(value).collect::<Vec<_>>().join(", ")),
        Value::Other(_) => "null".into(),
    }
}

/// An input or output by its label, when the model gives one, else by its name.
pub fn variable(name: &str, model: &J) -> String {
    let (ns, table, rest) = if let Some(r) = name.strip_prefix("in.") {
        ("input", "inputs", r)
    } else if let Some(r) = name.strip_prefix("out.") {
        ("output", "outputs", r)
    } else {
        return name.into();
    };
    match model.at(table).at(rest).s("label") {
        "" => format!("{ns}.{rest}"),
        label => format!("{ns} {}", text(label)),
    }
}

/// One expression on one line.
pub fn expression(e: &Expr, model: &J) -> String {
    inside(e, model, 0, None)
}

fn inside(e: &Expr, model: &J, parent: u8, within: Option<Op>) -> String {
    let line = bare(e, model);
    let wrap = match e {
        Expr::Op { op, .. } => {
            let p = precedence(*op);
            parent > 0 && (p < parent || (p == parent && !(within == Some(*op) && associative(*op))) || *op == Op::Ite || (*op == Op::And && within == Some(Op::Or)))
        }
        Expr::Forall { .. } | Expr::Exists { .. } => parent > 0,
        _ => false,
    };
    if wrap { format!("({line})") } else { line }
}

fn bare(e: &Expr, model: &J) -> String {
    let all = |l: &[Expr]| l.iter().map(|x| expression(x, model)).collect::<Vec<_>>().join(", ");
    match e {
        Expr::Const { value: v } => value(v),
        Expr::Var { var } => variable(var, model),
        Expr::Call { call, args } => format!("{call}({})", all(args)),
        Expr::Forall { forall, list, body } => format!("every {forall} in {} has {}", inside(list, model, 1, None), expression(body, model)),
        Expr::Exists { exists, list, body } => format!("some {exists} in {} has {}", inside(list, model, 1, None), expression(body, model)),
        Expr::Op { op, args: a } => {
            let p = precedence(*op);
            match op {
                Op::Not => format!("not {}", inside(&a[0], model, p, Some(*op))),
                Op::Ite => format!("if {} then {} else {}", expression(&a[0], model), expression(&a[1], model), expression(&a[2], model)),
                Op::In => format!("{} is one of {{{}}}", inside(&a[0], model, p + 1, Some(*op)), all(&a[1..])),
                Op::Length | Op::Substring => format!("{}({})", op.name(), all(a)),
                Op::Item => format!("{}[{}]", inside(&a[0], model, p, None), expression(&a[1], model)),
                // Comparisons and implications do not chain, so their operands sit one level tighter.
                _ => {
                    let tight = if associative(*op) { p } else { p + 1 };
                    let first = if matches!(op, Op::Sub | Op::Div | Op::Mod) { p - 1 } else { tight };
                    a.iter().enumerate().map(|(i, x)| inside(x, model, if i == 0 { first } else { tight }, Some(*op))).collect::<Vec<_>>().join(&format!(" {} ", word(*op)))
                }
            }
        }
    }
}

/// The condition lines of one block: each top-level `and` on its own line.
pub fn conditions(e: &Expr) -> Vec<&Expr> {
    match e {
        Expr::Op { op: Op::And, args } => args.iter().collect(),
        e => vec![e],
    }
}

pub fn parse(e: &J) -> Fail<Expr> {
    serde_json::from_value(e.clone()).map_err(|_| format!("not an LSL expression: {}", canonical(e)))
}

/// How many condition lines a proof has: the number of quotes its `because` holds.
pub fn condition_count(check: &J) -> usize {
    let count = |k: &str| parse(check.at(k)).map_or(0, |e| conditions(&e).len());
    match check.s("kind") {
        "scenario" => 1,
        "driven" => check.list("steps").len(),
        "property" => count("invariant"),
        _ => (if check.has("requires") { count("requires") } else { 0 }) + count("ensures"),
    }
}

pub fn any(v: &J) -> String {
    match v {
        J::Array(_) | J::Object(_) => canonical(v),
        J::Number(n) => js::number(n.as_f64().unwrap_or(0.0)),
        J::String(s) => text(s),
        v => v.to_string(),
    }
}

/// Fields of a driven step's input or expectation, sorted by name ("nothing" when it has none).
pub fn fields(o: &J) -> String {
    let keys = o.sorted_keys();
    if keys.is_empty() {
        return "nothing".into();
    }
    keys.iter().map(|k| format!("{k} = {}", any(o.at(k)))).collect::<Vec<_>>().join(", ")
}

/// A scenario on one line: its input, then its expectation.
pub fn scenario_line(input: &J, expect: &Expr, model: &J) -> String {
    let given: Vec<String> = input.sorted_keys().iter().map(|k| format!("{} = {}", variable(&format!("in.{k}"), model), any(input.at(k)))).collect();
    format!("given {} expect {}", given.join(", "), expression(expect, model))
}

#[derive(Default)]
struct Page<'a> {
    out: Vec<String>,
    lines: Vec<J>,
    quotes: Vec<&'a str>,
    n: usize,
}

impl Page<'_> {
    fn condition(&mut self, line: String) {
        let quote = self.quotes.get(self.n).copied().filter(|q| !js::trim(q).is_empty());
        self.n += 1;
        if let Some(q) = quote {
            self.out.push(format!("  -- \"{}\"", js::flat(q)));
        }
        self.out.push(line);
        if let Some(q) = quote {
            self.lines.push(js::json!({ "line": self.out.len(), "quote": q }));
        }
    }

    /// With several conditions each one is an operand of the block's `and`, so the ones that could be misread are
    /// parenthesized. A single one needs no parentheses.
    fn block(&mut self, head: &str, e: &J, model: &J) -> Fail<()> {
        self.out.push(head.into());
        let e = parse(e)?;
        let all = conditions(&e);
        for (i, c) in all.iter().enumerate() {
            let line = if all.len() > 1 { inside(c, model, precedence(Op::And), Some(Op::And)) } else { expression(c, model) };
            self.condition(format!("  {}{line}", if i == 0 { "" } else { "and " }));
        }
        Ok(())
    }
}

/// One proof in the readable notation: `{text, lines}`, each line (from 1) with the quote it comes from.
pub fn render(proof: &J, model: &J) -> Fail<J> {
    let c = proof.at("check");
    let mut p = Page { out: vec![format!("proof {} on {}", proof.s("id"), proof.s("model"))], quotes: proof.list("because").iter().map(|q| q.as_str().unwrap_or("")).collect(), ..Page::default() };
    let surface = format!("on {} {}", c.at("surface").s("kind"), text(c.at("surface").s("locator")));
    match c.s("kind") {
        "clause" => {
            if c.has("requires") {
                p.block("when", c.at("requires"), model)?;
            }
            p.block("ensures", c.at("ensures"), model)?;
        }
        // An invariant holds in every reachable state, a step relates a state (input.*) to the next one (output.*), a
        // reach names a state some interleaving gets to.
        "machine" => match c.s("clause") {
            "invariant" => p.block("always", c.at("ensures"), model)?,
            "reach" => p.block("reachable", c.at("ensures"), model)?,
            _ => {
                if c.has("requires") {
                    p.block("when", c.at("requires"), model)?;
                }
                p.block("after each step", c.at("ensures"), model)?;
            }
        },
        "driven" => {
            p.out.push(surface);
            if c.filled("tolerance") {
                p.out.push(format!("within {} of the reference screen", any(c.at("tolerance"))));
            }
            p.out.push("steps".into());
            for (i, s) in c.list("steps").iter().enumerate() {
                p.condition(format!("  {}. given {} expect {}", i + 1, fields(s.at("input")), fields(s.at("expect"))));
            }
        }
        "property" => {
            p.out.extend([surface, "actions".into()]);
            p.out.extend(c.list("actions").iter().map(|a| format!("  {}", canonical(a))));
            p.block("always", c.at("invariant"), model)?;
        }
        _ => {
            let quote = p.quotes.first().copied().filter(|q| !js::trim(q).is_empty());
            if let Some(q) = quote {
                p.out.push(format!("-- \"{}\"", js::flat(q)));
            }
            p.out.push("given".into());
            if let Some(q) = quote {
                p.lines.push(js::json!({ "line": p.out.len(), "quote": q }));
            }
            let input = c.at("input");
            p.out.extend(input.sorted_keys().iter().map(|k| format!("  {} = {}", variable(&format!("in.{k}"), model), any(input.at(k)))));
            p.out.extend(["expect".into(), format!("  {}", expression(&parse(c.at("expect"))?, model))]);
        }
    }
    Ok(js::json!({ "text": p.out.join("\n"), "lines": p.lines }))
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::js::json;

    #[test]
    fn the_new_constructs_read_as_words() {
        let show = |e: J| expression(&parse(&e).unwrap(), &J::Null);
        assert_eq!(
            show(json!({"forall": "n", "in": {"var": "in.items"}, "body": {"op": "gt", "args": [{"op": "mod", "args": [{"var": "n"}, {"const": 2}]}, {"const": 0}]}})),
            "every n in input.items has n mod 2 > 0"
        );
        assert_eq!(
            show(json!({"op": "or", "args": [{"exists": "n", "in": {"const": [1, 2]}, "body": {"var": "in.b"}}, {"op": "startsWith", "args": [{"op": "item", "args": [{"var": "in.l"}, {"const": 0}]}, {"op": "concat", "args": [{"const": "a"}, {"var": "in.t"}]}]}]})),
            "(some n in [1, 2] has input.b) or input.l[0] starts with \"a\" ++ input.t"
        );
        assert_eq!(show(json!({"op": "div", "args": [{"op": "div", "args": [{"var": "in.a"}, {"const": 2}]}, {"op": "mul", "args": [{"const": 2}, {"const": 1.5}]}]})), "input.a div 2 div (2 * 1.5)");
    }
}
