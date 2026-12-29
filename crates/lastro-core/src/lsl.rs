//! LSL (Lastro Spec Language): a JSON expression AST, the only language proofs are written in.
//!
//! Variables are namespaced `in.<field>` / `out.<field>`; inside a def body,
//! parameters are referenced by bare name.

use crate::domain::Table;
use serde::{Deserialize, Serialize, Serializer};
use std::collections::BTreeMap;
use std::fmt;

/// A runtime value. Numbers are f64 to match JSON / JavaScript semantics.
#[derive(Debug, Clone, PartialEq, Deserialize)]
#[serde(untagged)]
pub enum Value {
    Bool(bool),
    Num(f64),
    Str(String),
    List(Vec<Value>),
    /// Anything else the code returned (null, an object): never inside a domain, only reported.
    Other(serde_json::Value),
}

/// Whole numbers are written without a fraction (`2`, not `2.0`), as every SDK writes them.
impl Serialize for Value {
    fn serialize<S: Serializer>(&self, s: S) -> Result<S::Ok, S::Error> {
        match self {
            Value::Bool(b) => s.serialize_bool(*b),
            Value::Num(n) if n.fract() == 0.0 && n.abs() < 9_007_199_254_740_992.0 => s.serialize_i64(*n as i64),
            Value::Num(n) => s.serialize_f64(*n),
            Value::Str(x) => s.serialize_str(x),
            Value::List(items) => items.serialize(s),
            Value::Other(v) => sorted(v).serialize(s),
        }
    }
}

fn sorted(v: &serde_json::Value) -> serde_json::Value {
    match v {
        serde_json::Value::Object(o) => o.iter().collect::<BTreeMap<_, _>>().into_iter().map(|(k, x)| (k.clone(), sorted(x))).collect(),
        serde_json::Value::Array(l) => l.iter().map(sorted).collect(),
        v => v.clone(),
    }
}

impl fmt::Display for Value {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        write!(f, "{}", json(self))
    }
}

pub type Env = BTreeMap<String, Value>;

/// Canonical JSON: sorted keys, no spaces.
pub fn json<T: Serialize + ?Sized>(v: &T) -> String {
    serde_json::to_string(v).unwrap_or_default()
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum Op {
    And,
    Or,
    Not,
    Implies,
    Iff,
    Eq,
    Neq,
    Lt,
    Le,
    Gt,
    Ge,
    Add,
    Sub,
    Mul,
    Ite,
    In,
    /// Whole division: the rest is never negative, and dividing by zero is an error.
    Div,
    Mod,
    /// Of a text (in characters) or a list.
    Length,
    /// Of texts, or of lists.
    Concat,
    /// (text, start, length): what lies inside the text, "" when nothing does.
    Substring,
    StartsWith,
    EndsWith,
    /// A text inside a text, or an item inside a list.
    Contains,
    /// (list, position), from 0; a position outside the list is an error.
    Item,
}

impl Op {
    pub fn name(self) -> String {
        json(&self).trim_matches('"').to_string()
    }

    fn arity(self) -> (usize, usize) {
        use Op::*;
        match self {
            And | Or => (1, usize::MAX),
            Add | Mul | In | Concat => (2, usize::MAX),
            Not | Length => (1, 1),
            Ite | Substring => (3, 3),
            _ => (2, 2),
        }
    }
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(untagged)]
pub enum Expr {
    Var {
        var: String,
    },
    Const {
        #[serde(rename = "const")]
        value: Value,
    },
    Op {
        op: Op,
        args: Vec<Expr>,
    },
    Call {
        call: String,
        args: Vec<Expr>,
    },
    /// `{forall: "x", in: list, body}`: the body holds for every item, which it reads as the bare name.
    Forall {
        forall: String,
        #[serde(rename = "in")]
        list: Box<Expr>,
        body: Box<Expr>,
    },
    Exists {
        exists: String,
        #[serde(rename = "in")]
        list: Box<Expr>,
        body: Box<Expr>,
    },
}

impl Expr {
    /// (whether it is a forall, the item's name, the list, the body).
    pub fn quantifier(&self) -> Option<(bool, &str, &Expr, &Expr)> {
        match self {
            Expr::Forall { forall, list, body } => Some((true, forall, list, body)),
            Expr::Exists { exists, list, body } => Some((false, exists, list, body)),
            _ => None,
        }
    }

    pub fn children(&self) -> Vec<&Expr> {
        match self {
            Expr::Var { .. } | Expr::Const { .. } => vec![],
            Expr::Op { args, .. } | Expr::Call { args, .. } => args.iter().collect(),
            Expr::Forall { list, body, .. } | Expr::Exists { list, body, .. } => vec![list, body],
        }
    }
}

pub fn op(op: Op, args: Vec<Expr>) -> Expr {
    Expr::Op { op, args }
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct Def {
    pub params: Vec<String>,
    pub body: Expr,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub description: Option<String>,
}

pub type Defs = BTreeMap<String, Def>;

#[derive(Debug, Clone, PartialEq)]
pub struct LslError(pub String);

impl fmt::Display for LslError {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        write!(f, "LSL: {}", self.0)
    }
}

impl std::error::Error for LslError {}

pub struct Ctx<'a> {
    pub input: &'a Env,
    pub output: &'a Env,
    pub defs: &'a Defs,
}

fn err<T>(msg: impl Into<String>) -> Result<T, LslError> {
    Err(LslError(msg.into()))
}

fn as_bool(v: Value) -> Result<bool, LslError> {
    match v {
        Value::Bool(b) => Ok(b),
        other => err(format!("expected boolean, got {other}")),
    }
}

fn as_num(v: Value) -> Result<f64, LslError> {
    match v {
        Value::Num(n) => Ok(n),
        other => err(format!("expected number, got {other}")),
    }
}

/// Levels of nesting that evaluation follows in one expression, and calls inside calls.
pub const MAX_DEPTH: usize = 64;

/// A number as the decimal it prints as: its digits and how many of them come after the point.
fn decimal(n: f64) -> Option<(i128, u32)> {
    let text = n.to_string();
    let (whole, places) = text.split_once('.').unwrap_or((&text, ""));
    Some((format!("{whole}{places}").parse().ok()?, places.len() as u32))
}

/// Exact arithmetic: whole numbers as before, decimals digit by digit (0.1 + 0.2 is 0.3). A result a number cannot
/// hold exactly is an error, never rounded.
fn arithmetic(op: Op, a: f64, b: f64) -> Result<f64, LslError> {
    let plain = match op {
        Op::Add => a + b,
        Op::Sub => a - b,
        _ => a * b,
    };
    if a.fract() == 0.0 && b.fract() == 0.0 {
        return Ok(plain);
    }
    let exact = || {
        let ((x, p), (y, q)) = (decimal(a)?, decimal(b)?);
        let places = p.max(q);
        let scaled = |n: i128, from: u32| n.checked_mul(10i128.checked_pow(places - from)?);
        let (mut digits, mut places) = match op {
            Op::Add => (scaled(x, p)?.checked_add(scaled(y, q)?)?, places),
            Op::Sub => (scaled(x, p)?.checked_sub(scaled(y, q)?)?, places),
            _ => (x.checked_mul(y)?, p + q),
        };
        while places > 0 && digits % 10 == 0 {
            digits /= 10;
            places -= 1;
        }
        let n: f64 = format!("{digits}e-{places}").parse().ok()?;
        (decimal(n)? == (digits, places)).then_some(n)
    };
    exact().ok_or_else(|| LslError(format!("the result of {a} and {b} has more digits than a number holds exactly")))
}

fn as_int(v: Value) -> Result<i128, LslError> {
    let n = as_num(v)?;
    if n.fract() == 0.0 {
        Ok(n as i128)
    } else {
        err(format!("expected an integer, got {n}"))
    }
}

fn as_text(v: Value) -> Result<String, LslError> {
    match v {
        Value::Str(s) => Ok(s),
        v => err(format!("expected text, got {v}")),
    }
}

fn as_list(v: Value) -> Result<Vec<Value>, LslError> {
    match v {
        Value::List(l) => Ok(l),
        v => err(format!("expected a list, got {v}")),
    }
}

pub fn eval(e: &Expr, ctx: &Ctx, locals: &Env) -> Result<Value, LslError> {
    level(e, ctx, locals, 0, 0)
}

/// `depth` levels into the expression of a def called through `calls` others.
fn level(e: &Expr, ctx: &Ctx, locals: &Env, depth: usize, calls: usize) -> Result<Value, LslError> {
    if depth > MAX_DEPTH || calls > MAX_DEPTH {
        return err("max recursion depth exceeded (recursive def?)");
    }
    match e {
        Expr::Const { value } => Ok(value.clone()),
        Expr::Var { var } => lookup(var, ctx, locals),
        Expr::Call { call, args } => {
            let def = ctx.defs.get(call).ok_or_else(|| LslError(format!("unknown def '{call}'")))?;
            if def.params.len() != args.len() {
                return err(format!("def '{call}' expects {} args, got {}", def.params.len(), args.len()));
            }
            let mut bound = Env::new();
            for (p, a) in def.params.iter().zip(args) {
                bound.insert(p.clone(), level(a, ctx, locals, depth + 1, calls)?);
            }
            level(&def.body, ctx, &bound, 0, calls + 1)
        }
        Expr::Op { op, args } => {
            let (min, max) = op.arity();
            if args.len() < min || args.len() > max {
                return err(format!("op '{}' with {} args", op.name(), args.len()));
            }
            let ev = |x: &Expr| level(x, ctx, locals, depth + 1, calls);
            Ok(match op {
                Op::And => {
                    for a in args {
                        if !as_bool(ev(a)?)? {
                            return Ok(Value::Bool(false));
                        }
                    }
                    Value::Bool(true)
                }
                Op::Or => {
                    for a in args {
                        if as_bool(ev(a)?)? {
                            return Ok(Value::Bool(true));
                        }
                    }
                    Value::Bool(false)
                }
                Op::Not => Value::Bool(!as_bool(ev(&args[0])?)?),
                Op::Implies => Value::Bool(!as_bool(ev(&args[0])?)? || as_bool(ev(&args[1])?)?),
                Op::Iff => Value::Bool(as_bool(ev(&args[0])?)? == as_bool(ev(&args[1])?)?),
                Op::Eq => Value::Bool(ev(&args[0])? == ev(&args[1])?),
                Op::Neq => Value::Bool(ev(&args[0])? != ev(&args[1])?),
                Op::Lt => Value::Bool(as_num(ev(&args[0])?)? < as_num(ev(&args[1])?)?),
                Op::Le => Value::Bool(as_num(ev(&args[0])?)? <= as_num(ev(&args[1])?)?),
                Op::Gt => Value::Bool(as_num(ev(&args[0])?)? > as_num(ev(&args[1])?)?),
                Op::Ge => Value::Bool(as_num(ev(&args[0])?)? >= as_num(ev(&args[1])?)?),
                Op::Add | Op::Mul | Op::Sub => {
                    let mut total = as_num(ev(&args[0])?)?;
                    for a in &args[1..] {
                        total = arithmetic(*op, total, as_num(ev(a)?)?)?;
                    }
                    Value::Num(total)
                }
                Op::Div | Op::Mod => {
                    let (a, b) = (as_int(ev(&args[0])?)?, as_int(ev(&args[1])?)?);
                    if b == 0 {
                        return err("division by zero");
                    }
                    Value::Num(if *op == Op::Div { a.div_euclid(b) } else { a.rem_euclid(b) } as f64)
                }
                Op::Length => Value::Num(match ev(&args[0])? {
                    Value::Str(s) => s.chars().count(),
                    v => as_list(v)?.len(),
                } as f64),
                Op::Concat => {
                    let mut total = ev(&args[0])?;
                    for a in &args[1..] {
                        match &mut total {
                            Value::Str(s) => s.push_str(&as_text(ev(a)?)?),
                            Value::List(l) => l.extend(as_list(ev(a)?)?),
                            v => return err(format!("expected text or a list, got {v}")),
                        }
                    }
                    total
                }
                Op::Substring => {
                    let (s, from, n) = (as_text(ev(&args[0])?)?, as_int(ev(&args[1])?)?, as_int(ev(&args[2])?)?);
                    Value::Str(if from < 0 || n <= 0 { String::new() } else { s.chars().skip(from as usize).take(n as usize).collect() })
                }
                Op::StartsWith => Value::Bool(as_text(ev(&args[0])?)?.starts_with(&as_text(ev(&args[1])?)?)),
                Op::EndsWith => Value::Bool(as_text(ev(&args[0])?)?.ends_with(&as_text(ev(&args[1])?)?)),
                Op::Contains => match ev(&args[0])? {
                    Value::Str(s) => Value::Bool(s.contains(&as_text(ev(&args[1])?)?)),
                    v => Value::Bool(as_list(v)?.contains(&ev(&args[1])?)),
                },
                Op::Item => {
                    let (l, i) = (as_list(ev(&args[0])?)?, as_int(ev(&args[1])?)?);
                    let item = usize::try_from(i).ok().and_then(|i| l.get(i).cloned());
                    item.ok_or_else(|| LslError(format!("position {i} is outside a list of {}", l.len())))?
                }
                Op::Ite => {
                    if as_bool(ev(&args[0])?)? {
                        ev(&args[1])?
                    } else {
                        ev(&args[2])?
                    }
                }
                Op::In => {
                    let v = ev(&args[0])?;
                    let mut found = false;
                    for a in &args[1..] {
                        if ev(a)? == v {
                            found = true;
                            break;
                        }
                    }
                    Value::Bool(found)
                }
            })
        }
        Expr::Forall { .. } | Expr::Exists { .. } => {
            let (all, name, list, body) = e.quantifier().expect("a quantifier");
            let mut locals = locals.clone();
            for item in as_list(level(list, ctx, &locals, depth + 1, calls)?)? {
                locals.insert(name.into(), item);
                if as_bool(level(body, ctx, &locals, depth + 1, calls)?)? != all {
                    return Ok(Value::Bool(!all));
                }
            }
            Ok(Value::Bool(all))
        }
    }
}

pub fn holds(e: &Expr, ctx: &Ctx) -> Result<bool, LslError> {
    as_bool(eval(e, ctx, &Env::new())?)
}

fn lookup(name: &str, ctx: &Ctx, locals: &Env) -> Result<Value, LslError> {
    if let Some(v) = locals.get(name) {
        return Ok(v.clone());
    }
    let (ns, field) = name.split_once('.').ok_or_else(|| LslError(format!("unbound variable '{name}'")))?;
    let src = match ns {
        "in" => ctx.input,
        "out" => ctx.output,
        _ => return err(format!("unbound variable '{name}'")),
    };
    src.get(field).cloned().ok_or_else(|| LslError(format!("unbound variable '{name}'")))
}

/// The problems of an expression against the variables it may use; empty when it is well formed.
pub fn validate(e: &Expr, inputs: &Table, outputs: &Table, defs: &Defs, path: &str) -> Vec<String> {
    validate_in(e, inputs, outputs, defs, path, &[])
}

/// The same, inside a def (its params) or a quantifier (its item): the bare names `locals` are known too.
pub fn validate_in(e: &Expr, inputs: &Table, outputs: &Table, defs: &Defs, path: &str, locals: &[&str]) -> Vec<String> {
    let mut errs = vec![];
    if let Some((_, name, list, body)) = e.quantifier() {
        if name.is_empty() || name.contains('.') {
            errs.push(format!("{path}: '{name}' cannot name an item"));
        }
        errs.extend(validate_in(list, inputs, outputs, defs, &format!("{path}.in"), locals));
        errs.extend(validate_in(body, inputs, outputs, defs, &format!("{path}.body"), &[locals, &[name]].concat()));
        return errs;
    }
    let args = match e {
        Expr::Const { value: Value::Other(_) } => return vec![format!("{path}: bad const")],
        Expr::Const { .. } => return errs,
        Expr::Var { var } => {
            let known = locals.contains(&var.as_str()) || var.strip_prefix("in.").is_some_and(|k| inputs.contains_key(k)) || var.strip_prefix("out.").is_some_and(|k| outputs.contains_key(k));
            if !known {
                errs.push(format!("{path}: unknown variable '{var}' (use in.<input> or out.<output>)"));
            }
            return errs;
        }
        Expr::Call { call, args } => {
            match defs.get(call) {
                None => errs.push(format!("{path}: unknown def '{call}'")),
                Some(d) if d.params.len() != args.len() => errs.push(format!("{path}: def '{call}' arity mismatch")),
                _ => {}
            }
            args
        }
        Expr::Op { op, args } => {
            let (min, max) = op.arity();
            if args.len() < min || args.len() > max {
                errs.push(format!("{path}: op '{}' arity {}", op.name(), args.len()));
            }
            args
        }
        Expr::Forall { .. } | Expr::Exists { .. } => return errs,
    };
    for (i, a) in args.iter().enumerate() {
        errs.extend(validate_in(a, inputs, outputs, defs, &format!("{path}.args[{i}]"), locals));
    }
    errs
}

/// The problems of an expression as it came, before it is known to be one.
pub fn problems(e: &serde_json::Value, inputs: &Table, outputs: &Table, defs: &Defs, path: &str) -> Vec<String> {
    match serde_json::from_value::<Expr>(e.clone()) {
        Ok(x) => validate(&x, inputs, outputs, defs, path),
        Err(_) => malformed(e, path),
    }
}

fn malformed(e: &serde_json::Value, path: &str) -> Vec<String> {
    let Some(o) = e.as_object() else { return vec![format!("{path}: not an object")] };
    let args = |need: bool| match o.get("args").and_then(|a| a.as_array()) {
        Some(l) => l.iter().enumerate().flat_map(|(i, x)| if serde_json::from_value::<Expr>(x.clone()).is_ok() { vec![] } else { malformed(x, &format!("{path}.args[{i}]")) }).collect(),
        None if need => vec![format!("{path}: missing args")],
        None => vec![],
    };
    if o.contains_key("const") {
        vec![format!("{path}: bad const")]
    } else if let Some(op) = o.get("op") {
        if serde_json::from_value::<Op>(op.clone()).is_err() {
            vec![format!("{path}: unknown op '{}'", op.as_str().unwrap_or_default())]
        } else {
            args(true)
        }
    } else if o.contains_key("call") {
        args(true)
    } else if o.contains_key("forall") || o.contains_key("exists") {
        ["in", "body"].iter().flat_map(|k| match o.get(*k) {
            Some(x) if serde_json::from_value::<Expr>(x.clone()).is_ok() => vec![],
            Some(x) => malformed(x, &format!("{path}.{k}")),
            None => vec![format!("{path}: missing {k}")],
        }).collect()
    } else {
        vec![format!("{path}: expected one of var, const, op, call, forall or exists")]
    }
}

/// Every expression inside `e`, itself first, and the bodies of the defs it calls, each def once.
pub fn walk<'a>(e: &'a Expr, defs: &'a Defs) -> Vec<&'a Expr> {
    let (mut all, mut open, mut called) = (vec![], vec![e], vec![]);
    while let Some(e) = open.pop() {
        all.push(e);
        open.extend(e.children());
        if let Expr::Call { call, .. } = e {
            if !called.contains(&call) {
                called.push(call);
                open.extend(defs.get(call).map(|d| &d.body));
            }
        }
    }
    all
}

/// Whether the expression reads an output, itself or through a def.
pub fn reads_outputs(e: &Expr, defs: &Defs) -> bool {
    walk(e, defs).iter().any(|x| matches!(x, Expr::Var { var } if var.starts_with("out.")))
}

/// Whether a def calls itself, directly or through others.
pub fn is_recursive(name: &str, defs: &Defs) -> bool {
    defs.get(name).is_some_and(|d| walk(&d.body, defs).iter().any(|x| matches!(x, Expr::Call { call, .. } if call == name)))
}

/// What an expression's value is, for the languages that need to know.
#[derive(Debug, Clone, PartialEq)]
pub enum Type {
    Bool,
    Int,
    Decimal,
    Text,
    List(Box<Type>),
}

pub fn type_of_value(v: &Value) -> Option<Type> {
    match v {
        Value::Bool(_) => Some(Type::Bool),
        Value::Num(n) => Some(if n.fract() == 0.0 { Type::Int } else { Type::Decimal }),
        Value::Str(_) => Some(Type::Text),
        Value::List(l) => common(l.iter().map(type_of_value)).map(|t| Type::List(Box::new(t))),
        Value::Other(_) => None,
    }
}

/// The one type that holds them all: decimals hold integers. What has no known type (an empty list) is skipped.
pub fn common(types: impl IntoIterator<Item = Option<Type>>) -> Option<Type> {
    types.into_iter().flatten().reduce(|a, b| if a == Type::Int { b } else { a })
}

/// Whether the body of a def sees this name besides its params: the inputs and the outputs, never the names of its caller.
pub fn seen_in_defs(var: &str) -> bool {
    var.contains('.')
}

/// None: an unknown variable, or a type only its surroundings tell (an empty list, a def that only calls itself).
pub fn type_of(e: &Expr, var: &dyn Fn(&str) -> Option<Type>, defs: &Defs) -> Option<Type> {
    typed(e, var, defs, &[])
}

fn typed(e: &Expr, var: &dyn Fn(&str) -> Option<Type>, defs: &Defs, inside: &[&str]) -> Option<Type> {
    let go = |x: &Expr| typed(x, var, defs, inside);
    match e {
        Expr::Const { value } => type_of_value(value),
        Expr::Var { var: v } => var(v),
        Expr::Call { call, args } => {
            let def = defs.get(call).filter(|_| !inside.contains(&call.as_str()))?;
            let types: Vec<Option<Type>> = args.iter().map(go).collect();
            let params = |v: &str| match def.params.iter().position(|p| p == v) {
                Some(i) => types.get(i).cloned().flatten(),
                None => var(v).filter(|_| seen_in_defs(v)),
            };
            typed(&def.body, &params, defs, &[inside, &[call]].concat())
        }
        Expr::Forall { .. } | Expr::Exists { .. } => Some(Type::Bool),
        Expr::Op { op, args } => match op {
            Op::Add | Op::Sub | Op::Mul | Op::Concat => common(args.iter().map(go)),
            Op::Ite => common(args[1..].iter().map(go)),
            Op::Div | Op::Mod | Op::Length => Some(Type::Int),
            Op::Substring => Some(Type::Text),
            Op::Item => match go(&args[0])? {
                Type::List(t) => Some(*t),
                _ => None,
            },
            _ => Some(Type::Bool),
        },
    }
}

/// When evaluating `e` cannot fail: no division by zero and no position outside a list. A solver gives such a term
/// some value, so what it proves counts only where this holds too. None: it never fails.
pub fn defined(e: &Expr, defs: &Defs) -> Option<Expr> {
    let and = |parts: Vec<Option<Expr>>| {
        let mut parts: Vec<Expr> = parts.into_iter().flatten().collect();
        if parts.len() > 1 { Some(op(Op::And, parts)) } else { parts.pop() }
    };
    let num = |n: f64| Expr::Const { value: Value::Num(n) };
    match e {
        Expr::Var { .. } | Expr::Const { .. } => None,
        Expr::Forall { forall: name, list, body } | Expr::Exists { exists: name, list, body } => {
            let inside = defined(body, defs).map(|d| Expr::Forall { forall: name.clone(), list: list.clone(), body: Box::new(d) });
            and(vec![defined(list, defs), inside])
        }
        // The defs of a recursive call are not followed: see `fails_inside`.
        Expr::Call { call, args } => {
            let mut parts: Vec<Option<Expr>> = args.iter().map(|a| defined(a, defs)).collect();
            if let Some(d) = defs.get(call).filter(|_| !is_recursive(call, defs)) {
                parts.push(defined(&d.body, defs).map(|x| substitute(&x, &|v| d.params.iter().position(|p| p == v).and_then(|i| args.get(i).cloned()))));
            }
            and(parts)
        }
        Expr::Op { op: Op::Ite, args } => {
            let (yes, no) = (defined(&args[1], defs), defined(&args[2], defs));
            let branch = (yes.is_some() || no.is_some()).then(|| {
                let or_true = |x: Option<Expr>| x.unwrap_or(Expr::Const { value: Value::Bool(true) });
                op(Op::Ite, vec![args[0].clone(), or_true(yes), or_true(no)])
            });
            and(vec![defined(&args[0], defs), branch])
        }
        // What comes later is only read when what came before did not decide.
        Expr::Op { op: o @ (Op::And | Op::Or | Op::Implies), args } => and(
            args.iter()
                .enumerate()
                .map(|(i, a)| {
                    let here = defined(a, defs)?;
                    if i == 0 {
                        return Some(here);
                    }
                    let before = args[..i].to_vec();
                    let all = |o: Op, mut x: Vec<Expr>| if x.len() == 1 { x.remove(0) } else { op(o, x) };
                    let reached = if *o == Op::Or { op(Op::Not, vec![all(Op::Or, before)]) } else { all(Op::And, before) };
                    Some(op(Op::Implies, vec![reached, here]))
                })
                .collect(),
        ),
        Expr::Op { op: o, args } => {
            let mut parts: Vec<Option<Expr>> = args.iter().map(|a| defined(a, defs)).collect();
            match o {
                Op::Div | Op::Mod if !matches!(&args[1], Expr::Const { value: Value::Num(n) } if *n != 0.0) => parts.push(Some(op(Op::Neq, vec![args[1].clone(), num(0.0)]))),
                Op::Item => {
                    parts.push(Some(op(Op::Ge, vec![args[1].clone(), num(0.0)])));
                    parts.push(Some(op(Op::Lt, vec![args[1].clone(), op(Op::Length, vec![args[0].clone()])])));
                }
                _ => {}
            }
            and(parts)
        }
    }
}

/// Whether a recursive def `e` calls divides or reads a position: whether that fails is not known from the outside.
pub fn fails_inside(e: &Expr, defs: &Defs) -> bool {
    walk(e, defs).iter().any(|x| matches!(x, Expr::Call { call, .. } if is_recursive(call, defs) && walk(&defs[call].body, defs).iter().any(|y| matches!(y, Expr::Op { op: Op::Div | Op::Mod | Op::Item, .. }))))
}

/// `e` with the variables `by` answers for replaced. `by` never sees the name of an item, and a replacement that uses the
/// same name keeps its meaning: the item takes another.
pub fn substitute(e: &Expr, by: &dyn Fn(&str) -> Option<Expr>) -> Expr {
    let go = |x: &Expr| substitute(x, by);
    match e {
        Expr::Var { var } => by(var).unwrap_or_else(|| e.clone()),
        Expr::Const { .. } => e.clone(),
        Expr::Op { op, args } => Expr::Op { op: *op, args: args.iter().map(go).collect() },
        Expr::Call { call, args } => Expr::Call { call: call.clone(), args: args.iter().map(go).collect() },
        Expr::Forall { forall: name, list, body } | Expr::Exists { exists: name, list, body } => {
            let names = |x: &Expr| walk(x, &Defs::new()).iter().filter_map(|y| if let Expr::Var { var } = y { Some(var.clone()) } else { None }).collect::<Vec<_>>();
            let used = names(body);
            let brought: Vec<String> = used.iter().filter(|v| *v != name).filter_map(|v| by(v)).flat_map(|x| names(&x)).collect();
            let mut item = name.clone();
            while brought.contains(&item) || (item != *name && used.contains(&item)) {
                item.push('_');
            }
            let body = Box::new(substitute(body, &|v| if v == name { (item != *name).then(|| Expr::Var { var: item.clone() }) } else { by(v) }));
            let list = Box::new(go(list));
            if matches!(e, Expr::Forall { .. }) {
                Expr::Forall { forall: item, list, body }
            } else {
                Expr::Exists { exists: item, list, body }
            }
        }
    }
}

/// The names of the constructs `e` uses that not every technology expresses, for the report.
pub fn constructs(e: &Expr, defs: &Defs) -> Vec<String> {
    let mut names: Vec<String> = walk(e, defs)
        .into_iter()
        .filter_map(|x| match x {
            Expr::Forall { .. } => Some("forall".to_string()),
            Expr::Exists { .. } => Some("exists".into()),
            Expr::Call { call, .. } => is_recursive(call, defs).then(|| format!("the recursive def {call}")),
            Expr::Const { value: Value::Num(n) } => (n.fract() != 0.0).then(|| "decimals".into()),
            Expr::Op { op, .. } => matches!(op, Op::Div | Op::Mod | Op::Length | Op::Concat | Op::Substring | Op::StartsWith | Op::EndsWith | Op::Contains | Op::Item).then(|| op.name()),
            _ => None,
        })
        .collect();
    names.sort();
    names.dedup();
    names
}

/// Human-readable rendering, identical to the SDKs' `show()`.
pub fn show(e: &Expr) -> String {
    match e {
        Expr::Const { value } => value.to_string(),
        Expr::Var { var } => var.clone(),
        Expr::Call { call, args } => format!("{call}({})", args.iter().map(show).collect::<Vec<_>>().join(", ")),
        Expr::Forall { forall, list, body } => format!("∀ {forall} ∈ {}: {}", show(list), show(body)),
        Expr::Exists { exists, list, body } => format!("∃ {exists} ∈ {}: {}", show(list), show(body)),
        Expr::Op { op, args } => {
            let wrap = |x: &Expr| match x {
                Expr::Op { op: Op::Not, .. } => show(x),
                Expr::Op { op: Op::Length | Op::Substring | Op::StartsWith | Op::EndsWith | Op::Contains | Op::Item, .. } => show(x),
                Expr::Op { .. } | Expr::Forall { .. } | Expr::Exists { .. } => format!("({})", show(x)),
                _ => show(x),
            };
            let sym = match op {
                Op::And => "∧",
                Op::Or => "∨",
                Op::Implies => "⇒",
                Op::Iff => "⇔",
                Op::Eq => "=",
                Op::Neq => "≠",
                Op::Lt => "<",
                Op::Le => "≤",
                Op::Gt => ">",
                Op::Ge => "≥",
                Op::Add => "+",
                Op::Sub => "-",
                Op::Mul => "·",
                Op::Div => "div",
                Op::Mod => "mod",
                Op::Concat => "++",
                Op::Length | Op::Substring | Op::StartsWith | Op::EndsWith | Op::Contains => {
                    return format!("{}({})", op.name(), args.iter().map(show).collect::<Vec<_>>().join(", "))
                }
                Op::Item => return format!("{}[{}]", wrap(&args[0]), show(&args[1])),
                Op::Not => return format!("¬{}", wrap(&args[0])),
                Op::Ite => return format!("if {} then {} else {}", show(&args[0]), show(&args[1]), show(&args[2])),
                Op::In => {
                    return format!("{} ∈ {{{}}}", show(&args[0]), args[1..].iter().map(show).collect::<Vec<_>>().join(", "))
                }
            };
            args.iter().map(wrap).collect::<Vec<_>>().join(&format!(" {sym} "))
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn parse(s: &str) -> Expr {
        serde_json::from_str(s).unwrap()
    }

    #[test]
    fn parses_and_evaluates_the_ts_wire_format() {
        let e = parse(r#"{"op":"implies","args":[{"var":"in.x"},{"op":"eq","args":[{"var":"out.y"},{"const":2}]}]}"#);
        let input: Env = [("x".into(), Value::Bool(true))].into();
        let output: Env = [("y".into(), Value::Num(2.0))].into();
        let defs = Defs::new();
        assert!(holds(&e, &Ctx { input: &input, output: &output, defs: &defs }).unwrap());
        assert_eq!(show(&e), "in.x ⇒ (out.y = 2)");
    }

    #[test]
    fn defs_bind_parameters() {
        let mut defs = Defs::new();
        defs.insert("both".into(), Def { params: vec!["a".into(), "b".into()], body: parse(r#"{"op":"and","args":[{"var":"a"},{"var":"b"}]}"#), description: None });
        let e = parse(r#"{"call":"both","args":[{"const":true},{"var":"in.x"}]}"#);
        let input: Env = [("x".into(), Value::Bool(false))].into();
        let out = Env::new();
        assert!(!holds(&e, &Ctx { input: &input, output: &out, defs: &defs }).unwrap());
    }

    #[test]
    fn a_replacement_is_not_captured_by_an_item() {
        let e = parse(r#"{"forall":"n","in":{"var":"in.l"},"body":{"op":"lt","args":[{"var":"n"},{"var":"p"}]}}"#);
        assert_eq!(show(&substitute(&e, &|v| (v == "p").then(|| Expr::Var { var: "n".into() }))), show(&parse(r#"{"forall":"n_","in":{"var":"in.l"},"body":{"op":"lt","args":[{"var":"n_"},{"var":"n"}]}}"#)));
    }

    #[test]
    fn decimals_are_exact_or_an_error() {
        let calc = |e: &str| eval(&parse(e), &Ctx { input: &Env::new(), output: &Env::new(), defs: &Defs::new() }, &Env::new()).map(|v| v.to_string());
        assert_eq!(calc(r#"{"op":"add","args":[{"const":0.1},{"const":0.2}]}"#).unwrap(), "0.3");
        assert_eq!(calc(r#"{"op":"mul","args":[{"const":19.99},{"const":3}]}"#).unwrap(), "59.97");
        assert_eq!(calc(r#"{"op":"sub","args":[{"const":1.5},{"const":0.5}]}"#).unwrap(), "1");
        assert!(calc(r#"{"op":"mul","args":[{"const":0.123456789},{"const":0.987654321}]}"#).is_err());
        assert_eq!(calc(r#"{"op":"div","args":[{"const":-7},{"const":2}]}"#).unwrap(), "-4");
        assert_eq!(calc(r#"{"op":"mod","args":[{"const":-7},{"const":2}]}"#).unwrap(), "1");
        assert!(calc(r#"{"op":"div","args":[{"const":1},{"const":0}]}"#).is_err());
    }

    #[test]
    fn recursion_goes_to_its_limit_and_no_further() {
        let mut defs = Defs::new();
        defs.insert("down".into(), Def { params: vec!["n".into()], body: parse(r#"{"op":"ite","args":[{"op":"le","args":[{"var":"n"},{"const":0}]},{"const":0},{"call":"down","args":[{"op":"sub","args":[{"var":"n"},{"const":1}]}]}]}"#), description: None });
        let run = move || {
            let calc = |n: usize| eval(&parse(&format!(r#"{{"call":"down","args":[{{"const":{n}}}]}}"#)), &Ctx { input: &Env::new(), output: &Env::new(), defs: &defs }, &Env::new());
            (calc(MAX_DEPTH - 1).is_ok(), calc(MAX_DEPTH + 1).is_err())
        };
        assert_eq!(std::thread::Builder::new().stack_size(256 << 20).spawn(run).unwrap().join().unwrap(), (true, true));
    }

    #[test]
    fn what_may_fail_is_known_before_it_runs() {
        let when = |e: &str| defined(&parse(e), &Defs::new()).map(|d| show(&d));
        assert_eq!(when(r#"{"op":"div","args":[{"var":"in.a"},{"const":2}]}"#), None);
        assert_eq!(when(r#"{"op":"div","args":[{"var":"in.a"},{"var":"in.b"}]}"#).unwrap(), "in.b ≠ 0");
        assert_eq!(when(r#"{"op":"or","args":[{"op":"eq","args":[{"var":"in.b"},{"const":0}]},{"op":"gt","args":[{"op":"mod","args":[{"const":9},{"var":"in.b"}]},{"const":1}]}]}"#).unwrap(), "¬(in.b = 0) ⇒ (in.b ≠ 0)");
    }

    #[test]
    fn type_errors_and_unbound_vars_are_reported() {
        let defs = Defs::new();
        let env = Env::new();
        let ctx = Ctx { input: &env, output: &env, defs: &defs };
        assert!(holds(&parse(r#"{"var":"in.nope"}"#), &ctx).is_err());
        assert!(holds(&parse(r#"{"op":"not","args":[{"const":1}]}"#), &ctx).is_err());
    }
}
