//! An intent artifact: one prose, its intents and decisions reviewed and approved as a whole, the plan derived from
//! them and the receipt. The smaller pipeline of the SDKs' `createLastro`, with no feature and no workspace.

use super::ask::{ask, Ask};
use super::{notation, Fail};
use crate::domain::Domain;
use crate::js::{compact, flat, hash_of, json, pretty, slice16, trim, unique, utf16_len, Get, Set, J};
use crate::lsl::{self, Expr};
use crate::verify::Model;

const REASONS: [&str; 5] = ["external-code", "world-facts", "termination-timing", "human-judgment", "unstated"];

fn invalid<T>(what: &str, problems: &[String]) -> Fail<T> {
    Err(format!("Invalid {what}:\n - {}", problems.join("\n - ")))
}

/// Where a quote starts in the prose, in UTF-16 units: spaces and case may differ, from a word's start.
fn locate(prose: &str, quote: &str) -> Option<usize> {
    let norm = |s: &str| flat(s).to_lowercase();
    let at = prose.find(quote).or_else(|| {
        let q = norm(quote);
        let starts = |i: usize| i == 0 || prose[..i].ends_with(crate::js::js_space);
        if q.is_empty() { None } else { prose.char_indices().map(|x| x.0).find(|&i| starts(i) && norm(slice16(&prose[i..], utf16_len(quote) * 2)).starts_with(&q)) }
    })?;
    Some(utf16_len(&prose[..at]))
}

fn intent(id: String, d: &J, start: usize, status: &str) -> J {
    let quote = d.s("quote");
    json!({ "id": id, "statement": d["statement"], "kind": d["kind"], "provability": d["provability"] })
        .with_if(d.filled("beyondProofReason"), "beyondProofReason", d.at("beyondProofReason").clone())
        .with("source", json!({ "quote": quote, "start": start, "end": start + utf16_len(quote) }))
        .with("status", status)
}

/// An artifact from drafts, each one anchored to the prose by its quote.
pub fn create(prose: &str, drafts: &[J], decisions: &[J], not_promised: &J) -> Fail<J> {
    let mut problems = vec![];
    let mut intents = vec![];
    for (i, d) in drafts.iter().enumerate() {
        let id = format!("I{}", i + 1);
        let start = locate(prose, d.s("quote"));
        let reason = d.s("beyondProofReason");
        if start.is_none() {
            problems.push(format!("{id}: quote not found in prose: \"{}\"", d.s("quote")));
        }
        if d.s("provability") == "beyond-proof" && reason.is_empty() {
            problems.push(format!("{id}: beyond-proof intent needs a beyondProofReason"));
        }
        if !reason.is_empty() && !REASONS.contains(&reason) {
            problems.push(format!("{id}: unknown beyondProofReason '{reason}'"));
        }
        intents.push(intent(id, d, start.unwrap_or(0), "proposed"));
    }
    let mut cards = vec![];
    for (i, d) in decisions.iter().enumerate() {
        let id = format!("D{}", i + 1);
        let n = d.list("options").len();
        if n < 2 {
            problems.push(format!("{id}: a decision needs at least two options"));
        }
        if !d.at("recommended").as_u64().is_some_and(|r| (r as usize) < n) {
            problems.push(format!("{id}: recommended out of range"));
        }
        problems.extend(d.strs("intentIds").iter().filter(|r| !intents.iter().any(|x| x.s("id") == *r)).map(|r| format!("{id}: unknown intent {r}")));
        let mut card = json!({ "id": id });
        for (k, v) in d.as_object().into_iter().flatten() {
            card.put(k, v.clone());
        }
        cards.push(card.with("origin", "extraction"));
    }
    if !problems.is_empty() {
        return invalid("intent artifact", &problems);
    }
    let not_promised = if not_promised.is_null() { json!([]) } else { not_promised.clone() };
    Ok(json!({ "lastro": "intent-artifact/v0", "prose": prose, "intents": intents, "decisions": cards, "notPromised": not_promised }))
}

// Review -----------------------------------------------------------------------------------------------------------

/// Refuses to review an artifact that is approved.
pub fn open(a: &J) -> Fail<()> {
    if a.filled("hash") { Err("Artifact is approved; review a copy created with reopen()".into()) } else { Ok(()) }
}

fn sign(it: &mut J, by: &str, reset: bool) {
    if by.is_empty() {
        return;
    }
    let mut all = if reset { vec![] } else { it.strs("approvals") };
    if !all.iter().any(|x| x == by) {
        all.push(by.into());
    }
    it.put("approvals", all);
}

/// The artifact after one action `{type, ...}` of a reviewer, who may have no name.
pub fn review(a: &J, by: &str, act: &J) -> Fail<J> {
    let mut a = a.clone();
    let find = |a: &J, id: &str| a.list("intents").iter().position(|x| x.s("id") == id).ok_or(format!("Unknown intent {id}"));
    match act.s("type") {
        t @ ("approve" | "approve-all") => {
            let ids = if t == "approve" { act.strs("intents") } else { a.list("intents").iter().filter(|i| i.s("status") != "rejected").map(|i| i.s("id").into()).collect() };
            for id in ids {
                let i = find(&a, &id)?;
                let it = &mut a["intents"][i];
                if it.s("status") != "amended" {
                    it.put("status", "approved");
                }
                sign(it, by, false);
            }
        }
        "reject" => {
            let i = find(&a, act.s("intent"))?;
            let it = &mut a["intents"][i];
            it.put("status", "rejected");
            it.put("reviewNote", if by.is_empty() { act.s("note").to_string() } else { format!("{} ({by})", act.s("note")) });
            it.drop_key("approvals");
        }
        "amend" => {
            let i = find(&a, act.s("intent"))?;
            let it = &mut a["intents"][i];
            if !it.has("originalStatement") {
                it.put("originalStatement", it["statement"].clone());
            }
            it.put("statement", act["statement"].clone());
            for (k, v) in act.at("patch").as_object().into_iter().flatten() {
                it.put(k, v.clone());
            }
            it.put("status", "amended");
            it.put("reviewNote", act["note"].clone());
            // A new wording needs fresh approvals from everyone else.
            sign(it, by, true);
        }
        "add" => {
            let d = act.at("draft");
            let start = locate(a.s("prose"), d.s("quote"));
            let it = intent(format!("I{}", a.list("intents").len() + 1), d, start.unwrap_or(0), "approved");
            a.list_mut("intents").push(it.with("reviewNote", if start.is_none() { "added by reviewer (not in prose)" } else { "added by reviewer" }));
        }
        "answer" => answer(&mut a, act.s("decision"), act.at("option"))?,
        "not-promised" => a.list_mut("notPromised").extend(act.list("items").iter().cloned()),
        t => return Err(format!("unknown action {t}")),
    }
    Ok(a)
}

/// The answer to a decision raised after the extraction (a contradiction in the spec) changes what is promised: it
/// becomes an intent, approved like any other.
fn answer(a: &mut J, id: &str, option: &J) -> Fail<()> {
    let k = a.list("decisions").iter().position(|x| x.s("id") == id).ok_or(format!("Unknown decision {id}"))?;
    let d = &mut a["decisions"][k];
    let n = option.as_u64().map(|n| n as usize).filter(|n| *n < d.list("options").len()).ok_or(format!("Option {} out of range for {id}", compact(option)))?;
    d.put("chosen", n);
    if d.s("origin") == "extraction" {
        return Ok(());
    }
    let o = &d["options"][n];
    let more = if o.filled("consequence") { format!(" ({})", o.s("consequence")) } else { String::new() };
    let statement = format!("{} Decided: {}{more}.", d.s("question"), o.s("label"));
    let list = a.list_mut("intents");
    let i = list.iter().position(|x| x.s("decisionId") == id).unwrap_or(list.len());
    if i == list.len() {
        let source = json!({ "quote": "", "start": 0, "end": 0 });
        list.push(json!({ "id": format!("I{}", i + 1), "statement": "", "kind": "behavior", "provability": "formal", "source": source, "status": "proposed", "decisionId": id }));
    }
    let it = &mut list[i];
    it.put("statement", statement);
    it.put("status", "proposed");
    it.put("reviewNote", format!("answer to decision {id}"));
    it.drop_key("approvals");
    it.drop_key("originalStatement");
    Ok(())
}

pub fn required_approvals(a: &J) -> u64 {
    a.at("policy").at("requiredApprovals").as_u64().unwrap_or(1).max(1)
}

/// The approvals an intent has: one given with no name counts as one.
pub fn approval_count(it: &J) -> u64 {
    match it.s("status") {
        "approved" | "amended" if it.has("approvals") => it.list("approvals").len() as u64,
        "approved" | "amended" => 1,
        _ => 0,
    }
}

/// What blocks the approval: an intent not reviewed by enough people, a decision with no answer.
pub fn pending(a: &J) -> Vec<String> {
    let need = required_approvals(a);
    let mut out = vec![];
    for it in a.list("intents") {
        let n = approval_count(it);
        if it.s("status") == "proposed" && !it.filled("approvals") {
            out.push(format!("{} not reviewed", it.s("id")));
        } else if it.s("status") != "rejected" && n < need {
            out.push(format!("{} needs {} more approval(s)", it.s("id"), need - n));
        }
    }
    out.extend(a.list("decisions").iter().filter(|d| !d.has("chosen")).map(|d| format!("{} unanswered: {}", d.s("id"), d.s("question"))));
    out
}

pub fn reopen(a: &J) -> J {
    let mut a = a.clone();
    a.drop_key("hash");
    a
}

pub fn approve(a: &J) -> Fail<J> {
    let blocks = pending(a);
    if !blocks.is_empty() {
        return invalid("intent artifact", &blocks);
    }
    let a = reopen(a);
    let hash = hash_of(&a);
    Ok(a.with("hash", hash))
}

/// Whether the artifact is as it was approved.
pub fn is_approved(a: &J) -> bool {
    a.filled("hash") && hash_of(&reopen(a)) == a.s("hash")
}

pub fn approved_intents(a: &J) -> Vec<J> {
    let need = required_approvals(a);
    a.list("intents").iter().filter(|x| approval_count(x) >= need).cloned().collect()
}

/// Sends problems of the spec back to the people as decisions with no answer, on a reopened copy.
pub fn raise(a: &J, cards: &[J]) -> J {
    let mut a = reopen(a);
    let list = a.list_mut("decisions");
    let known: Vec<J> = list.iter().map(|d| d["question"].clone()).collect();
    for c in cards.iter().filter(|c| !known.contains(&c["question"])) {
        let mut c = c.clone().with("id", format!("D{}", list.len() + 1));
        c.drop_key("chosen");
        list.push(c);
    }
    a
}

/// Carries a review over to a fresh extraction. An intent that reads the same keeps its verdict; an amendment is applied
/// again when the AI repeats its old reading of the same words. The rest needs a new look.
pub fn carry(previous: &J, next: &J) -> J {
    let mut out = next.clone();
    let norm = |s: &str| flat(s).to_lowercase();
    let reviewed: Vec<&J> = previous.list("intents").iter().filter(|i| i.s("status") != "proposed").collect();
    for it in out.list_mut("intents") {
        let own = norm(it.s("statement"));
        let same = reviewed.iter().find(|p| norm(p.s("statement")) == own);
        let again = |p: &&&J| p.s("status") == "amended" && p.filled("originalStatement") && norm(p.s("originalStatement")) == own && norm(p.at("source").s("quote")) == norm(it.at("source").s("quote"));
        if let Some(p) = same {
            it.put("status", p["status"].clone());
            keep(it, p, &["approvals", "reviewNote", "originalStatement"]);
        } else if let Some(p) = reviewed.iter().find(again) {
            it.put("originalStatement", it["statement"].clone());
            it.put("statement", p["statement"].clone());
            it.put("status", "amended");
            keep(it, p, &["approvals", "reviewNote"]);
        }
    }
    for d in out.list_mut("decisions") {
        let was = previous.list("decisions").iter().find(|p| norm(p.s("question")) == norm(d.s("question"))).and_then(|p| p.at("chosen").as_u64());
        if let Some(n) = was.filter(|n| (*n as usize) < d.list("options").len()) {
            d.put("chosen", n);
        }
    }
    let policy = previous.at("policy").clone();
    out.with_if(!policy.is_null(), "policy", policy)
}

fn keep(to: &mut J, from: &J, keys: &[&str]) {
    for k in keys.iter().filter(|k| from.has(k)) {
        to.put(k, from[*k].clone());
    }
}

// The AI's part ----------------------------------------------------------------------------------------------------

pub fn extract_ask(prose: &str, context: &str) -> Ask {
    let context = if context.is_empty() { String::new() } else { format!("<context>\n{context}\n</context>\n\n") };
    ask!("extract", "artifact", format!("{context}<prose>\n{prose}\n</prose>\n\nIntents are numbered from 0 in the order you list them; decisions reference them by index."))
}

pub fn from_extraction(prose: &str, out: &J) -> Fail<J> {
    let draft = |i: &J| {
        let mut d = json!({ "statement": i["statement"], "kind": i["kind"], "provability": i["provability"], "quote": i["quote"] });
        if !["", "none"].contains(&i.s("beyondProofReason")) {
            d.put("beyondProofReason", i["beyondProofReason"].clone());
        }
        d
    };
    let card = |d: &J| {
        let ids: Vec<String> = d.list("intentIndexes").iter().map(|n| format!("I{}", n.as_i64().unwrap_or(-1) + 1)).collect();
        json!({ "intentIds": ids, "question": d["question"], "options": d["options"], "recommended": d["recommended"] })
    };
    create(prose, &out.list("intents").iter().map(draft).collect::<Vec<_>>(), &out.list("decisions").iter().map(card).collect::<Vec<_>>(), out.at("notPromised"))
}

pub fn derive_ask(a: &J, model: &J) -> Fail<Ask> {
    if !a.filled("hash") {
        return Err("approve() the artifact before deriving proofs".into());
    }
    let mut intents = approved_intents(a);
    for i in &mut intents {
        let reason = i.at("beyondProofReason").clone();
        *i = json!({ "id": i["id"], "statement": i["statement"], "kind": i["kind"], "provability": i["provability"] }).with_if(!reason.is_null(), "beyondProofReason", reason);
    }
    let answered = |d: &J| {
        let n = if d.has("chosen") { d.at("chosen") } else { d.at("recommended") }.as_u64().unwrap_or(0) as usize;
        let label = d.list("options").get(n).map(|o| o["label"].clone());
        json!({ "question": d["question"] }).with_if(label.is_some(), "answer", label)
    };
    let decisions: Vec<J> = a.list("decisions").iter().map(answered).collect();
    Ok(ask!("derive", "plan", pretty(&json!({ "model": model, "approvedIntents": intents, "decisions": decisions, "notPromised": a["notPromised"] }))))
}

fn read(model: &J) -> Fail<Model> {
    serde_json::from_value(model.clone()).map_err(|e| format!("model {}: {e}", model.s("name")))
}

/// JSON given as a text, or as it is.
fn parsed(at: &str, v: &J) -> Fail<J> {
    match v {
        J::String(s) => serde_json::from_str(s).map_err(|_| format!("{at}: not valid JSON: {s}")),
        v => Ok(v.clone()),
    }
}

/// The plan of a derivation's answer, its expressions parsed and checked against the model.
pub fn plan_from(a: &J, model: &J, out: &J) -> Fail<J> {
    let m = read(model)?;
    let expr = |at: String, v: &J| -> Fail<J> {
        let e = parsed(&at, v)?;
        let errs = lsl::problems(&e, &m.inputs, &m.outputs, &m.defs, &at);
        if errs.is_empty() { Ok(e) } else { Err(errs.join("; ")) }
    };
    let mut clauses = vec![];
    for c in out.list("clauses") {
        let id = c.s("id");
        let mut x = json!({ "id": id, "intentIds": c["intentIds"], "description": c["description"] });
        if c.has("requires") && !c.at("requires").as_str().is_some_and(|s| trim(s).is_empty()) {
            x.put("requires", expr(format!("{id}.requires"), &c["requires"])?);
        }
        x.put("ensures", expr(format!("{id}.ensures"), &c["ensures"])?);
        clauses.push(x.with_if(c.filled("assumes"), "assumes", c.at("assumes").clone()));
    }
    let mut scenarios = vec![];
    for s in out.list("scenarios") {
        let id = s.s("id");
        let mut x = json!({ "id": id, "intentIds": s["intentIds"], "given": s["given"], "when": s["when"], "then": s["then"] });
        x.put("input", parsed(&format!("{id}.input"), s.at("inputJson"))?);
        x.put("expect", expr(format!("{id}.expect"), &s["expect"])?);
        scenarios.push(x);
    }
    let or = |k: &str| J::from(out.list(k).to_vec());
    Ok(json!({ "lastro": "proof-plan/v0", "artifactHash": a["hash"], "model": model, "clauses": clauses, "assumptions": or("assumptions"), "scenarios": scenarios, "beyondProof": or("beyondProof") }))
}

pub fn gap_ask(a: &J, plan: &J, source: &str) -> Ask {
    let intents: Vec<J> = approved_intents(a).iter().map(|i| json!({ "id": i["id"], "statement": i["statement"] })).collect();
    let clauses: Vec<J> = plan.list("clauses").iter().map(|c| json!({ "id": c["id"], "intentIds": c["intentIds"], "description": c["description"], "formal": formal(c, "", " => ") })).collect();
    let trusted: Vec<J> = plan.list("assumptions").iter().map(|x| json!({ "id": x["id"], "piece": x["piece"], "contract": x["contract"] })).collect();
    ask!("gap-review", "gap-review", pretty(&json!({ "approvedIntents": intents, "clauses": clauses, "trustedPieces": trusted, "beyondProof": plan["beyondProof"], "code": source })))
}

fn shown(e: &J) -> String {
    notation::parse(e).map(|e| lsl::show(&e)).unwrap_or_default()
}

fn formal(c: &J, before: &str, after: &str) -> String {
    let when = if c.has("requires") { format!("{before}{}{after}", shown(&c["requires"])) } else { String::new() };
    when + &shown(&c["ensures"])
}

// The plan ---------------------------------------------------------------------------------------------------------

/// `{errors, uncovered}`: what is wrong with a plan, and the approved intents with no obligation.
pub fn check_plan(a: &J, plan: &J) -> Fail<J> {
    let mut errors = vec![];
    if !is_approved(a) {
        errors.push("artifact is not approved or was modified after approve()".into());
    }
    if plan.at("artifactHash") != a.at("hash") {
        let or = |h: &str| if h.is_empty() { "undefined".to_string() } else { h.into() };
        errors.push(format!("plan was derived from {}, artifact is {}", or(plan.s("artifactHash")), or(a.s("hash"))));
    }
    let approved: Vec<String> = approved_intents(a).iter().map(|i| i.s("id").into()).collect();
    let refs = |at: &str, ids: Vec<String>, errors: &mut Vec<String>| {
        if ids.is_empty() {
            errors.push(format!("{at}: must reference at least one intent"));
        }
        for id in ids.iter().filter(|id| !approved.contains(id)) {
            let known = a.list("intents").iter().any(|i| i.s("id") == id);
            errors.push(if known { format!("{at}: intent {id} was not approved (rejected intents must not be built)") } else { format!("{at}: unknown intent {id}") });
        }
    };
    let model = read(plan.at("model"))?;
    let problems = |e: &J, at: String| lsl::problems(e, &model.inputs, &model.outputs, &model.defs, &at);
    if model.outputs.is_empty() {
        errors.push("model has no outputs".into());
    }
    for name in plan.at("model").at("defs").keys() {
        let d = &model.defs[&name];
        let params: Vec<&str> = d.params.iter().map(String::as_str).collect();
        errors.extend(lsl::validate_in(&d.body, &model.inputs, &model.outputs, &model.defs, &format!("def {name}"), &params));
    }
    let mut seen: Vec<String> = vec![];
    let mut once = |id: &str, errors: &mut Vec<String>| {
        if seen.iter().any(|x| x == id) {
            errors.push(format!("duplicate id {id}"));
        }
        seen.push(id.into());
    };
    let has = |list: &str, id: &String| plan.list(list).iter().any(|x| x.s("id") == id);
    for c in plan.list("clauses") {
        let id = c.s("id");
        once(id, &mut errors);
        refs(id, c.strs("intentIds"), &mut errors);
        if c.has("requires") {
            errors.extend(problems(&c["requires"], format!("{id}.requires")));
        }
        errors.extend(problems(&c["ensures"], format!("{id}.ensures")));
        errors.extend(c.strs("assumes").iter().filter(|t| !has("assumptions", t)).map(|t| format!("{id}: unknown assumption {t}")));
    }
    for x in plan.list("assumptions") {
        let id = x.s("id");
        once(id, &mut errors);
        refs(id, x.strs("intentIds"), &mut errors);
        errors.extend(x.strs("checkedBy").iter().filter(|s| !has("scenarios", s)).map(|s| format!("{id}: checkedBy unknown scenario {s}")));
    }
    for s in plan.list("scenarios") {
        let id = s.s("id");
        once(id, &mut errors);
        refs(id, s.strs("intentIds"), &mut errors);
        errors.extend(problems(&s["expect"], format!("{id}.expect")));
        for k in plan["model"].at("inputs").keys() {
            match s.at("input").get(&k) {
                None => errors.push(format!("{id}: input '{k}' missing")),
                Some(v) if !in_domain(v, &model.inputs[&k]) => errors.push(format!("{id}: input '{k}'={} outside its domain", compact(v))),
                _ => {}
            }
        }
    }
    for b in plan.list("beyondProof") {
        let at = format!("beyondProof({})", b.s("intentId"));
        refs(&at, vec![b.s("intentId").into()], &mut errors);
        if !REASONS.contains(&b.s("reason")) {
            errors.push(format!("{at}: unknown reason {}", b.s("reason")));
        }
    }
    let uncovered: Vec<&String> = approved
        .iter()
        .filter(|i| !["clauses", "assumptions", "scenarios"].iter().any(|k| plan.list(k).iter().any(|x| x.strs("intentIds").contains(i))) && !plan.list("beyondProof").iter().any(|b| b.s("intentId") == *i))
        .collect();
    Ok(json!({ "errors": errors, "uncovered": uncovered }))
}

pub fn in_domain(v: &J, d: &Domain) -> bool {
    serde_json::from_value(v.clone()).is_ok_and(|v| d.contains(&v))
}

/// The approved intents with no obligation, or every error of the plan.
pub fn validate_plan(a: &J, plan: &J) -> Fail<J> {
    let r = check_plan(a, plan)?;
    if r.filled("errors") { invalid("proof plan", &r.strs("errors")) } else { Ok(r["uncovered"].clone()) }
}

// What a run came to -----------------------------------------------------------------------------------------------

/// The engine's report as the SDKs give it, bound to the artifact and the plan it checked. A model's labels are never
/// part of a hash.
pub fn report(a: &J, plan: &J, r: &J) -> J {
    let mut bare = plan.clone();
    for t in ["inputs", "outputs"] {
        for k in plan["model"].at(t).keys() {
            bare["model"][t][&k].drop_key("label");
        }
    }
    let mut out = json!({ "lastro": "verification-report/v0", "artifactHash": a["hash"], "planHash": hash_of(&bare) });
    for (k, v) in r.as_object().into_iter().flatten() {
        out.put(k, v.clone());
    }
    out.with("assumptions", plan["assumptions"].clone()).with("beyondProof", plan["beyondProof"].clone()).with("notPromised", a["notPromised"].clone())
}

/// What each clause says of one run: `if-part-false`, `holds`, `fails` or `error`.
pub fn explain(plan: &J, input: &J, output: &J) -> Fail<Vec<J>> {
    let defs = read(plan.at("model"))?.defs;
    let env = |v: &J| serde_json::from_value(v.clone()).unwrap_or_default();
    let (input, output) = (env(input), env(output));
    let ctx = lsl::Ctx { input: &input, output: &output, defs: &defs };
    let holds = |e: &J| -> Fail<bool> { lsl::holds(&notation::parse(e)?, &ctx).map_err(|e| e.to_string()) };
    let status = |c: &J| -> Fail<&str> {
        if c.has("requires") && !holds(&c["requires"])? {
            return Ok("if-part-false");
        }
        Ok(if holds(&c["ensures"])? { "holds" } else { "fails" })
    };
    Ok(plan.list("clauses").iter().map(|c| match status(c) {
        Ok(s) => json!({ "clauseId": c["id"], "status": s }),
        Err(e) => json!({ "clauseId": c["id"], "status": "error", "error": e }),
    }).collect())
}

fn by<'a>(list: &'a [J], key: &str, id: &str) -> &'a J {
    static NONE: J = J::Null;
    list.iter().find(|x| x.s(key) == id).unwrap_or(&NONE)
}

/// Each clause and scenario the code broke, with the input that shows it.
pub fn failures(plan: &J, report: &J) -> Vec<J> {
    let mut out = vec![];
    for r in report.list("clauses").iter().filter(|r| r.s("verdict") == "violated" && r.has("counterexample")) {
        let (c, x) = (by(plan.list("clauses"), "id", r.s("clauseId")), &r["counterexample"]);
        let formal = formal(c, "requires ", "; ensures ");
        let formal = if c.has("requires") { formal } else { format!("ensures {formal}") };
        out.push(
            json!({ "kind": "clause", "id": c["id"], "intentIds": c["intentIds"], "description": c["description"], "formal": formal, "input": x["input"], "output": x["output"] })
                .with_if(x.has("error"), "error", x.at("error").clone()),
        );
    }
    for r in report.list("scenarios").iter().filter(|r| r.s("status") == "failed") {
        let s = by(plan.list("scenarios"), "id", r.s("scenarioId"));
        let description = format!("given {}, when {}, then {}", s.s("given"), s.s("when"), s.s("then"));
        out.push(json!({ "kind": "scenario", "id": s["id"], "intentIds": s["intentIds"], "description": description, "formal": format!("expect {}", shown(&s["expect"])), "input": s["input"], "output": r.at("output") }));
    }
    out
}

/// The failures as a brief for whoever writes the code.
pub fn feedback(proof: &J) -> String {
    let gaps = proof.strs("specGaps");
    if !proof.filled("failures") {
        return "Every proof passes.".to_string() + &if gaps.is_empty() { String::new() } else { format!(" Spec gaps for the team: {}", gaps.join("; ")) };
    }
    let line = |f: &J| format!("- {} ({}): {}\n  {}\n  counterexample: {} {}", f.s("id"), f.strs("intentIds").join(", "), f.s("description"), f.s("formal"), compact(&f["input"]), super::summary::answered(f));
    let mut l = vec!["The implementation breaks these proof obligations. Fix the code so each holds for every input, without breaking the others:".to_string()];
    l.extend(proof.list("failures").iter().map(line));
    l.join("\n")
}

/// What is wrong with the spec itself, for the people who wrote it.
pub fn spec_gaps(report: &J) -> Vec<String> {
    let weak = report.list("clauses").iter().filter(|r| ["vacuous", "weak"].contains(&r.s("verdict"))).map(|r| trim(&format!("{} is {}: {}", r.s("clauseId"), r.s("verdict"), r.s("note"))).to_string());
    let gaps = report.list("intents").iter().filter(|i| i.s("verdict") == "gap").map(|i| format!("{} has no proof obligation", i.s("intentId")));
    weak.chain(gaps).chain(report.list("decisions").iter().map(|d| format!("Contradiction: {}", d.s("question")))).collect()
}

/// The receipt: what was proved, what was trusted, what is only evidenced and where proof stops.
pub fn receipt(report: &J, plan: &J) -> Fail<String> {
    let label = |v: &str| match v {
        "proved" => "✅ Proved",
        "proved-under-assumptions" => "🟢 Proved under assumptions",
        "evidenced" => "🟡 Evidenced (confidence)",
        "violated" => "❌ Violated",
        "beyond-proof" => "⚪ Beyond proof",
        _ => "🕳️ Gap",
    };
    let n = |x: &J, k: &str| compact(x.at(k));
    let short = |k: &str| slice16(report.s(k), 19).to_string();
    let s = report.at("summary");
    let c = report.at("coverage");
    let mut l = vec![
        format!("# Lastro receipt — {}", report.s("model")),
        String::new(),
        format!("**Result:** {}  ", if report.filled("ok") { "✅ OK" } else { "❌ Not accepted" }),
        format!("Proved: {} · Under assumptions: {} · Evidenced: {} · Beyond proof: {} · Violated: {} · Gaps: {}", n(s, "proved"), n(s, "proved-under-assumptions"), n(s, "evidenced"), n(s, "beyond-proof"), n(s, "violated"), n(s, "gap")),
        String::new(),
        format!("Intents: `{}…` · Plan: `{}…`", short("artifactHash"), short("planHash")),
        format!("Checked by: `{}` · coverage {}/{} inputs · table `{}…`", report.s("engine"), n(c, "rows"), if c.has("space") { n(c, "space") } else { "∞".into() }, short("tableDigest")),
        String::new(),
    ];
    let mut add = |x: &[&str]| l.extend(x.iter().map(|x| x.to_string()));
    add(&["## Intents", "", "| Intent | Verdict | Evidence | Confidence | Backed by |", "|---|---|---|---|---|"]);
    for i in report.list("intents") {
        let refs = [i.strs("clauses"), i.strs("assumptions"), i.strs("scenarios")].concat().join(", ");
        let sure = i.at("confidence").as_f64().unwrap_or(0.0);
        let conf = if i.s("verdict").starts_with("proved") { "proof".into() } else if sure > 0.0 { format!("{:.1}%", sure * 100.0) } else { "—".into() };
        add(&[&format!("| **{}** {} | {} | {} | {conf} | {} |", i.s("intentId"), i.s("statement").replace('|', "\\|"), label(i.s("verdict")), i.strs("evidence").join(" + "), if refs.is_empty() { "—" } else { &refs })]);
    }
    let notes: Vec<String> = report.list("intents").iter().flat_map(|i| i.strs("notes").into_iter().map(|n| format!("- **{}**: {n}", i.s("intentId")))).collect();
    if !notes.is_empty() {
        add(&[""]);
        notes.iter().for_each(|n| add(&[n]));
    }
    add(&["", "## Formal clauses", ""]);
    for r in report.list("clauses") {
        let checked = n(r, "checked");
        let how = match r.s("method") {
            "exhaustive" => format!("exhaustive over {checked} applicable inputs"),
            "sampling" => format!("{checked} applicable samples; failure rate ≤ {:.2}% (95%)", r.at("failureRateUpperBound95").as_f64().unwrap_or(1.0) * 100.0),
            "traces" => format!("{checked} real traces"),
            "none" => "not run".into(),
            "cases" => format!("{checked} of the application's test cases, and nothing else"),
            "conflict" => "Z3 and cvc5 contradict each other".into(),
            m => {
                let tool = match m {
                    "z3" => "Z3",
                    "lean" => "Lean 4",
                    m => m,
                };
                format!("decided by {tool} on the model's definition; the code agreed with it on {checked} inputs")
            }
        };
        let m = r.at("mutants");
        let killed = if m.is_null() { String::new() } else { format!(" · mutants killed {}/{}", n(m, "killed"), n(m, "total")) };
        add(&[&format!("- **{}** `{}` ({}) — {how}{killed}", r.s("clauseId"), r.s("verdict"), r.s("evidence"))]);
        let c = by(plan.list("clauses"), "id", r.s("clauseId"));
        if !c.is_null() {
            let check = json!({ "kind": "clause" }).with_if(c.has("requires"), "requires", c.at("requires").clone()).with("ensures", c["ensures"].clone());
            let page = notation::render(&json!({ "id": c["id"], "model": plan["model"]["name"], "check": check }), &plan["model"])?;
            add(&[&format!("  - {}", c.s("description")), "", "  ```"]);
            page.s("text").split('\n').for_each(|x| add(&[&format!("  {x}")]));
            add(&["  ```", ""]);
        }
        let x = r.at("counterexample");
        if !x.is_null() {
            let (what, v) = if x.has("error") { ("error", x.at("error")) } else { ("output", x.at("output")) };
            add(&[&format!("  - Counterexample: input `{}` → {what} `{}`", n(x, "input"), compact(v))]);
        }
        let t = r.at("traceViolation");
        if !t.is_null() {
            let from = if t.filled("ref") { format!(" ({})", t.s("ref")) } else { String::new() };
            add(&[&format!("  - Violating trace{from}: `{}`", n(t, "input"))]);
        }
        if r.filled("note") {
            add(&[&format!("  - Note: {}", r.s("note"))]);
        }
    }
    if report.filled("scenarios") {
        add(&["", "## Scenarios (empirical evidence, not proof)", ""]);
        for r in report.list("scenarios") {
            let s = by(plan.list("scenarios"), "id", r.s("scenarioId"));
            let said = if s.is_null() { String::new() } else { format!("Given {}; when {}; then {}", s.s("given"), s.s("when"), s.s("then")) };
            let error = if r.filled("error") { format!(" — {}", r.s("error")) } else { String::new() };
            add(&[&format!("- **{}** {} {said}{error}", r.s("scenarioId"), if r.s("status") == "passed" { "✅" } else { "❌" })]);
        }
    }
    if report.filled("assumptions") {
        add(&["", "## Trusted pieces", ""]);
        for a in report.list("assumptions") {
            let test = |id: String| match by(report.list("scenarios"), "scenarioId", &id).s("status") {
                "" => format!("{id} (planned)"),
                "passed" => format!("{id} ✅"),
                _ => format!("{id} ❌"),
            };
            let tests = a.strs("checkedBy").into_iter().map(test).collect::<Vec<_>>().join(", ");
            add(&[
                &format!("- **{}** `{}`: {}", a.s("id"), a.s("piece"), a.s("contract")),
                &format!("  - You accept: {}", a.s("youAccept")),
                &format!("  - If it's wrong: {}", a.s("ifWrong")),
                &format!("  - Checked by: {}", if tests.is_empty() { "no test" } else { &tests }),
            ]);
        }
    }
    if report.filled("beyondProof") {
        add(&["", "## Where proof stops", ""]);
        report.list("beyondProof").iter().for_each(|b| add(&[&format!("- **{}** ({}): {}", b.s("intentId"), b.s("reason"), b.s("note"))]));
    }
    if report.filled("notPromised") {
        add(&["", "## Not promised", ""]);
        report.strs("notPromised").iter().for_each(|x| add(&[&format!("- {x}")]));
    }
    if report.filled("decisions") {
        add(&["", "## Pending decisions (spec contradictions)", ""]);
        report.list("decisions").iter().for_each(|d| add(&[&format!("- **{}** {}", d.s("id"), d.s("question"))]));
    }
    Ok(l.join("\n") + "\n")
}

/// Every variable an expression reads, once.
pub fn free_vars(e: &Expr) -> Vec<String> {
    let mut out = if let Expr::Var { var } = e { vec![var.clone()] } else { vec![] };
    out.extend(e.children().into_iter().flat_map(free_vars));
    unique(out)
}
