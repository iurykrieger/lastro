//! What replaced the second engine: the enumeration against Z3 and cvc5, on small models drawn from a fixed seed, and
//! planted bugs. Then the choice of technology and every LSL construct, on the real tools.
//!
//! The tools are the ones `lastro init` puts on the machine. Without them these tests pass with a message,
//! except where `LASTRO_REQUIRE_TOOLS` is set (CI).

use lastro_core::lsl::{eval, op, Ctx, Defs, Env, Expr, Op};
use lastro_core::oracle::Script;
use lastro_core::{smt, tools, Engine};
use serde_json::{json, Value};

fn have_tools() -> bool {
    let missing = tools::missing().unwrap();
    if let Some(m) = tools::missing_message(&missing) {
        assert!(std::env::var_os("LASTRO_REQUIRE_TOOLS").is_none(), "{m}");
        eprintln!("skipped: {m}");
    }
    missing.is_empty()
}

struct Rng(u64);

impl Rng {
    fn below(&mut self, n: u64) -> u64 {
        self.0 ^= self.0 << 13;
        self.0 ^= self.0 >> 7;
        self.0 ^= self.0 << 17;
        self.0 % n
    }

    fn pick<'a>(&mut self, xs: &[&'a str]) -> &'a str {
        xs[self.below(xs.len() as u64) as usize]
    }

    fn number(&mut self, depth: u32, vars: &[&str]) -> Value {
        match if depth == 0 { self.below(2) } else { self.below(5) } {
            0 => json!({ "const": self.below(9) as i64 - 3 }),
            1 => json!({ "var": self.pick(vars) }),
            2 => json!({ "op": "ite", "args": [self.truth(depth - 1, vars), self.number(depth - 1, vars), self.number(depth - 1, vars)] }),
            _ => json!({ "op": self.pick(&["add", "sub", "mul"]), "args": [self.number(depth - 1, vars), self.number(depth - 1, vars)] }),
        }
    }

    fn truth(&mut self, depth: u32, vars: &[&str]) -> Value {
        match if depth == 0 { self.below(3) } else { self.below(7) } {
            0 => json!({ "var": "in.on" }),
            1 => json!({ "op": self.pick(&["eq", "neq"]), "args": [{ "var": "in.kind" }, { "const": self.pick(&["a", "b", "c"]) }] }),
            2 | 3 => json!({ "op": self.pick(&["lt", "le", "gt", "ge", "eq", "neq"]), "args": [self.number(depth.saturating_sub(1), vars), self.number(depth.saturating_sub(1), vars)] }),
            4 => json!({ "op": "not", "args": [self.truth(depth - 1, vars)] }),
            5 => json!({ "op": "in", "args": [self.number(depth - 1, vars), { "const": 0 }, { "const": 2 }, { "const": 5 }] }),
            _ => json!({ "op": self.pick(&["and", "or", "implies", "iff"]), "args": [self.truth(depth - 1, vars), self.truth(depth - 1, vars)] }),
        }
    }
}

const IN: [&str; 2] = ["in.x", "in.y"];
const ALL: [&str; 3] = ["in.x", "in.y", "out.z"];

/// A model of 180 inputs with one output, defined in LSL.
fn model(define: &Value) -> Value {
    json!({
        "name": "drawn",
        "inputs": { "x": { "type": "int", "min": -4, "max": 5 }, "y": { "type": "int", "min": 0, "max": 2 }, "on": { "type": "bool" }, "kind": { "type": "enum", "values": ["a", "b", "c"] } },
        "outputs": { "z": { "type": "int", "min": -1_000_000, "max": 1_000_000 } },
        "defines": { "z": define }
    })
}

/// What the enumeration says of a clause over code that does what `define` says.
fn enumerate(define: &Value, requires: Option<&Value>, ensures: &Value) -> Value {
    let mut clause = json!({ "id": "C1", "intentIds": ["I1"], "ensures": ensures });
    if let Some(r) = requires {
        clause["requires"] = r.clone();
    }
    let code: Expr = serde_json::from_value(define.clone()).unwrap();
    let request = json!({ "verify": { "plan": { "model": model(define), "clauses": [clause], "scenarios": [] }, "intents": [{ "id": "I1" }] } });
    let mut engine = Engine::default();
    let need: Value = serde_json::from_str(&engine.handle(&request.to_string())).unwrap();
    let rows: Vec<Value> = need["need"]
        .as_array()
        .unwrap_or_else(|| panic!("{need}"))
        .iter()
        .map(|x| {
            let input: Env = serde_json::from_value(x.clone()).unwrap();
            let z = eval(&code, &Ctx { input: &input, output: &Env::new(), defs: &Defs::new() }, &Env::new()).unwrap();
            json!({ "input": x, "output": { "z": z } })
        })
        .collect();
    assert_eq!(rows.len(), 180);
    let answer: Value = serde_json::from_str(&engine.handle(&json!({ "rows": rows }).to_string())).unwrap();
    answer["report"]["clauses"][0].clone()
}

/// The script that asks Z3 for an input where the model breaks the clause.
fn script(define: &Value, requires: Option<&Value>, ensures: &Value) -> String {
    let parse = |v: &Value| serde_json::from_value::<Expr>(v.clone()).unwrap();
    let m = model(define);
    let table = |k: &str| serde_json::from_value(m[k].clone()).unwrap();
    let clause = requires.map(parse).map_or(parse(ensures), |r| op(Op::Implies, vec![r, parse(ensures)]));
    let goal = lastro_core::lsl::substitute(&clause, &|v| (v == "out.z").then(|| parse(define)));
    smt::goal_script(&table("inputs"), &goal, &Defs::new()).unwrap()
}

/// Both solvers' answers for each script, one process per batch; None when they are not here.
fn answers(scripts: &[String]) -> Option<Vec<[smt::Solved; 2]>> {
    if !have_tools() {
        return None;
    }
    let of = |tool: &str| -> Vec<smt::Solved> {
        let batch: Vec<Script> = scripts
            .chunks(25)
            .map(|some| Script { tool: tool.into(), script: some.iter().map(|s| format!("{}(echo \"--\")\n(reset)\n", s.replace("(exit)\n", ""))).collect() })
            .collect();
        let printed = tools::run(&batch).unwrap();
        printed.iter().zip(scripts.chunks(25)).flat_map(|(p, some)| p.split("--").take(some.len()).map(|t| smt::parse_answer(t.trim().trim_matches('"'))).collect::<Vec<_>>()).collect()
    };
    let (z3, cvc5) = (of("z3"), of("cvc5"));
    assert_eq!([z3.len(), cvc5.len()], [scripts.len(); 2]);
    Some(z3.into_iter().zip(cvc5).map(|(a, b)| [a, b]).collect())
}

#[test]
fn the_enumeration_and_the_solvers_agree_on_drawn_models() {
    let mut rng = Rng(0x1a57);
    let drawn: Vec<_> = (0..300)
        .map(|_| {
            let define = rng.number(3, &IN);
            let requires = (rng.below(2) == 0).then(|| rng.truth(1, &IN));
            (define, requires, rng.truth(2, &ALL))
        })
        .collect();
    let scripts: Vec<String> = drawn.iter().map(|(d, r, e)| script(d, r.as_ref(), e)).collect();
    let Some(solved) = answers(&scripts) else { return };
    let mut violated = 0;
    for ((d, r, e), [z3, cvc5]) in drawn.iter().zip(solved) {
        let clause = enumerate(d, r.as_ref(), e);
        let broken = clause["verdict"] == "violated";
        let expected = if broken { smt::Answer::Sat } else { smt::Answer::Unsat };
        assert_eq!(z3.answer, expected, "z = {d}\nrequires {r:?}\nensures {e}\n{clause}");
        // cvc5 may give up on a product of inputs; what it answers must agree.
        assert!(cvc5.answer == expected || cvc5.answer == smt::Answer::Unknown, "cvc5 on z = {d}\nensures {e}\n{clause}");
        violated += usize::from(broken);
    }
    // Neither all right nor all wrong: otherwise agreeing would say little.
    assert!((50..=250).contains(&violated), "{violated} of 300 violated");
}

#[test]
fn a_bug_at_one_input_is_found_by_all() {
    let mut rng = Rng(0xb06);
    let planted: Vec<_> = (0..100)
        .map(|_| {
            let right = rng.number(3, &IN);
            let at = json!({ "kind": rng.pick(&["a", "b", "c"]), "on": rng.below(2) == 0, "x": rng.below(10) as i64 - 4, "y": rng.below(3) });
            let here: Vec<Value> = ["kind", "on", "x", "y"].iter().map(|k| json!({ "op": "eq", "args": [{ "var": format!("in.{k}") }, { "const": at[k] }] })).collect();
            let wrong = json!({ "op": "ite", "args": [{ "op": "and", "args": here }, { "op": "add", "args": [right, { "const": 1 }] }, right] });
            (json!({ "op": "eq", "args": [{ "var": "out.z" }, right] }), wrong, at)
        })
        .collect();
    let scripts: Vec<String> = planted.iter().map(|(e, wrong, _)| script(wrong, None, e)).collect();
    let solved = answers(&scripts);
    for (i, (ensures, wrong, at)) in planted.iter().enumerate() {
        let clause = enumerate(wrong, None, ensures);
        assert_eq!(clause["verdict"], "violated", "{clause}");
        assert_eq!(clause["counterexample"]["input"], *at, "{clause}");
        for solver in solved.iter().flat_map(|s| &s[i]) {
            assert_eq!(solver.answer, smt::Answer::Sat);
            for k in ["kind", "on", "x", "y"] {
                assert_eq!(serde_json::to_value(&solver.values[&format!("in.{k}")]).unwrap(), at[k], "in.{k}");
            }
        }
    }
}

/// Runs a whole session over code that does what `code` says; the engine runs the tools.
fn prove(model: &Value, clause: &Value, code: &dyn Fn(&Env) -> Value) -> Value {
    let request = json!({ "verify": { "plan": { "model": model, "clauses": [clause], "scenarios": [] }, "intents": [{ "id": "I1" }], "options": { "samples": 300 } } });
    let mut engine = Engine::with_tools(tools::run);
    let mut answer: Value = serde_json::from_str(&engine.handle(&request.to_string())).unwrap();
    while let Some(need) = answer["need"].as_array() {
        let rows: Vec<Value> = need.iter().map(|x| json!({ "input": x, "output": code(&serde_json::from_value(x.clone()).unwrap()) })).collect();
        answer = serde_json::from_str(&engine.handle(&json!({ "rows": rows }).to_string())).unwrap();
    }
    assert!(answer["error"].is_null(), "{answer}");
    answer["report"]["clauses"][0].clone()
}

/// The model's own definition as the code.
fn follows(model: &Value) -> impl Fn(&Env) -> Value {
    let defs: Defs = serde_json::from_value(model["defs"].clone()).unwrap_or_default();
    let defines: std::collections::BTreeMap<String, Expr> = serde_json::from_value(model["defines"].clone()).unwrap();
    move |x| json!(defines.iter().map(|(k, e)| (k.clone(), eval(e, &Ctx { input: x, output: &Env::new(), defs: &defs }, &Env::new()).unwrap())).collect::<Env>())
}

fn v(name: &str) -> Value {
    json!({ "var": name })
}

fn o(op: &str, args: &[Value]) -> Value {
    json!({ "op": op, "args": args })
}

fn c(value: impl Into<Value>) -> Value {
    json!({ "const": value.into() })
}

/// (name, inputs, the output's domain and definition, the clause's then-part, who decides).
fn constructs() -> Vec<(&'static str, Value, Value, Value, Value, &'static str)> {
    let int = json!({ "type": "int", "min": 0, "max": 1_000_000 });
    let any = json!({ "type": "int" });
    let text = json!({ "type": "string" });
    let list = json!({ "type": "list", "items": { "type": "int", "min": 0, "max": 100 }, "max": 20 });
    let bool = json!({ "type": "bool" });
    let nat = |f: Value| json!({ "forall": "n", "in": v("in.l"), "body": f });
    vec![
        ("div", json!({ "x": any }), any.clone(), o("div", &[v("in.x"), c(7)]), o("le", &[o("mul", &[v("out.y"), c(7)]), v("in.x")]), "z3"),
        ("mod", json!({ "x": any }), any.clone(), o("mod", &[v("in.x"), c(7)]), o("and", &[o("ge", &[v("out.y"), c(0)]), o("lt", &[v("out.y"), c(7)])]), "z3"),
        ("decimal", json!({ "x": { "type": "decimal", "min": 0, "max": 100_000 } }), json!({ "type": "decimal", "places": 4 }), o("mul", &[v("in.x"), c(0.15)]), o("le", &[v("out.y"), v("in.x")]), "z3"),
        ("length", json!({ "s": text }), any.clone(), o("length", &[v("in.s")]), o("ge", &[v("out.y"), c(0)]), "cvc5"),
        ("concat", json!({ "s": text }), text.clone(), o("concat", &[c("id-"), v("in.s")]), o("eq", &[o("length", &[v("out.y")]), o("add", &[o("length", &[v("in.s")]), c(3)])]), "cvc5"),
        ("substring", json!({ "s": text }), text.clone(), o("substring", &[v("in.s"), c(0), c(3)]), o("le", &[o("length", &[v("out.y")]), c(3)]), "cvc5"),
        ("startsWith", json!({ "s": text }), text.clone(), o("concat", &[c("é\\"), v("in.s")]), o("startsWith", &[v("out.y"), c("é\\")]), "cvc5"),
        ("endsWith", json!({ "s": text }), text.clone(), o("concat", &[v("in.s"), c("\"!")]), o("endsWith", &[v("out.y"), c("\"!")]), "cvc5"),
        ("contains", json!({ "s": text }), text.clone(), o("concat", &[v("in.s"), c("x"), v("in.s")]), o("contains", &[v("out.y"), c("x")]), "cvc5"),
        ("list length", json!({ "l": list }), any.clone(), o("length", &[v("in.l")]), o("le", &[v("out.y"), c(20)]), "z3"),
        ("list item", json!({ "l": list }), any.clone(), o("ite", &[o("gt", &[o("length", &[v("in.l")]), c(0)]), o("item", &[v("in.l"), c(0)]), c(0)]), o("le", &[v("out.y"), c(100)]), "z3"),
        ("list contains", json!({ "l": list }), bool.clone(), o("contains", &[v("in.l"), c(101)]), o("not", &[v("out.y")]), "z3"),
        ("forall", json!({ "l": list }), bool.clone(), nat(o("le", &[v("n"), c(200)])), v("out.y"), "z3"),
        ("exists", json!({ "l": list }), bool, json!({ "exists": "n", "in": v("in.l"), "body": o("gt", &[v("n"), c(100)]) }), o("not", &[v("out.y")]), "z3"),
        ("def that reads an input", json!({ "x": int }), any.clone(), json!({ "call": "itself", "args": [] }), o("eq", &[v("out.y"), v("in.x")]), "z3"),
        ("recursion", json!({ "x": int }), any, json!({ "call": "half", "args": [v("in.x")] }), o("ge", &[v("out.y"), c(0)]), "lean"),
    ]
}

fn construct_model(inputs: &Value, output: &Value, define: &Value) -> Value {
    // How many times 20,000 fits, one step at a time: evaluation follows it to the end.
    let half = json!({ "params": ["n"], "body": o("ite", &[o("lt", &[v("n"), c(20_000)]), c(0), o("add", &[c(1), json!({ "call": "half", "args": [o("sub", &[v("n"), c(20_000)])] })])]) });
    let mut defs = json!({ "half": half });
    if inputs.get("x").is_some() {
        defs["itself"] = json!({ "params": [], "body": v("in.x") });
    }
    json!({ "name": "one", "inputs": inputs, "outputs": { "y": output }, "defs": defs, "defines": { "y": define } })
}

const BY_INDUCTION: &str = "have all : ∀ n : Int, 0 ≤ «half» n := by\n  intro n\n  fun_induction «half» n <;> omega\nhave := all «in.x»\nsimp; omega";

#[test]
fn every_construct_is_decided_by_a_technology() {
    if have_tools() {
        // As the program does: the recursion goes 50 calls deep.
        std::thread::Builder::new().stack_size(256 << 20).spawn(decide_every_construct).unwrap().join().unwrap();
    }
}

fn decide_every_construct() {
    for (name, inputs, output, define, ensures, by) in constructs() {
        let m = construct_model(&inputs, &output, &define);
        let clause = json!({ "id": "C1", "intentIds": ["I1"], "ensures": ensures, "lean": BY_INDUCTION });
        let r = prove(&m, &clause, &follows(&m));
        assert_eq!((r["verdict"].as_str(), r["method"].as_str()), (Some("evidenced"), Some(by)), "{name}: {r:#}");
        assert!(r["note"].as_str().unwrap().contains(&format!("proved by {by}")), "{name}: {r:#}");
        let before: Vec<&str> = r["tried"].as_array().map(|t| t.iter().map(|x| x["tool"].as_str().unwrap()).collect()).unwrap_or_default();
        assert_eq!(before, match by { "z3" => vec![], "cvc5" => vec!["z3"], _ => vec!["z3", "cvc5"] }, "{name}");
        // The opposite is not provable, whoever tries.
        let opposite = json!({ "id": "C1", "intentIds": ["I1"], "ensures": o("not", &[ensures]), "lean": BY_INDUCTION });
        let r = prove(&m, &opposite, &follows(&m));
        assert!(!r["note"].as_str().unwrap_or("").contains("proved by"), "{name}: {r:#}");
    }
}

#[test]
fn lean_reads_every_construct() {
    if !have_tools() {
        return;
    }
    // An unfinished proof is refused for being unfinished, so Lean read the whole statement.
    let scripts: Vec<Script> = constructs()
        .iter()
        .map(|(_, inputs, output, define, ensures, _)| {
            let m = construct_model(inputs, output, define);
            let expr = |x: &Value| serde_json::from_value::<Expr>(x.clone()).unwrap();
            let goal = lastro_core::lsl::substitute(&expr(ensures), &|x| (x == "out.y").then(|| expr(define)));
            let file = lastro_core::lean::goal_file(&serde_json::from_value(m["inputs"].clone()).unwrap(), &goal, &serde_json::from_value(m["defs"].clone()).unwrap(), Some("skip")).unwrap();
            Script { tool: "lean".into(), script: file.replace("  skip\n", "  sorry\n") }
        })
        .collect();
    for (printed, (name, ..)) in tools::run(&scripts).unwrap().iter().zip(constructs()) {
        assert_eq!(lastro_core::lean::accepted(printed), Err("the Lean proof is not finished (sorry)".into()), "{name}: {printed}");
    }
}
