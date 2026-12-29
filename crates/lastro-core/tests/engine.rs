//! The engine through its protocol, against small functions that play the code under proof.

use lastro_core::Engine;
use serde_json::{json, Value};

/// Answers the engine until it reports. `code` returns the output, or a row field (`error`, `setup`) to report instead.
fn run(open: Value, code: impl Fn(&Value) -> Result<Value, (&'static str, &'static str)>) -> (Value, usize) {
    let mut engine = Engine::default();
    let mut asked = 0;
    let mut answer: Value = serde_json::from_str(&engine.handle(&open.to_string())).unwrap();
    while let Some(need) = answer["need"].as_array() {
        asked += need.len();
        let rows: Vec<Value> = need
            .iter()
            .map(|x| match code(x) {
                Ok(o) => json!({ "input": x, "output": o }),
                Err((kind, why)) => json!({ "input": x, kind: why }),
            })
            .collect();
        answer = serde_json::from_str(&engine.handle(&json!({ "rows": rows }).to_string())).unwrap();
    }
    assert!(answer["error"].is_null(), "{answer}");
    (answer["report"].clone(), asked)
}

/// y = 2x over x in 0..=9, with a clause for every input and one for x >= 5 only.
fn double() -> Value {
    let twice = json!({ "op": "eq", "args": [{ "var": "out.y" }, { "op": "mul", "args": [{ "const": 2 }, { "var": "in.x" }] }] });
    json!({
        "model": { "name": "double", "inputs": { "x": { "type": "int", "min": 0, "max": 9 } }, "outputs": { "y": { "type": "int", "min": 0, "max": 18 } } },
        "clauses": [
            { "id": "C1", "intentIds": ["I1"], "ensures": twice },
            { "id": "C2", "intentIds": ["I2"], "requires": { "op": "ge", "args": [{ "var": "in.x" }, { "const": 5 }] }, "ensures": twice }
        ],
        "scenarios": [{ "id": "S1", "intentIds": ["I1"], "input": { "x": 3 }, "expect": twice }]
    })
}

fn verify(plan: Value) -> Value {
    json!({ "verify": { "plan": plan, "intents": [{ "id": "I1" }, { "id": "I2" }] } })
}

fn twice(x: &Value) -> i64 {
    2 * x["x"].as_i64().unwrap()
}

fn verdicts(r: &Value) -> Vec<&str> {
    r["clauses"].as_array().unwrap().iter().map(|c| c["verdict"].as_str().unwrap()).collect()
}

#[test]
fn every_input_is_run_once_and_proves() {
    let (r, asked) = run(verify(double()), |x| Ok(json!({ "y": twice(x) })));
    assert_eq!(asked, 10, "the scenario's input is one of them");
    assert_eq!(verdicts(&r), ["proved", "proved"]);
    assert_eq!(r["scenarios"][0]["status"], "passed");
    assert_eq!(r["summary"]["proved"], 2);
    assert_eq!(r["coverage"]["complete"], true);
    assert!(r["tableDigest"].as_str().unwrap().starts_with("sha256:"));
    assert_eq!(r["ok"], true);
}

#[test]
fn a_bug_is_a_counterexample() {
    let (r, _) = run(verify(double()), |x| Ok(json!({ "y": if x["x"] == 7 { 15 } else { twice(x) } })));
    assert_eq!(verdicts(&r), ["violated", "violated"]);
    assert_eq!(r["clauses"][0]["counterexample"], json!({ "input": { "x": 7 }, "output": { "y": 15 } }));
    assert_eq!(r["ok"], false);
}

#[test]
fn a_failed_run_violates_the_clauses_that_speak_of_it() {
    // Issue 125: the input used to be dropped, and the proof came out without it.
    let (r, _) = run(verify(double()), |x| if x["x"] == 2 { Err(("error", "boom")) } else { Ok(json!({ "y": twice(x) })) });
    assert_eq!(verdicts(&r), ["violated", "proved"]);
    assert_eq!(r["clauses"][0]["counterexample"], json!({ "input": { "x": 2 }, "output": null, "error": "boom" }));
    assert!(r["clauses"][1]["note"].as_str().unwrap().contains("leaves out"));

    let (r, _) = run(verify(double()), |x| Ok(json!({ "y": if x["x"] == 6 { 99 } else { twice(x) } })));
    assert_eq!(verdicts(&r), ["violated", "violated"]);
    assert_eq!(r["clauses"][1]["counterexample"]["output"], json!({ "y": 99 }));
    for odd in [json!(null), json!([1]), json!({}), json!({ "y": null })] {
        let (r, _) = run(verify(double()), |_| Ok(odd.clone()));
        assert_eq!(verdicts(&r), ["violated", "violated"], "{odd}");
    }
}

#[test]
fn code_that_cannot_run_here_is_not_run() {
    let (r, _) = run(verify(double()), |x| if x["x"] == 9 { Err(("setup", "no toolchain")) } else { Ok(json!({ "y": twice(x) })) });
    assert_eq!(verdicts(&r), ["not-run", "not-run"]);
    assert_eq!(r["scenarios"][0]["status"], "not-run");
    assert_eq!(r["setup"], "no toolchain");
    assert_eq!(r["ok"], false);
}

#[test]
fn a_recorded_table_proves_only_when_it_is_whole() {
    let table = |rows: Vec<(i64, i64)>| {
        let mut open = verify(double());
        open["verify"]["source"] = "table".into();
        open["rows"] = rows.into_iter().map(|(x, y)| json!({ "input": { "x": x }, "output": { "y": y } })).collect();
        run(open, |_| unreachable!("a table is never run")).0
    };
    let whole: Vec<(i64, i64)> = (0..10).map(|x| (x, 2 * x)).collect();
    assert_eq!(verdicts(&table(whole.clone())), ["proved", "proved"]);
    assert_eq!(verdicts(&table([whole.clone(), vec![(3, 6)]].concat())), ["proved", "proved"]);
    let r = table(whole[1..].to_vec());
    assert_eq!(verdicts(&r), ["evidenced", "evidenced"]);
    assert_eq!(r["coverage"]["firstMissing"], json!({ "x": 0 }));
    let r = table([whole, vec![(3, 7)]].concat());
    assert_eq!(verdicts(&r), ["evidenced", "evidenced"]);
    assert_eq!(r["coverage"]["nondeterministic"], 1);
}

#[test]
fn weak_and_vacuous_clauses_prove_nothing() {
    let mut plan = double();
    plan["clauses"][0]["ensures"] = json!({ "const": true });
    plan["clauses"][1]["requires"] = json!({ "op": "gt", "args": [{ "var": "in.x" }, { "const": 9 }] });
    let (r, _) = run(verify(plan), |x| Ok(json!({ "y": twice(x) })));
    assert_eq!(verdicts(&r), ["weak", "vacuous"]);
    assert_eq!((&r["clauses"][0]["evidence"], &r["clauses"][1]["evidence"]), (&json!("none"), &json!("none")));
}

#[test]
fn a_contradiction_is_a_decision() {
    let mut plan = double();
    plan["clauses"][1]["ensures"] = json!({ "op": "eq", "args": [{ "var": "out.y" }, { "const": 0 }] });
    let (cards, _) = run(json!({ "consistency": { "plan": plan } }), |_| unreachable!());
    assert_eq!(cards.as_array().unwrap().len(), 1);
    assert_eq!(cards[0]["question"], "Clauses C1,C2 cannot all hold for input {\"x\":5}. Which one should give way?");
    assert_eq!(cards[0]["intentIds"], json!(["I1", "I2"]));
}

#[test]
fn a_large_space_is_sampled() {
    let mut plan = double();
    plan["model"]["inputs"]["x"] = json!({ "type": "int" });
    plan["model"]["outputs"]["y"] = json!({ "type": "int" });
    let (r, asked) = run(verify(plan), |x| Ok(json!({ "y": twice(x) })));
    assert!(asked <= 2000);
    assert_eq!(verdicts(&r), ["evidenced", "evidenced"]);
    assert_eq!(r["coverage"]["space"], Value::Null);
}

/// Two actors increment a counter: each reads it, then writes what it read plus one.
/// The verdict of the first clause, its note and the inputs asked, for y = 2x over a space of a million numbers or of ten.
fn with_cases(max: i64, options: Value, bug: i64) -> (Value, Vec<i64>) {
    let mut plan = double();
    plan["model"]["inputs"]["x"]["max"] = max.into();
    plan["model"]["outputs"]["y"] = json!({ "type": "int" });
    plan["clauses"].as_array_mut().unwrap().truncate(1);
    plan["scenarios"] = json!([]);
    let asked = std::cell::RefCell::new(vec![]);
    let (r, _) = run(json!({ "verify": { "plan": plan, "options": options } }), |x| {
        asked.borrow_mut().push(x["x"].as_i64().unwrap());
        Ok(json!({ "y": twice(x) + i64::from(x["x"] == bug) }))
    });
    (r, asked.into_inner())
}

#[test]
fn test_cases_come_before_the_samples() {
    let (r, asked) = with_cases(1_000_000, json!({ "cases": [{ "x": 77 }, { "x": 123_456 }] }), -1);
    assert_eq!(asked[..2], [77, 123_456]);
    assert!(asked.len() > 1000);
    assert_eq!((&r["clauses"][0]["verdict"], &r["coverage"]["cases"]), (&json!("evidenced"), &json!(2)));
    let (r, _) = with_cases(1_000_000, json!({ "cases": [{ "x": 77 }] }), 77);
    assert_eq!(r["clauses"][0]["counterexample"]["input"], json!({ "x": 77 }));
}

#[test]
fn test_cases_alone_never_prove() {
    for max in [9, 1_000_000] {
        let options = json!({ "cases": [{ "x": 3 }, { "x": 7 }], "onlyCases": true });
        let (r, asked) = with_cases(max, options.clone(), 5);
        assert_eq!(asked, [3, 7]);
        assert_eq!((&r["clauses"][0]["verdict"], &r["clauses"][0]["method"]), (&json!("evidenced"), &json!("cases")));
        assert_eq!(r["clauses"][0]["note"], "checked only on the 2 test cases given");
        assert_eq!(with_cases(max, options, 7).0["clauses"][0]["verdict"], "violated");
    }
    // Every input is checked anyway: the cases change nothing.
    let (r, asked) = with_cases(9, json!({ "cases": [{ "x": 3 }] }), -1);
    assert_eq!((&r["clauses"][0]["verdict"], asked.len()), (&json!("proved"), 10));
}

#[test]
fn a_test_case_outside_the_model_is_refused() {
    for (case, why) in [(json!({}), "x is missing"), (json!({ "x": 10 }), "x is outside its domain"), (json!({ "x": 1, "z": 1 }), "no input z"), (json!(3), "not an input")] {
        let mut m = verify(double());
        m["verify"]["options"] = json!({ "cases": [{ "x": 1 }, case] });
        let answer: Value = serde_json::from_str(&Engine::default().handle(&m.to_string())).unwrap();
        let e = answer["error"].as_str().unwrap();
        assert!(e.starts_with("test case 2 does not fit the model double") && e.contains(why), "{e}");
    }
}

fn counter(step: impl Fn(&Value) -> Result<Value, (&'static str, &'static str)>, options: Value) -> Value {
    let small = json!({ "type": "int", "min": 0, "max": 2 });
    let done = |k: &str| json!({ "op": "eq", "args": [{ "var": k }, { "const": "done" }] });
    let open = json!({ "machine": {
        "machine": {
            "name": "counter", "kind": "machine", "actors": 2,
            "state": { "n": small }, "local": { "pc": { "type": "enum", "values": ["idle", "read", "done"] }, "t": small },
            "initial": { "n": 0, "pc": "idle", "t": 0 }, "events": { "read": {}, "write": {} }
        },
        "clauses": [
            { "id": "total", "kind": "invariant", "holds": { "op": "implies", "args": [{ "op": "and", "args": [done("in.pc_1"), done("in.pc_2")] }, { "op": "eq", "args": [{ "var": "in.n" }, { "const": 2 }] }] } },
            { "id": "ends", "kind": "reach", "condition": done("in.pc_2") },
            { "id": "write", "kind": "step", "requires": { "op": "eq", "args": [{ "var": "in.event" }, { "const": "write" }] }, "ensures": done("out.pc") }
        ],
        "options": options
    } });
    run(open, step).0
}

fn racy(x: &Value) -> Result<Value, (&'static str, &'static str)> {
    Ok(match (x["event"].as_str().unwrap(), x["pc"].as_str().unwrap()) {
        ("read", "idle") => json!({ "pc": "read", "t": x["n"] }),
        ("write", "read") => json!({ "pc": "done", "n": x["t"].as_i64().unwrap() + 1 }),
        _ => Value::Null,
    })
}

fn atomic(x: &Value) -> Result<Value, (&'static str, &'static str)> {
    Ok(match (x["event"].as_str().unwrap(), x["pc"].as_str().unwrap()) {
        ("write", "idle") => json!({ "pc": "done", "n": x["n"].as_i64().unwrap() + 1 }),
        _ => Value::Null,
    })
}

#[test]
fn a_race_is_found_with_its_shortest_path() {
    let r = counter(racy, json!({}));
    assert_eq!(verdicts(&r), ["violated", "proved", "proved"]);
    let path: Vec<String> = r["clauses"][0]["path"].as_array().unwrap().iter().map(|e| format!("{}@{}", e["event"].as_str().unwrap(), e["actor"])).collect();
    assert_eq!(path, ["read@1", "read@2", "write@1", "write@2"]);
    assert_eq!(verdicts(&counter(atomic, json!({}))), ["proved", "proved", "proved"]);
}

#[test]
fn a_failed_step_violates_the_machine_clauses() {
    let r = counter(|x| if x["event"] == "read" { Err(("error", "boom")) } else { atomic(x) }, json!({}));
    assert_eq!(verdicts(&r), ["violated", "violated", "proved"]);
    assert_eq!(r["clauses"][0]["note"], "the step function threw on read by actor 1: boom");
    assert_eq!(r["clauses"][0]["path"].as_array().unwrap().len(), 1);
    assert!(r["clauses"][2]["note"].as_str().unwrap().contains("leaves out"));
    let r = counter(|x| atomic(x).map(|o| if o.is_null() { o } else { json!({ "n": 9 }) }), json!({}));
    assert_eq!(verdicts(&r), ["violated", "violated", "violated"]);
    let r = counter(|_| Err(("setup", "no toolchain")), json!({}));
    assert_eq!(verdicts(&r), ["not-run", "not-run", "not-run"]);
}

#[test]
fn too_many_states_are_walked_at_random() {
    let r = counter(racy, json!({ "limit": 3 }));
    assert_eq!((r["complete"].as_bool(), r["method"].as_str()), (Some(false), Some("random-walk")));
    assert_eq!(verdicts(&r), ["violated", "proved", "evidenced"]);
}

#[test]
fn bad_messages_are_refused() {
    let mut engine = Engine::default();
    assert!(engine.handle("nonsense").contains("invalid request"));
    assert!(engine.handle("{\"rows\":[]}").contains("not open"));
    let bad = json!({ "machine": { "machine": { "name": "m", "state": {}, "initial": {}, "events": {} }, "clauses": [] } });
    assert!(engine.handle(&bad.to_string()).contains("a machine needs at least one event"));
}
