//! Taking before and after snapshots on disk. At extraction every intent gets a before snapshot of the feature it
//! touches, on the current code; at the proof run the same one is taken on the new code as the after, and the two are
//! compared. Files go to `.lastro/docs/<proposal>/`, and the proposal records the SHA-256 of each.

use super::drive::scenario;
use super::pairs::Answers;
use super::png::pixel_share;
use super::runner::{system_shell, Code, Runners};
use super::workspace::Workspace;
use super::{read, resolve, write};
use crate::js::{canonical, json, pretty, sha256_hex, unique, Get, Set, J};
use crate::lsl::Env;
use crate::pipeline::derive::is_machine;
use crate::pipeline::proposal::{affects_of, forward_intents};
use crate::pipeline::snapshots::{compare, example_inputs, flatten_schema, flatten_tables, infer_schema, kinds, model_contract, path};
use crate::pipeline::Fail;
use std::collections::BTreeMap;
use std::process::Stdio;

pub struct Context<'a> {
    pub ws: &'a Workspace,
    pub models: &'a J,
    pub code: &'a BTreeMap<String, Code>,
    pub drivers: &'a J,
    pub features: &'a [J],
    /// What the code already answered in this run.
    pub answers: Answers,
}

/// The proposal with the snapshots of one side (`before` or `after`) taken and recorded.
pub fn take(p: &J, side: &str, cx: &mut Context) -> Fail<J> {
    let before = side == "before";
    let intents: Vec<&J> = if before { p.list("intents").iter().collect() } else { forward_intents(p) };
    let mut taken: Vec<(J, Vec<u8>)> = vec![];
    let mut keep = |record: J, file: String, bytes: Vec<u8>| taken.push((record.with("path", file).with("sha256", sha256_hex(&bytes)), bytes));
    let file = |v: J| (pretty(&v) + "\n").into_bytes();
    let mut runners = Runners::default();
    for (intent, feature) in intents.iter().flat_map(|i| affects_of(i).into_iter().map(|a| (i.s("id"), a.s("feature"))).collect::<Vec<_>>()) {
        let change = p.list("features").iter().find(|c| c.s("feature") == feature).unwrap_or(&J::Null);
        let f = cx.features.iter().find(|x| x.s("slug") == feature).unwrap_or(&J::Null);
        // A new feature has no before, and a removed one no after.
        if (before && f.is_null()) || (!before && change.s("change") == "remove") {
            continue;
        }
        let proofs: Vec<&J> = f.list("proofs").iter().chain(p.list("proofs").iter().filter(|x| x.s("feature") == feature)).collect();
        let order = if before { [f, change] } else { [change, f] };
        let surfaces = order.iter().find(|x| x.has("surfaces")).map_or(&[][..], |x| x.list("surfaces"));
        let io = unique(proofs.iter().filter(|x| ["clause", "scenario"].contains(&x.at("check").s("kind"))).map(|x| (x.s("model"), x.s("subject"))));
        let io: Vec<(&str, &str)> = io.into_iter().filter(|(m, s)| cx.models.has(m) && !is_machine(&cx.models[*m]) && cx.code.contains_key(*s)).collect();
        let kinds = kinds(surfaces, !io.is_empty(), false);
        let record = |kind: &str| json!({ "intent": intent, "feature": feature, "kind": kind, "side": side });
        let at = |name: &str| path(p.s("slug"), side, name, Some((feature, intent)));
        let driven = |on: [&str; 2]| proofs.iter().filter(move |x| x.at("check").s("kind") == "driven" && on.contains(&x["check"].at("surface").s("kind"))).copied().collect::<Vec<&J>>();
        if kinds.contains(&"screen") {
            for x in driven(["screen", "route"]) {
                let (steps, _) = scenario(&x["check"], cx.drivers, cx.ws, false);
                for (i, png) in steps.into_iter().enumerate().filter_map(|(i, s)| Some((i, s.screenshot?))) {
                    keep(record("screen"), at(&format!("{}-{}.png", x.s("slug"), i + 1)), png);
                }
            }
        }
        if kinds.contains(&"contract") {
            for x in driven(["api", "command"]) {
                let (steps, failed) = scenario(&x["check"], cx.drivers, cx.ws, false);
                if failed.is_some() {
                    continue;
                }
                let schema = infer_schema(&steps.into_iter().map(|s| s.observed).collect::<J>());
                let mut fields = json!({});
                flatten_schema(&schema, "", &mut fields);
                keep(record("contract"), at(&format!("contract-{}.json", x.s("slug"))), file(json!({ "surface": x["check"]["surface"], "schema": schema, "fields": fields })));
            }
            for (m, _) in &io {
                keep(record("contract"), at(&format!("model-{m}.json")), file(json!({ "model": m, "fields": model_contract(&cx.models[*m]) })));
            }
        }
        if kinds.contains(&"examples") {
            for (m, s) in &io {
                let model = serde_json::from_value(cx.models[*m].clone()).map_err(|e| format!("model {m}: {e}"))?;
                let given: Vec<Env> = proofs.iter().filter(|x| x.s("model") == *m && x["check"].s("kind") == "scenario").filter_map(|x| serde_json::from_value(x["check"]["input"].clone()).ok()).collect();
                let (inputs, whole) = example_inputs(&model, &given);
                let known = cx.answers.entry(s.to_string()).or_default();
                let key = |i: &Env| canonical(&json!(i));
                let mut left: Vec<Env> = inputs.iter().filter(|i| !known.contains_key(&key(i))).cloned().collect();
                while !left.is_empty() {
                    let rows = runners.run(&cx.code[*s], &left, &|| {})?;
                    left.drain(..rows.len());
                    known.extend(rows.into_iter().map(|r| (canonical(r.at("input")), r)));
                }
                let answer = |i: &Env| {
                    let r = &known[&key(i)];
                    let threw = [r.at("error"), r.at("setup")].into_iter().find(|e| !e.is_null());
                    json!({ "input": i }).with(side, threw.map_or_else(|| r.at("output").clone(), |e| json!({ "error": e })))
                };
                let rows: Vec<J> = inputs.iter().map(answer).collect();
                keep(record("examples"), at(&format!("examples-{m}.json")), file(json!({ "model": m, "subject": s, "wholeSpace": whole, "rows": rows })));
            }
        }
    }
    let data = cx.drivers.at("data");
    if data.filled("command") {
        let cwd = if data.filled("cwd") { resolve(&cx.ws.root, data.s("cwd")) } else { cx.ws.root.clone() };
        let out = system_shell(data.s("command")).current_dir(cwd).stdin(Stdio::null()).stderr(Stdio::inherit()).output();
        // When the command fails there is no data snapshot this time.
        if let Some(data) = out.ok().filter(|o| o.status.success()).and_then(|o| serde_json::from_slice::<J>(&o.stdout).ok()) {
            let mut fields = json!({});
            if data.has("tables") { fields = flatten_tables(&data["tables"]) } else { flatten_schema(&data, "", &mut fields) }
            keep(json!({ "intent": "repository", "kind": "data", "side": side }), path(p.s("slug"), side, "data.json", None), file(json!({ "data": data, "fields": fields })));
        }
    }
    for (r, bytes) in &taken {
        write(&cx.ws.file(r.s("path")), bytes)?;
    }
    let mut all: Vec<J> = p.list("snapshots").iter().filter(|x| x.s("side") != side).cloned().chain(taken.into_iter().map(|t| t.0)).collect();
    all.sort_by(|a, b| a.s("path").cmp(b.s("path")));
    let mut next = p.clone().with("snapshots", all);
    if !before {
        let bytes = |f: &str| read(&cx.ws.file(f)).unwrap_or_default();
        let (comparisons, unexpected) = compare(&next, &bytes, &|a, b| pixel_share(a, b).unwrap_or(1.0));
        next.put("comparisons", comparisons);
        next.put("unexpected", unexpected);
    }
    Ok(next)
}
