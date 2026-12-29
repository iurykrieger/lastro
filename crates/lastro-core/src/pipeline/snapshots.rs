//! Before and after snapshots of the features an intent touches, compared without judgment: the share of pixels for a
//! screen, a structural difference for a contract or data (a removal or another type is breaking), the changed rows for
//! examples. An example whose output changed although no approved clause applies to its input is unexpected, and waits
//! for reviewers to accept it.

use crate::domain::{enumerate, sample, space_size, Rng, Table};
use crate::js::{canonical, json, unique, Get, Set, J};
use crate::lsl::{holds, Ctx, Defs, Env, Expr};
use crate::verify::Model;

/// The kinds of snapshot a feature gets, from its surfaces and whether it has a model.
pub fn kinds(surfaces: &[J], has_model: bool, has_data: bool) -> Vec<&'static str> {
    let on = |l: &[&str]| surfaces.iter().any(|s| l.contains(&s.s("kind")));
    let all = [("screen", on(&["screen", "route"])), ("contract", on(&["api", "command"]) || has_model), ("data", has_data), ("examples", has_model)];
    all.into_iter().filter(|k| k.1).map(|k| k.0).collect()
}

/// Where a snapshot file lives, relative to the workspace folder. `at` is the feature and the intent.
pub fn path(proposal: &str, side: &str, file: &str, at: Option<(&str, &str)>) -> String {
    let safe = |s: &str| s.chars().map(|c| if c.is_ascii_alphanumeric() || "._-".contains(c) { c } else { '_' }).collect::<String>();
    let folder = at.map_or("repository".into(), |(feature, intent)| format!("{}/{}", safe(feature), safe(intent.strip_prefix(&format!("{proposal}.")).unwrap_or(intent))));
    format!("docs/{proposal}/{folder}/{side}/{}", safe(file))
}

/// A JSON Schema as field paths and their types ("body.items[].id" -> "integer").
pub fn flatten_schema(s: &J, at: &str, out: &mut J) {
    let kind = match s.at("type") {
        J::Array(_) => {
            let mut l = s.strs("type");
            l.sort();
            l.join("|")
        }
        J::String(t) => t.clone(),
        _ if s.has("properties") => "object".into(),
        _ if s.has("enum") => "enum".into(),
        _ => "any".into(),
    };
    if !at.is_empty() {
        let mut values: Vec<String> = s.list("enum").iter().map(text).collect();
        values.sort();
        out.put(at, if s.has("enum") { format!("{kind}{}", canonical(&json!(values))) } else { kind });
    }
    for k in s.at("properties").sorted_keys() {
        flatten_schema(s.at("properties").at(&k), &if at.is_empty() { k.clone() } else { format!("{at}.{k}") }, out);
    }
    if s.has("items") {
        flatten_schema(s.at("items"), &format!("{at}[]"), out);
    }
}

fn text(v: &J) -> String {
    v.as_str().map_or_else(|| canonical(v), String::from)
}

/// Tables and columns, the same way ("orders.total" -> "numeric").
pub fn flatten_tables(t: &J) -> J {
    let mut out = json!({});
    for table in t.sorted_keys() {
        out.put(&table, "table");
        for col in t.at(&table).sorted_keys() {
            out.put(&format!("{table}.{col}"), t.at(&table).at(&col).clone());
        }
    }
    out
}

/// Every field added, removed or of another type, in path order.
pub fn structural_diff(before: &J, after: &J) -> Vec<J> {
    let mut paths = unique(before.keys().into_iter().chain(after.keys()));
    paths.sort();
    paths
        .iter()
        .filter_map(|p| match (before.get(p), after.get(p)) {
            (b, a) if a == b => None,
            (None, a) => Some(json!({ "path": p, "change": "added", "after": a, "breaking": false })),
            (b, None) => Some(json!({ "path": p, "change": "removed", "before": b, "breaking": true })),
            (b, a) => Some(json!({ "path": p, "change": "type", "before": b, "after": a, "breaking": true })),
        })
        .collect()
}

/// The JSON Schema of a value.
pub fn infer_schema(v: &J) -> J {
    match v {
        J::Null => json!({ "type": "null" }),
        J::Bool(_) => json!({ "type": "boolean" }),
        J::String(_) => json!({ "type": "string" }),
        J::Number(n) => json!({ "type": if n.as_f64().is_some_and(|x| x.fract() == 0.0) { "integer" } else { "number" } }),
        J::Array(l) => json!({ "type": "array" }).with_if(!l.is_empty(), "items", merge(&l.iter().map(infer_schema).collect::<Vec<_>>())),
        J::Object(_) => json!({ "type": "object", "properties": v.sorted_keys().into_iter().map(|k| { let s = infer_schema(v.at(&k)); (k, s) }).collect::<J>() }),
    }
}

fn merge(all: &[J]) -> J {
    let mut types = unique(all.iter().flat_map(|x| if x.at("type").is_array() { x.strs("type") } else { vec![x.s("type").into()] }));
    types.sort();
    let mut keys = unique(all.iter().flat_map(|x| x.at("properties").keys()));
    keys.sort();
    let of = |k: &str| all.iter().filter_map(|x| x.at("properties").get(k).cloned()).collect::<Vec<_>>();
    let items: Vec<J> = all.iter().filter_map(|x| x.get("items").cloned()).collect();
    json!({ "type": if types.len() == 1 { json!(types[0]) } else { json!(types) } })
        .with_if(!keys.is_empty(), "properties", keys.iter().map(|k| (k.clone(), merge(&of(k)))).collect::<J>())
        .with_if(!items.is_empty(), "items", if items.is_empty() { J::Null } else { merge(&items) })
}

/// A model's inputs and outputs with their domains, as a contract.
pub fn model_contract(m: &J) -> J {
    fn show(d: &J) -> String {
        let bound = |k: &str| if d.has(k) { canonical(d.at(k)) } else { String::new() };
        match d.s("type") {
            "enum" => format!("enum{}", canonical(&json!(d.list("values").iter().map(text).collect::<Vec<_>>()))),
            "int" => format!("int[{}..{}]", bound("min"), bound("max")),
            "decimal" => format!("decimal[{}..{}]", bound("min"), bound("max")),
            "list" => format!("list[{}]", show(d.at("items"))),
            t => t.into(),
        }
    }
    let of = |table: &str, ns: &str| m.at(table).sorted_keys().into_iter().map(|k| (format!("{ns}.{k}"), J::from(show(m.at(table).at(&k))))).collect::<Vec<_>>();
    of("inputs", "in").into_iter().chain(of("outputs", "out")).collect()
}

/// The whole space is used when it has at most this many points; otherwise a sample of this many.
const EXAMPLES: u64 = 1000;

/// Example inputs: the scenarios', then the whole space or a sample. True when it is the whole space.
pub fn example_inputs(model: &Model, scenarios: &[Env]) -> (Vec<Env>, bool) {
    let t: &Table = &model.inputs;
    let small = space_size(t).is_some_and(|n| n <= EXAMPLES);
    let mut rng = Rng::new(42);
    let rest = if small { enumerate(t).unwrap_or_default() } else { (0..EXAMPLES).map(|_| sample(t, &mut rng)).collect() };
    (unique(scenarios.iter().cloned().chain(rest)), small)
}

pub fn changed_rows(rows: Vec<J>) -> Vec<J> {
    rows.into_iter().filter(|r| r.at("before") != r.at("after")).collect()
}

/// The changed rows no clause explains: none of the proposal's clauses on that model applies to the input.
pub fn unexpected(rows: &[J], clauses: &[Option<Expr>], intent: &J, feature: &J, start: usize) -> Vec<J> {
    let env = |v: &J| serde_json::from_value::<Env>(v.clone()).unwrap_or_default();
    let defs = Defs::new();
    let mut out: Vec<J> = vec![];
    for r in rows {
        let after = r.at("after");
        let output = if after.has("error") { Env::new() } else { env(after) };
        let input = env(r.at("input"));
        if clauses.iter().any(|c| c.as_ref().is_none_or(|e| holds(e, &Ctx { input: &input, output: &output, defs: &defs }).unwrap_or(false))) {
            continue;
        }
        out.push(
            json!({ "id": format!("U{}", start + out.len()), "intent": intent })
                .with_if(!feature.is_null(), "feature", feature.clone())
                .with("input", r["input"].clone())
                .with_if(r.has("before"), "before", r.at("before").clone())
                .with_if(r.has("after"), "after", after.clone())
                .with("acceptedBy", json!([])),
        );
    }
    out
}

fn equals(input: &J) -> Option<Expr> {
    let mut parts: Vec<J> = input.sorted_keys().iter().map(|k| json!({ "op": "eq", "args": [{ "var": format!("in.{k}") }, { "const": input.at(k) }] })).collect();
    let all = match parts.len() {
        0 => json!({ "const": true }),
        1 => parts.remove(0),
        _ => json!({ "op": "and", "args": parts }),
    };
    serde_json::from_value(all).ok()
}

/// Compare every after snapshot with its before: `{comparisons, unexpected}`. What was already accepted stays so.
/// `read` gives a snapshot's bytes and `pixels` the share of them that two images differ in.
pub fn compare(p: &J, read: &dyn Fn(&str) -> Vec<u8>, pixels: &dyn Fn(&[u8], &[u8]) -> f64) -> (Vec<J>, Vec<J>) {
    let name = |s: &J| s.s("path").rsplit('/').next().unwrap_or("").to_string();
    let value = |s: &J| serde_json::from_slice::<J>(&read(s.s("path"))).unwrap_or_default();
    let (mut comparisons, mut odd): (Vec<J>, Vec<J>) = (vec![], vec![]);
    let all = p.list("snapshots");
    for after in all.iter().filter(|x| x.s("side") == "after") {
        let same = |x: &&J| x.s("side") == "before" && x["intent"] == after["intent"] && x.at("feature") == after.at("feature") && x["kind"] == after["kind"] && name(x) == name(after);
        let Some(before) = all.iter().find(same) else { continue };
        let base = json!({ "intent": after["intent"] }).with_if(after.has("feature"), "feature", after.at("feature").clone()).with("kind", after["kind"].clone()).with("name", name(after));
        match after.s("kind") {
            "screen" => comparisons.push(base.with("pixelShare", pixels(&read(before.s("path")), &read(after.s("path"))))),
            "contract" | "data" => {
                let diff = structural_diff(value(before).at("fields"), value(after).at("fields"));
                let breaking = diff.iter().any(|d| d.filled("breaking"));
                comparisons.push(base.with("diff", diff).with("breaking", breaking));
            }
            _ => {
                let (b, a) = (value(before), value(after));
                let old: std::collections::HashMap<String, &J> = b.list("rows").iter().map(|r| (canonical(r.at("input")), r.at("before"))).collect();
                let row = |r: &J| old.get(&canonical(r.at("input"))).map(|was| json!({ "input": r["input"], "before": was, "after": r["after"] }));
                let changed = changed_rows(a.list("rows").iter().filter_map(row).collect());
                let own = p.list("proofs").iter().filter(|x| x["model"] == b["model"]);
                let clauses: Vec<Option<Expr>> = own
                    .filter_map(|x| match x.at("check").s("kind") {
                        "clause" => Some(serde_json::from_value(x["check"].at("requires").clone()).ok()),
                        "scenario" => Some(equals(x["check"].at("input"))),
                        _ => None,
                    })
                    .collect();
                odd.extend(unexpected(&changed, &clauses, &after["intent"], after.at("feature"), odd.len() + 1));
                comparisons.push(base.with("changedRows", changed));
            }
        }
    }
    for u in &mut odd {
        if let Some(was) = p.list("unexpected").iter().find(|x| x["intent"] == u["intent"] && x["input"] == u["input"] && x.at("after") == u.at("after")) {
            u.put("acceptedBy", was["acceptedBy"].clone());
        }
    }
    (comparisons, odd)
}


#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_removed_field_is_breaking() {
        let flat = |v: J| {
            let mut out = json!({});
            flatten_schema(&infer_schema(&v), "", &mut out);
            out
        };
        let d = structural_diff(&flat(json!({ "a": [{ "x": 1 }, { "x": "t" }], "b": 1 })), &flat(json!({ "a": [{ "x": 1.5 }], "c": null })));
        let got: Vec<String> = d.iter().map(|x| format!("{} {} {}", x.s("path"), x.s("change"), x["breaking"])).collect();
        assert_eq!(got, ["a[].x type true", "b removed true", "c added false"]);
    }

    #[test]
    fn a_change_no_clause_explains_is_unexpected() {
        let clause = equals(&json!({ "n": 1 }));
        let rows = [json!({ "input": { "n": 1 }, "before": { "y": 1 }, "after": { "y": 2 } }), json!({ "input": { "n": 2 }, "before": { "y": 1 }, "after": { "error": "x" } })];
        let u = unexpected(&rows, &[clause], &json!("I"), &J::Null, 1);
        assert_eq!(u.len(), 1);
        assert_eq!((u[0].s("id"), &u[0]["input"]["n"]), ("U1", &json!(2)));
    }
}
