//! LSL to the languages of the solvers: SMT-LIB 2 (Z3, cvc5) and Lean 4. One walk over the expression types it, puts
//! the defs in place and turns integers into decimals where the two meet; only the notation differs.

use crate::domain::Domain;
use crate::lsl::{common, constructs, is_recursive, seen_in_defs, type_of, type_of_value, Defs, Expr, Op, Type, Value};
use std::cell::{Cell, RefCell};

/// An LSL construct a technology does not express.
#[derive(Debug, Clone, PartialEq)]
pub struct Unsupported(pub String);

pub fn no<T>(m: impl Into<String>) -> Result<T, Unsupported> {
    Err(Unsupported(m.into()))
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Target {
    Smt,
    Lean,
}

pub type Typed = (String, Type);
/// The term and type a variable stands for; None when it is unknown.
pub type Scope<'a> = dyn Fn(&str) -> Option<Typed> + 'a;

pub struct Terms<'a> {
    pub target: Target,
    pub defs: &'a Defs,
    fresh: Cell<u32>,
    /// The recursive defs met so far, as Lean definitions, in the order they need each other.
    pub written: RefCell<Vec<(String, String)>>,
    /// The recursive defs being written.
    open: RefCell<Vec<(String, Vec<Type>, Type)>>,
}

impl<'a> Terms<'a> {
    pub fn new(target: Target, defs: &'a Defs) -> Self {
        Terms { target, defs, fresh: Cell::new(0), written: RefCell::default(), open: RefCell::default() }
    }

    pub fn name(&self, name: &str) -> String {
        match self.target {
            Target::Smt => format!("|{name}|"),
            Target::Lean => format!("«{name}»"),
        }
    }

    pub fn sort(&self, t: &Type) -> String {
        let smt = self.target == Target::Smt;
        match t {
            Type::Bool => "Bool".into(),
            Type::Int => "Int".into(),
            Type::Decimal => if smt { "Real" } else { "Rat" }.into(),
            Type::Text => "String".into(),
            Type::List(t) if smt => format!("(Seq {})", self.sort(t)),
            Type::List(t) => format!("(List {})", self.sort(t)),
        }
    }

    pub fn kind(&self, name: &str, d: &Domain) -> Result<Type, Unsupported> {
        d.kind().ok_or_else(|| Unsupported(format!("the values of {name} are of several kinds")))
    }

    /// A number written as a decimal.
    fn decimal(&self, n: f64) -> String {
        let text = n.abs().to_string();
        let (whole, places) = text.split_once('.').unwrap_or((&text, ""));
        match (self.target, n < 0.0) {
            (Target::Smt, false) => format!("{whole}.{}", if places.is_empty() { "0" } else { places }),
            (Target::Smt, true) => format!("(- {})", self.decimal(-n)),
            (Target::Lean, minus) => format!("({}{whole}{places} / 1{} : Rat)", if minus { "-" } else { "" }, "0".repeat(places.len())),
        }
    }

    pub fn constant(&self, v: &Value, want: Option<&Type>) -> Result<Typed, Unsupported> {
        let smt = self.target == Target::Smt;
        Ok(match v {
            Value::Bool(b) => (b.to_string(), Type::Bool),
            Value::Num(n) if n.fract() != 0.0 || want == Some(&Type::Decimal) => (self.decimal(*n), Type::Decimal),
            Value::Num(n) if smt => (if *n < 0.0 { format!("(- {})", -n) } else { n.to_string() }, Type::Int),
            Value::Num(n) => (format!("({n} : Int)"), Type::Int),
            Value::Str(s) => (if smt { smt_text(s) } else { lean_text(s) }, Type::Text),
            Value::List(items) => {
                let inner = match want {
                    Some(Type::List(t)) => Some((**t).clone()),
                    _ => common(items.iter().map(type_of_value)),
                };
                let Some(inner) = inner else { return no("a list whose items have no known type") };
                let all = items.iter().map(|x| Ok(self.constant(x, Some(&inner))?.0)).collect::<Result<Vec<_>, _>>()?;
                let list = Type::List(Box::new(inner));
                let sort = self.sort(&list);
                let text = match (smt, all.len()) {
                    (true, 0) => format!("(as seq.empty {sort})"),
                    (true, 1) => format!("(seq.unit {})", all[0]),
                    (true, _) => format!("(seq.++ {})", all.iter().map(|x| format!("(seq.unit {x})")).collect::<Vec<_>>().join(" ")),
                    (false, _) => format!("([{}] : {sort})", all.join(", ")),
                };
                (text, list)
            }
            Value::Other(v) => return no(format!("the value {v}")),
        })
    }

    /// Integers become decimals where a decimal is wanted.
    fn fit(&self, (text, t): Typed, want: Option<&Type>) -> Typed {
        if t == Type::Int && want == Some(&Type::Decimal) {
            (if self.target == Target::Smt { format!("(to_real {text})") } else { format!("(({text} : Int) : Rat)") }, Type::Decimal)
        } else {
            (text, t)
        }
    }

    pub fn term(&self, e: &Expr, scope: &Scope, want: Option<&Type>) -> Result<Typed, Unsupported> {
        let smt = self.target == Target::Smt;
        let type_of = |x: &Expr| type_of(x, &|v| scope(v).map(|t| t.1), self.defs);
        // Every argument as the one type they share.
        let alike = |args: &[Expr], want: Option<&Type>| -> Result<(Vec<String>, Type), Unsupported> {
            let shared = common(args.iter().map(type_of).chain([want.cloned()]));
            let all = args.iter().map(|a| self.term(a, scope, shared.as_ref())).collect::<Result<Vec<_>, _>>()?;
            let t = shared.unwrap_or_else(|| all[0].1.clone());
            Ok((all.into_iter().map(|x| x.0).collect(), t))
        };
        let as_is = |a: &Expr| self.term(a, scope, None).map(|t| t.0);
        let result = match e {
            Expr::Const { value } => self.constant(value, want)?,
            Expr::Var { var } => scope(var).ok_or_else(|| Unsupported(format!("unknown variable {var}")))?,
            Expr::Call { call, args } => {
                let Some(def) = self.defs.get(call) else { return no(format!("unknown def {call}")) };
                let given = args.iter().map(|a| self.term(a, scope, None)).collect::<Result<Vec<_>, _>>()?;
                if is_recursive(call, self.defs) {
                    self.recursive(call, given)?
                } else {
                    let find = |v: &str| match def.params.iter().position(|p| p == v) {
                        Some(i) => given.get(i).cloned(),
                        None => scope(v).filter(|_| seen_in_defs(v)),
                    };
                    self.term(&def.body, &find, want)?
                }
            }
            Expr::Forall { .. } | Expr::Exists { .. } => {
                let (all, name, list, body) = e.quantifier().expect("a quantifier");
                let (list, Type::List(item)) = self.term(list, scope, None)? else { return no(format!("{name} is not an item of a list")) };
                self.fresh.set(self.fresh.get() + 1);
                let bound = self.name(&format!("{name}{}", self.fresh.get()));
                let value = if smt { format!("(seq.nth {list} {bound})") } else { bound.clone() };
                let body = self.term(body, &|v| if v == name { Some((value.clone(), (*item).clone())) } else { scope(v) }, None)?.0;
                let text = match (smt, all) {
                    (true, true) => format!("(forall (({bound} Int)) (=> (and (<= 0 {bound}) (< {bound} (seq.len {list}))) {body}))"),
                    (true, false) => format!("(exists (({bound} Int)) (and (<= 0 {bound}) (< {bound} (seq.len {list})) {body}))"),
                    (false, _) => format!("({list}.{} (fun {bound} => {body}))", if all { "all" } else { "any" }),
                };
                (text, Type::Bool)
            }
            Expr::Op { op, args } => {
                let list = matches!(op, Op::Length | Op::Contains | Op::Item | Op::Concat) && matches!(type_of(&args[0]).or(type_of(args.last().expect("arity"))), Some(Type::List(_)));
                let spread = |head: &str, a: &[String]| format!("({head} {})", a.join(" "));
                let infix = |sign: &str, a: &[String]| format!("({})", a.join(&format!(" {sign} ")));
                let plain = |a: &[Expr]| a.iter().map(as_is).collect::<Result<Vec<_>, _>>();
                match op {
                    Op::And | Op::Or | Op::Not | Op::Implies | Op::Iff => {
                        let a = plain(args)?;
                        let text = match (op, smt) {
                            (Op::And, true) => spread("and", &a),
                            (Op::And, _) => infix("&&", &a),
                            (Op::Or, true) => spread("or", &a),
                            (Op::Or, _) => infix("||", &a),
                            (Op::Not, true) => spread("not", &a),
                            (Op::Not, _) => format!("(!{})", a[0]),
                            (Op::Implies, true) => spread("=>", &a),
                            (Op::Implies, _) => format!("(!{} || {})", a[0], a[1]),
                            (_, true) => spread("=", &a),
                            (_, _) => infix("==", &a),
                        };
                        (text, Type::Bool)
                    }
                    Op::Eq | Op::Neq | Op::In => {
                        let a = alike(args, None)?.0;
                        let same = |x: &String| if smt { format!("(= {} {x})", a[0]) } else { format!("({} == {x})", a[0]) };
                        let any: Vec<String> = a[1..].iter().map(same).collect();
                        let text = match (any.len(), smt) {
                            (1, _) => any[0].clone(),
                            (_, true) => spread("or", &any),
                            _ => infix("||", &any),
                        };
                        (if *op != Op::Neq { text } else if smt { format!("(not {text})") } else { format!("(!{text})") }, Type::Bool)
                    }
                    Op::Lt | Op::Le | Op::Gt | Op::Ge => {
                        let a = alike(args, None)?.0;
                        let (short, sign) = match op {
                            Op::Lt => ("<", "<"),
                            Op::Le => ("<=", "≤"),
                            Op::Gt => (">", ">"),
                            _ => (">=", "≥"),
                        };
                        (if smt { spread(short, &a) } else { format!("(decide {})", infix(sign, &a)) }, Type::Bool)
                    }
                    Op::Add | Op::Sub | Op::Mul => {
                        let (a, t) = alike(args, want)?;
                        let sign = match op {
                            Op::Add => "+",
                            Op::Sub => "-",
                            _ => "*",
                        };
                        (if smt { spread(sign, &a) } else { infix(sign, &a) }, t)
                    }
                    Op::Div | Op::Mod => {
                        let a = plain(args)?;
                        let text = match (op, smt) {
                            (Op::Div, true) => spread("div", &a),
                            (Op::Div, _) => infix("/", &a),
                            (_, true) => spread("mod", &a),
                            _ => infix("%", &a),
                        };
                        (text, Type::Int)
                    }
                    Op::Ite => {
                        let c = as_is(&args[0])?;
                        let (a, t) = alike(&args[1..], want)?;
                        (if smt { format!("(ite {c} {} {})", a[0], a[1]) } else { format!("(if {c} then {} else {})", a[0], a[1]) }, t)
                    }
                    Op::Length => {
                        let a = as_is(&args[0])?;
                        let text = match (smt, list) {
                            (true, true) => format!("(seq.len {a})"),
                            (true, _) => format!("(str.len {a})"),
                            _ => format!("({a}.length : Int)"),
                        };
                        (text, Type::Int)
                    }
                    Op::Concat => {
                        let (a, t) = alike(args, want)?;
                        (if smt { spread(if list { "seq.++" } else { "str.++" }, &a) } else { infix("++", &a) }, t)
                    }
                    Op::Substring => (spread(if smt { "str.substr" } else { "lastroSubstring" }, &plain(args)?), Type::Text),
                    Op::StartsWith | Op::EndsWith => {
                        let a = plain(args)?;
                        let text = match (op, smt) {
                            (Op::StartsWith, true) => format!("(str.prefixof {} {})", a[1], a[0]),
                            (_, true) => format!("(str.suffixof {} {})", a[1], a[0]),
                            (Op::StartsWith, _) => format!("({}.toList.isPrefixOf {}.toList)", a[1], a[0]),
                            _ => format!("({}.toList.isSuffixOf {}.toList)", a[1], a[0]),
                        };
                        (text, Type::Bool)
                    }
                    Op::Contains if list => {
                        let of = type_of(&args[0]).or_else(|| type_of(&args[1]).map(|t| Type::List(Box::new(t))));
                        let l = self.term(&args[0], scope, of.as_ref())?;
                        let item = if let Type::List(t) = &l.1 { Some((**t).clone()) } else { None };
                        let x = self.term(&args[1], scope, item.as_ref())?.0;
                        (if smt { format!("(seq.contains {} (seq.unit {x}))", l.0) } else { format!("({}.contains {x})", l.0) }, Type::Bool)
                    }
                    Op::Contains => (spread(if smt { "str.contains" } else { "lastroContains" }, &plain(args)?), Type::Bool),
                    Op::Item => {
                        let (l, Type::List(t)) = self.term(&args[0], scope, None)? else { return no("a position of what is not a list") };
                        (spread(if smt { "seq.nth" } else { "lastroItem" }, &[l, as_is(&args[1])?]), *t)
                    }
                }
            }
        };
        Ok(self.fit(result, want))
    }

    /// A call to a recursive def. Lean defines it once; the SMT solvers do not prove by induction, so it is not theirs.
    fn recursive(&self, name: &str, given: Vec<Typed>) -> Result<Typed, Unsupported> {
        if self.target == Target::Smt {
            return no(format!("the recursive def {name}, which needs induction"));
        }
        let call = |t: Type| (format!("({} {})", self.name(name), given.iter().map(|x| x.0.as_str()).collect::<Vec<_>>().join(" ")), t);
        if let Some((_, _, t)) = self.open.borrow().iter().find(|x| x.0 == name) {
            return Ok(call(t.clone()));
        }
        let (def, types) = (&self.defs[name], given.iter().map(|x| x.1.clone()).collect::<Vec<_>>());
        let type_in = |v: &str| def.params.iter().position(|p| p == v).and_then(|i| types.get(i).cloned());
        let Some(t) = type_of(&def.body, &type_in, self.defs) else { return no(format!("the type of the recursive def {name}")) };
        if self.written.borrow().iter().any(|w| w.0 == name) {
            return Ok(call(t));
        }
        if !self.open.borrow().is_empty() {
            return no(format!("defs that call each other ({name})"));
        }
        self.open.borrow_mut().push((name.into(), types.clone(), t.clone()));
        let body = self.term(&def.body, &|v| type_in(v).map(|t| (self.name(v), t)), Some(&t));
        self.open.borrow_mut().pop();
        let params: Vec<String> = def.params.iter().zip(&types).map(|(p, t)| format!("({} : {})", self.name(p), self.sort(t))).collect();
        // It ends when the numbers it counts down reach zero, or the lists and texts it takes get shorter.
        let measure: Vec<String> = def
            .params
            .iter()
            .zip(&types)
            .filter_map(|(p, t)| match t {
                Type::Int => Some(format!("{}.toNat", self.name(p))),
                Type::List(_) | Type::Text => Some(format!("{}.length", self.name(p))),
                _ => None,
            })
            .collect();
        if measure.is_empty() {
            return no(format!("the recursive def {name}, with nothing that counts down"));
        }
        let text = format!(
            "def {} {} : {} := {}\ntermination_by {}\ndecreasing_by all_goals (simp_all; omega)",
            self.name(name),
            params.join(" "),
            self.sort(&t),
            body?.0,
            measure.join(" + ")
        );
        self.written.borrow_mut().push((name.into(), text));
        Ok(call(t))
    }

    /// The constraint that keeps `x` inside its domain; None when its type says it all.
    pub fn inside(&self, x: &str, d: &Domain) -> Result<Option<String>, Unsupported> {
        let me = Expr::Var { var: "x".into() };
        let kind = self.kind("a domain", d)?;
        let scope = |v: &str| (v == "x").then(|| (x.to_string(), kind.clone()));
        let op = crate::lsl::op;
        let num = |n: f64| Expr::Const { value: Value::Num(n) };
        let between = |min: Option<f64>, max: Option<f64>| -> Vec<Expr> { [min.map(|m| op(Op::Ge, vec![me.clone(), num(m)])), max.map(|m| op(Op::Le, vec![me.clone(), num(m)]))].into_iter().flatten().collect() };
        let mut parts = match d {
            Domain::Bool | Domain::String { .. } => vec![],
            Domain::Int { min, max } => between(min.map(|m| m as f64), max.map(|m| m as f64)),
            Domain::Decimal { min, max, .. } => between(*min, *max),
            Domain::Enum { values } => vec![op(Op::In, [me.clone()].into_iter().chain(values.iter().map(|v| Expr::Const { value: v.clone() })).collect())],
            Domain::List { max, .. } => max.iter().map(|m| op(Op::Le, vec![op(Op::Length, vec![me.clone()]), num((*m).into())])).collect(),
        }
        .iter()
        .map(|e| self.term(e, &scope, None).map(|t| t.0))
        .collect::<Result<Vec<_>, _>>()?;
        match (d, self.target) {
            (Domain::Decimal { places, .. }, _) => {
                let scale = format!("1{}", "0".repeat(places.unwrap_or(2) as usize));
                parts.push(if self.target == Target::Smt { format!("(is_int (* {scale}.0 {x}))") } else { format!("({x} * {scale}).isInt") });
            }
            (Domain::List { items, .. }, target) => {
                self.fresh.set(self.fresh.get() + 1);
                let i = self.name(&format!("i{}", self.fresh.get()));
                let item = if target == Target::Smt { format!("(seq.nth {x} {i})") } else { i.clone() };
                if let Some(c) = self.inside(&item, items)? {
                    parts.push(if target == Target::Smt { format!("(forall (({i} Int)) (=> (and (<= 0 {i}) (< {i} (seq.len {x}))) {c}))") } else { format!("({x}.all (fun {i} => {c}))") });
                }
            }
            _ => {}
        }
        Ok(match (parts.len(), self.target) {
            (0, _) => None,
            (1, _) => parts.pop(),
            (_, Target::Smt) => Some(format!("(and {})", parts.join(" "))),
            _ => Some(format!("({})", parts.join(" && "))),
        })
    }
}

/// Why a technology left an expression to the next one, naming what it uses beyond the basics.
pub fn using(e: &[&Expr], defs: &Defs) -> String {
    let mut all: Vec<String> = e.iter().flat_map(|e| constructs(e, defs)).collect();
    all.sort();
    all.dedup();
    if all.is_empty() { "nothing beyond arithmetic and logic".into() } else { all.join(", ") }
}

/// Printable ASCII as it is, the rest as `\u{..}` (a backslash too, so that a text never reads as an escape).
fn smt_text(s: &str) -> String {
    let c = |c: char| match c {
        '"' => "\"\"".to_string(),
        ' '..='~' if c != '\\' => c.to_string(),
        _ => format!("\\u{{{:x}}}", c as u32),
    };
    format!("\"{}\"", s.chars().map(c).collect::<String>())
}

fn lean_text(s: &str) -> String {
    let c = |c: char| match c {
        '"' => "\\\"".to_string(),
        '\\' => "\\\\".into(),
        '\n' => "\\n".into(),
        '\t' => "\\t".into(),
        c if (c as u32) < 0x20 => format!("\\x{:02x}", c as u32),
        c => c.to_string(),
    };
    format!("\"{}\"", s.chars().map(c).collect::<String>())
}
