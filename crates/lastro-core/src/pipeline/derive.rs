//! The derivation's answer: the proofs the AI wrote, checked against the models before any is kept.

use super::catalog::SURFACE_KINDS;
use super::notation::{any, condition_count, conditions, fields, parse};
use super::proposal::{affect_of, affects_of, anchor, decision_problems, forward_intents, is_approved, list_as, passed_proofs, supersedes_of, with_status};
use super::{ids as names, refuse, Fail};
use crate::js::{is_slug, json, trim, unique, Get, Set, J};
use crate::lsl;
use crate::machine::{MachineClause, MachineModel};
use crate::verify::{consistency, Model, Options, Plan};

pub fn is_machine(model: &J) -> bool {
    model.s("kind") == "machine"
}

/// The quotes of one proof: one for each condition, each found in `text`. None when the answer has none, or (with
/// problems) when they do not fit.
fn because(pid: &str, got: &[J], check: &J, text: &str, problems: &mut Vec<String>) -> Option<Vec<String>> {
    if got.is_empty() {
        return None;
    }
    let want = condition_count(check);
    if got.len() != want {
        problems.push(format!("{pid}.because: needs {want} quote{} (one per condition), got {}", if want == 1 { "" } else { "s" }, got.len()));
        return None;
    }
    let mut out = vec![];
    for (i, q) in got.iter().enumerate() {
        let q = q.as_str().unwrap_or("");
        match anchor(text, q).filter(|_| !trim(q).is_empty()) {
            Some(found) => out.push(found.s("quote").into()),
            None => problems.push(format!("{pid}.because[{i}]: \"{q}\" is not in the text it should quote")),
        }
    }
    (out.len() == want).then_some(out)
}

/// A field that comes as JSON text, or already as JSON.
fn parsed(d: &J, field: &str, at: &str, problems: &mut Vec<String>) -> Option<J> {
    match d.at(field) {
        J::String(s) => serde_json::from_str(s).map_err(|_| problems.push(format!("{at}: not valid JSON: {s}"))).ok(),
        J::Null => None,
        v => Some(v.clone()),
    }
}

fn blank(v: &J) -> bool {
    v.is_null() || v.as_str().is_some_and(|s| trim(s).is_empty())
}

/// The machine clause a machine proof's check stands for.
pub fn machine_clause(id: &str, check: &J) -> J {
    let e = check["ensures"].clone();
    match check.s("clause") {
        "invariant" => json!({ "id": id, "kind": "invariant", "holds": e }),
        "reach" => json!({ "id": id, "kind": "reach", "condition": e }),
        _ => json!({ "id": id, "kind": "step" }).with_if(check.has("requires"), "requires", check.at("requires").clone()).with("ensures", e),
    }
}

/// The check of one derived proof, parsed and validated against its model.
fn check_of(pid: &str, d: &J, model: &J, problems: &mut Vec<String>) -> Option<J> {
    let kind = d.s("kind");
    let requires = |on: bool, problems: &mut Vec<String>| if on && !blank(d.at("requires")) { parsed(d, "requires", &format!("{pid}.requires"), problems) } else { None };
    if kind == "machine" {
        let clause = d.s("clauseKind");
        let Some(m) = is_machine(model).then(|| serde_json::from_value::<MachineModel>(model.clone()).ok()).flatten() else {
            problems.push(format!("{pid}: a machine proof needs a state-machine model"));
            return None;
        };
        if !["invariant", "step", "reach"].contains(&clause) {
            problems.push(format!("{pid}: clauseKind must be invariant, step or reach"));
            return None;
        }
        let requires = requires(clause == "step", problems);
        let ensures = parsed(d, "ensures", &format!("{pid}.ensures"), problems)?;
        let check = json!({ "kind": "machine", "clause": clause }).with_if(requires.is_some(), "requires", requires).with("ensures", ensures);
        let errs = match serde_json::from_value::<MachineClause>(machine_clause(pid, &check)) {
            Ok(c) => c.problems(&m),
            Err(_) => vec!["expr: not an LSL expression".into()],
        };
        problems.extend(errs.iter().map(|e| format!("{pid}: {e}")));
        return errs.is_empty().then_some(check);
    }
    if kind == "driven" || kind == "property" {
        let surface = parsed(d, "surfaceJson", &format!("{pid}.surface"), problems).unwrap_or_default();
        if !SURFACE_KINDS.contains(&surface.s("kind")) || surface.s("locator").is_empty() {
            problems.push(format!("{pid}.surface: needs a kind (screen, route, command or api) and a locator"));
            return None;
        }
        let object = |v: &J| v.is_object() || v.is_array();
        if kind == "driven" {
            let steps = parsed(d, "stepsJson", &format!("{pid}.steps"), problems).unwrap_or_default();
            if !steps.as_array().is_some_and(|l| !l.is_empty() && l.iter().all(|s| object(s.at("input")) && object(s.at("expect")))) {
                problems.push(format!("{pid}.steps: a list of {{input, expect}} objects"));
                return None;
            }
            let tolerance = d.at("tolerance").as_f64().unwrap_or(0.0);
            if !(0.0..=1.0).contains(&tolerance) {
                problems.push(format!("{pid}.tolerance: a share between 0 and 1"));
            }
            return Some(json!({ "kind": "driven", "surface": surface, "steps": steps }).with_if(tolerance != 0.0, "tolerance", tolerance));
        }
        let actions = parsed(d, "actionsJson", &format!("{pid}.actions"), problems).unwrap_or_default();
        let invariant = parsed(d, "ensures", &format!("{pid}.ensures"), problems);
        if !actions.as_array().is_some_and(|l| !l.is_empty()) {
            problems.push(format!("{pid}.actions: a non-empty list of actions"));
            return None;
        }
        return invariant.map(|i| json!({ "kind": "property", "surface": surface, "actions": actions, "invariant": i }));
    }
    let Some(m) = (!is_machine(model)).then(|| serde_json::from_value::<Model>(model.clone()).ok()).flatten() else {
        problems.push(format!("{pid}: a {kind} proof needs an input/output model"));
        return None;
    };
    let expr = |field: &str, problems: &mut Vec<String>| {
        let at = format!("{pid}.{field}");
        let e = parsed(d, field, &at, problems)?;
        let errs = lsl::problems(&e, &m.inputs, &m.outputs, &m.defs, &at);
        problems.extend(errs.iter().cloned());
        errs.is_empty().then_some(e)
    };
    match kind {
        "clause" => {
            let requires = if blank(d.at("requires")) { None } else { expr("requires", problems) };
            let ensures = expr("ensures", problems)?;
            Some(json!({ "kind": "clause" }).with_if(requires.is_some(), "requires", requires).with("ensures", ensures).with("assumptions", d.list("assumptions").to_vec()))
        }
        "scenario" => {
            let input = parsed(d, "inputJson", &format!("{pid}.input"), problems);
            if let Some(i) = &input {
                problems.extend(model.at("inputs").keys().iter().filter(|k| i.get(k.as_str()).is_none()).map(|k| format!("{pid}.input: missing model input {k}")));
            }
            let expect = expr("expect", problems)?;
            input.map(|i| json!({ "kind": "scenario", "input": i, "expect": expect }))
        }
        _ => {
            problems.push(format!("{pid}: unknown kind \"{kind}\""));
            None
        }
    }
}

fn declared(names: &[String]) -> String {
    if names.is_empty() { "none".into() } else { names.join(", ") }
}

/// One proof of the answer as it is kept, or None with what is wrong with it. `intent` is null for a proof derived
/// straight from its feature.
#[allow(clippy::too_many_arguments)]
fn proof_of(pid: &str, d: &J, intent: &J, feature: Option<&str>, text: &str, models: &J, subjects: &[String], problems: &mut Vec<String>) -> Option<J> {
    let driven = ["driven", "property"].contains(&d.s("kind"));
    let model = models.at(d.s("model"));
    if !driven && model.is_null() {
        problems.push(format!("{pid}: unknown model \"{}\" (declared: {})", d.s("model"), declared(&models.keys())));
    }
    if !driven && !subjects.iter().any(|s| s == d.s("subject")) {
        problems.push(format!("{pid}: unknown subject \"{}\" (declared: {})", d.s("subject"), declared(subjects)));
    }
    if !driven && model.is_null() {
        return None;
    }
    let check = check_of(pid, d, model, problems)?;
    let feature = feature?;
    let quotes = because(pid, d.list("because"), &check, text, problems);
    Some(
        json!({ "slug": pid, "name": d["name"], "description": d["description"] })
            .with_if(!intent.is_null(), "intent", intent.clone())
            .with("feature", feature)
            .with("model", d["model"].clone())
            .with("subject", d["subject"].clone())
            .with("check", check)
            .with_if(!trim(d.s("lean")).is_empty(), "lean", d.at("lean").clone())
            .with_if(quotes.is_some(), "because", quotes)
            .with_if(d.filled("replaces"), "replaces", d.at("replaces").clone())
            .with("status", "pending"),
    )
}

/// The proposal with the proofs of a derivation's answer, or every problem found in it.
///
/// When the derivation raises decisions (a removal the model cannot express, a proof the approved behavior breaks but no
/// intent replaces), the proposal goes back to review: the broken proof is added to what its intent replaces, and that
/// intent needs approval again. Derivation never retires a proof by itself.
pub fn proofs_from(p: &J, features: &[J], models: &J, subjects: &[String], out: &J, options: &Options) -> Fail<J> {
    let id = p.s("slug");
    if !is_approved(p) {
        return refuse(&[format!("{id} is not approved")]);
    }
    let mut problems = vec![];
    let owner_of = |proof: &str| features.iter().find(|f| f.list("proofs").iter().any(|x| x.s("slug") == proof)).map(|f| f.s("slug"));
    let forward = forward_intents(p);
    let find = |i: &str| names::intent(p, i).filter(|x| forward.iter().any(|y| y["id"] == x["id"]));
    let mut ids: Vec<String> = vec![];
    let mut proofs: Vec<J> = vec![];
    for (n, d) in out.list("proofs").iter().enumerate() {
        let (slug, named) = (d.s("slug"), d.s("feature"));
        let it = find(d.s("intent"));
        let at = it.and_then(|it| match named {
            "" => (!it.has("also")).then_some(it),
            f => affects_of(it).into_iter().find(|a| a.s("feature") == f),
        });
        let pid = if slug.is_empty() { format!("proof {}", n + 1) } else { slug.to_string() };
        match (it, at) {
            (None, _) => problems.push(format!("{pid}: intent {} is not an approved or amended intent of {id}", d.s("intent"))),
            (Some(it), None) if !named.is_empty() => problems.push(format!("{pid}: {} does not affect {named}", it.s("id"))),
            (Some(it), None) => problems.push(format!("{pid}: name the feature it proves; {} affects {}", it.s("id"), affects_of(it).iter().map(|a| a.s("feature")).collect::<Vec<_>>().join(", "))),
            _ => {}
        }
        if !is_slug(slug) {
            problems.push(format!("{pid}: the slug is not kebab-case"));
        }
        if ids.contains(&pid) {
            problems.push(format!("{pid}: two proofs have this slug"));
        }
        ids.push(pid.clone());
        // No other proof has the slug, in any feature: it may only be the one of a proof this proposal replaces.
        let gone = d.strs("replaces");
        let listed = |a: &J, proof: &str| a.list("replaces").iter().any(|r| r.s("proof") == proof);
        if let Some(owner) = owner_of(&pid).filter(|_| !gone.contains(&pid) && !supersedes_of(p).contains(&pid)) {
            problems.push(format!("{pid}: {owner} already has a proof with this slug"));
        }
        problems.extend(gone.iter().filter(|r| !it.is_some_and(|it| affects_of(it).iter().any(|a| listed(a, r)))).map(|r| format!("{pid}: replaces {r}, which its intent does not list")));
        let it = it.unwrap_or(&J::Null);
        proofs.extend(proof_of(&pid, d, it.at("id"), at.map(|a| a.s("feature")), it.s("description"), models, subjects, &mut problems));
    }

    let mut raised: Vec<(J, String)> = vec![];
    for d in out.list("decisions") {
        let (slug, breaks) = (d.s("slug"), d.s("breaks"));
        let (known, unknown): (Vec<String>, Vec<String>) = d.strs("intents").into_iter().partition(|x| find(x).is_some());
        problems.extend(unknown.iter().map(|x| format!("decision \"{slug}\": unknown or rejected intent {x}")));
        decision_problems(d, slug, &mut problems);
        if !breaks.is_empty() && owner_of(breaks).is_none() {
            problems.push(format!("decision \"{slug}\": breaks unknown proof {breaks}"));
        }
        raised.push((json!({ "id": "", "slug": slug, "name": d["name"], "origin": "derivation", "question": d["question"], "options": d["options"], "recommended": d["recommended"], "intents": known }), breaks.into()));
    }
    // Every approved intent has a proof in each feature it affects, unless it is beyond proof or a decision covers it.
    for it in &forward {
        let iid = it.s("id");
        if raised.iter().any(|(d, _)| d.strs("intents").iter().any(|i| i == iid)) {
            continue;
        }
        for a in affects_of(it).into_iter().filter(|a| !proofs.iter().any(|x| x.s("intent") == iid && x["feature"] == a["feature"])) {
            let on = if it.has("also") { format!(" on {}", a.s("feature")) } else { String::new() };
            if a.s("change") == "remove" {
                problems.push(format!("{iid}: a remove needs a proof that the old behavior is gone{on}, or a decision"));
            } else if it.s("provability") != "beyond-proof" {
                problems.push(format!("{iid}: no proof derived{on}"));
            }
        }
    }
    if !problems.is_empty() {
        return refuse(&problems);
    }

    // New clauses of one model that cannot all hold come back as decisions.
    let mut found = 0;
    for name in unique(proofs.iter().map(|x| x.s("model").to_string())) {
        let own: Vec<&J> = proofs.iter().filter(|x| x.s("model") == name).collect();
        let Some(plan) = plan_of(&own, models.at(&name))? else { continue };
        for c in consistency(&plan, options) {
            found += 1;
            raised.push((json!({ "id": "", "slug": format!("contradiction-{name}-{found}"), "name": format!("Contradiction in {name}"), "origin": "consistency-check", "question": c.question, "options": c.options, "recommended": c.recommended, "intents": c.intent_ids }), String::new()));
        }
    }

    let mut next = p.clone();
    next.drop_key("lastRun");
    if raised.is_empty() {
        next.put("proofs", proofs);
        return Ok(with_status(next));
    }
    // Back to review: the approval is withdrawn and no proof is kept.
    for (mut d, breaks) in raised {
        let list = next.list_mut("decisions");
        if list.iter().any(|x| x["question"] == d["question"]) {
            continue;
        }
        d.put("id", format!("D{}", list.len() + 1));
        list.push(d.clone());
        let Some(owner) = owner_of(&breaks) else { continue };
        for it in list_as(&mut next, "intents").filter(|i| d.strs("intents").iter().any(|x| x == i.s("id"))) {
            let on = if affect_of(it, owner).is_some() { owner.to_string() } else { it.s("feature").into() };
            let reason = json!({ "proof": breaks, "reason": d["question"] });
            let a = if it.s("feature") == on { &mut *it } else { list_as(it, "also").find(|a| a.s("feature") == on).expect("a feature it affects") };
            if !a.list("replaces").iter().any(|r| r.s("proof") == breaks) {
                a.list_mut("replaces").push(reason);
            }
            it.put("status", "proposed");
            it.put("approvals", json!([]));
        }
    }
    next.drop_key("hash");
    next.put("proofs", json!([]));
    let gone = supersedes_of(&next);
    next.put("supersedes", gone);
    Ok(with_status(next))
}

/// The proofs of one input-to-output model as the engine takes them: each one its own intent.
pub fn plan_of(proofs: &[&J], model: &J) -> Fail<Option<Plan>> {
    if is_machine(model) {
        return Ok(None);
    }
    let of = |kind: &str| proofs.iter().filter(|x| x.at("check").s("kind") == kind).copied().collect::<Vec<_>>();
    let clause = |x: &&J| {
        let c = x.at("check");
        json!({ "id": x["slug"], "intentIds": [x["slug"]], "description": x["description"], "requires": c.at("requires"), "ensures": c["ensures"], "lean": x.at("lean") })
    };
    let clauses: Vec<J> = of("clause").iter().map(clause).collect();
    let scenarios: Vec<J> = of("scenario").iter().map(|x| json!({ "id": x["slug"], "intentIds": [x["slug"]], "input": x["check"]["input"], "expect": x["check"]["expect"] })).collect();
    if clauses.is_empty() && scenarios.is_empty() {
        return Ok(None);
    }
    serde_json::from_value(json!({ "model": model, "clauses": clauses, "scenarios": scenarios })).map(Some).map_err(|e| format!("model {}: {e}", model.s("name")))
}

/// The slugs of every feature with no passed proof; with names, of those features, refusing any that already has passed
/// proofs (they change only through a proposal).
pub fn feature_targets(features: &[J], ids: &[String]) -> Fail<Vec<String>> {
    if ids.is_empty() {
        return Ok(features.iter().filter(|f| passed_proofs(f).next().is_none()).map(|f| f.s("slug").into()).collect());
    }
    let (mut problems, mut out) = (vec![], vec![]);
    for id in ids {
        match names::find(features, "feature", id) {
            None => problems.push(format!("no feature {id}")),
            Some(f) if passed_proofs(f).next().is_some() => problems.push(format!("{} already has proofs; they change only through a proposal", f.s("slug"))),
            Some(f) => out.push(f.s("slug").to_string()),
        }
    }
    if problems.is_empty() { Ok(unique(out)) } else { refuse(&problems) }
}

/// The proofs derived straight from features' descriptions, attached as pending in place of their earlier pending or
/// failed ones: `{features, derived, unprovable}`. Every target gets a proof or is listed as unprovable, with a reason.
pub fn proofs_from_features(features: &[J], targets: &[String], models: &J, subjects: &[String], out: &J) -> Fail<J> {
    let mut problems = vec![];
    let known: Vec<&J> = features.iter().filter(|f| targets.iter().any(|t| t == f.s("slug"))).collect();
    let find = |slug: &str| known.iter().copied().find(|f| f.s("slug") == slug);
    problems.extend(targets.iter().filter(|t| find(t).is_none()).map(|t| format!("no feature {t}")));
    let mut ids: Vec<String> = vec![];
    let mut derived: Vec<J> = vec![];
    for d in out.list("proofs") {
        let slug = d.s("slug");
        let Some(f) = find(d.s("feature")) else {
            problems.push(format!("proof \"{slug}\": {} is not one of the features to prove ({})", d.s("feature"), declared(targets)));
            continue;
        };
        let pid = slug.to_string();
        // The proofs it takes the place of are the target's own that did not pass.
        let kept = |x: &&J| x.s("slug") == pid && (x["feature"] != f["slug"] || x.s("status") == "passed");
        if let Some(x) = features.iter().flat_map(|f| f.list("proofs")).find(kept) {
            problems.push(format!("{pid}: {} already has a proof with this slug", x.s("feature")));
        }
        if !is_slug(slug) {
            problems.push(format!("{pid}: the slug is not kebab-case"));
        }
        if ids.contains(&pid) {
            problems.push(format!("{pid}: two proofs have this slug"));
        }
        ids.push(pid.clone());
        derived.extend(proof_of(&pid, d, &J::Null, Some(f.s("slug")), f.s("description"), models, subjects, &mut problems));
    }
    let mut unprovable: Vec<J> = vec![];
    for x in out.list("unprovable") {
        let id = x.s("feature");
        if find(id).is_none() {
            problems.push(format!("unprovable {id}: not one of the features to prove"));
        } else if trim(x.s("reason")).is_empty() {
            problems.push(format!("unprovable {id}: needs a reason"));
        } else {
            unprovable.push(json!({ "feature": id, "reason": x["reason"] }));
        }
    }
    for f in &known {
        let id = f.s("slug");
        let has = out.list("proofs").iter().any(|d| d.s("feature") == id);
        let listed = unprovable.iter().any(|x| x.s("feature") == id);
        if !has && !listed {
            problems.push(format!("{id}: no proof derived and not listed as unprovable"));
        }
        if has && listed {
            problems.push(format!("{id}: has proofs and is also listed as unprovable"));
        }
    }
    if !problems.is_empty() {
        return refuse(&problems);
    }
    let changed: Vec<J> = known
        .iter()
        .map(|f| {
            let proofs: Vec<&J> = passed_proofs(f).chain(derived.iter().filter(|x| x["feature"] == f["slug"])).collect();
            (*f).clone().with("proofs", json!(proofs))
        })
        .collect();
    Ok(json!({ "features": changed, "derived": derived, "unprovable": unprovable }))
}

/// Whether the text is a list of features' ids or slugs separated by commas, and not the path of a module.
pub fn is_feature_list(s: &str) -> bool {
    let one = |x: &str| is_slug(x.strip_prefix("F-").unwrap_or(x)) || names::number("feature", x).is_some();
    !s.is_empty() && s != "true" && s.split(',').all(|x| one(trim(x)))
}

// Quotes for proofs that have none ----------------------------------------------------------------------------------

/// The conditions of a proof as the instructions show them, in the order its quotes follow.
pub fn condition_lines(proof: &J) -> Vec<String> {
    let c = proof.at("check");
    let show = |k: &str| parse(c.at(k)).map(|e| conditions(&e).iter().map(|x| lsl::show(x)).collect::<Vec<_>>()).unwrap_or_default();
    match c.s("kind") {
        "scenario" => {
            let input = c.at("input");
            let given: Vec<String> = input.sorted_keys().iter().map(|k| format!("in.{k} = {}", any(input.at(k)))).collect();
            vec![format!("given {}; expect {}", given.join(", "), parse(c.at("expect")).map(|e| lsl::show(&e)).unwrap_or_default())]
        }
        "driven" => c.list("steps").iter().enumerate().map(|(i, s)| format!("step {}: given {}; expect {}", i + 1, fields(s.at("input")), fields(s.at("expect")))).collect(),
        "property" => show("invariant"),
        _ => {
            let mut l = if c.has("requires") { show("requires") } else { vec![] };
            l.extend(show("ensures"));
            l
        }
    }
}

/// Every proof with no quotes, with the text they come from: `[{proof, text}]`. That is the description of the intent it
/// checks, or else its feature's.
pub fn quote_targets(features: &[J], proposals: &[J]) -> Vec<J> {
    let of = |id: &str| proposals.iter().flat_map(|p| p.list("intents")).filter(|i| !id.is_empty() && i.s("id") == id).map(|i| i.s("description")).next_back().filter(|d| !d.is_empty());
    let all = features.iter().flat_map(|f| f.list("proofs").iter().filter(|x| !x.filled("because")).map(move |x| (f, x)));
    all.map(|(f, x)| json!({ "proof": x, "text": of(x.s("intent")).unwrap_or(f.s("description")) })).collect()
}

/// The features whose proofs gained quotes: `{features, quoted}`. The checks never change.
pub fn quotes_from(features: &[J], targets: &[J], out: &J) -> Fail<J> {
    let mut problems = vec![];
    let mut got: Vec<(&str, Vec<String>)> = vec![];
    for x in out.list("proofs") {
        let id = x.s("proof");
        match targets.iter().find(|t| t["proof"].s("slug") == id) {
            None => problems.push(format!("{id}: not one of the proofs to quote")),
            Some(t) if !x.filled("because") => problems.push(format!("{id}.because: needs {} quote(s), got 0", condition_count(t["proof"].at("check")))),
            Some(t) => got.extend(because(id, x.list("because"), t["proof"].at("check"), t.s("text"), &mut problems).map(|b| (id, b))),
        }
    }
    problems.extend(targets.iter().map(|t| t["proof"].s("slug")).filter(|id| !out.list("proofs").iter().any(|x| x.s("proof") == *id)).map(|id| format!("{id}: no quotes returned")));
    if !problems.is_empty() {
        return refuse(&problems);
    }
    let mut changed = features.to_vec();
    changed.retain_mut(|f| {
        let mut any = false;
        for x in list_as(f, "proofs") {
            if let Some((_, b)) = got.iter().find(|g| g.0 == x.s("slug")) {
                x.put("because", b.clone());
                any = true;
            }
        }
        any
    });
    Ok(json!({ "features": changed, "quoted": got.iter().map(|g| g.0).collect::<Vec<_>>() }))
}
