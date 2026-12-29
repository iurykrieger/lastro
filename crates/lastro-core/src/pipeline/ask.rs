//! What Lastro asks of an AI: the instructions, the answer's schema and the request itself, the same for every host. The
//! host sends it to the AI the application chose, or hands it to the agent that called Lastro.

use super::catalog::io_models;
use super::derive::condition_lines;
use super::proposal::{affect_of, affects_of, feature_slug, forward_intents, passed_proofs};
use super::{notation, summary, Fail};
use crate::js::{compact, json, pretty, sha256_hex, Get, Set, J};
use crate::lsl;

/// One request.
pub struct Ask {
    pub step: &'static str,
    pub system: &'static str,
    /// The answer's JSON schema, as text.
    pub schema: &'static str,
    pub user: String,
}

macro_rules! ask {
    ($step:literal, $file:literal, $user:expr) => {
        Ask { step: $step, system: include_str!(concat!("../text/", $file, ".md")), schema: include_str!(concat!("../text/", $file, ".schema.json")), user: $user }
    };
}
pub(crate) use ask;

/// What a step tells the AI, before what each request adds.
pub fn instructions(step: &str) -> Fail<Ask> {
    Ok(match step {
        "propose" => ask!("extract", "propose", String::new()),
        "recombine" => ask!("extract", "recombine", String::new()),
        "derive" => ask!("derive", "derive", String::new()),
        "derive-features" => ask!("derive", "derive-features", String::new()),
        "quotes" => ask!("derive", "quotes", String::new()),
        "survey" => ask!("survey", "survey", String::new()),
        "surfaces" => ask!("survey", "surfaces", String::new()),
        "demonstrate" => ask!("demonstrate", "demonstrate", String::new()),
        "artifact" => ask!("extract", "artifact", String::new()),
        "plan" => ask!("derive", "plan", String::new()),
        "gap-review" => ask!("gap-review", "gap-review", String::new()),
        _ => return Err(format!("no step {step}")),
    })
}

impl Ask {
    pub fn schema(&self) -> J {
        serde_json::from_str(self.schema).expect("the schema is JSON")
    }

    /// The request a handoff writes, with the instructions in the project's language, and the name of its files.
    pub fn handoff(&self, system: &str) -> (String, J) {
        let request = json!({ "step": self.step, "system": system, "user": self.user, "schema": self.schema() });
        (format!("{}-{}", self.step, &sha256_hex(compact(&request))[..12]), request)
    }
}

fn shown(e: &J) -> String {
    notation::parse(e).map(|e| lsl::show(&e)).unwrap_or_default()
}

fn proofs_shown<'a>(proofs: impl Iterator<Item = &'a J>) -> J {
    let formal = |x: &J| {
        let c = x.at("check");
        match c.s("kind") {
            "clause" if c.has("requires") => format!("{} => {}", shown(c.at("requires")), shown(c.at("ensures"))),
            "clause" => shown(c.at("ensures")),
            "scenario" => format!("{} => {}", compact(c.at("input")), shown(c.at("expect"))),
            _ => summary::formal_of(x),
        }
    };
    proofs.map(|x| json!({ "id": x["id"], "name": x["name"], "description": x["description"], "formal": formal(x) })).collect()
}

/// The feature with this id, or null.
fn feature<'a>(features: &'a [J], id: &str) -> &'a J {
    features.iter().find(|f| f.s("id") == id).unwrap_or(&J::Null)
}

/// Told with the reviewed intents, only when a proposal is extracted again.
const REVIEWED: &str = "<reviewed-intents> lists the intents of the previous extraction that a reviewer already reviewed. Repeat each approved or amended intent word for word (same slug, name, description, affected features and how, quote, kinds and views) whenever the edited prose does not change what it promises; change it only where the prose changed its meaning. Keep the features in the same order as before.";

/// Told only when a person corrected the problem: the correction stays while the reading does.
const PROBLEM: &str = "<previous-problem> is the problem as the previous extraction read it. Repeat it word for word as the answer's problem, unless the edited prose changed which problem the change solves.";

/// The intents reviewed in the previous extraction, as the request shows them.
pub fn reviewed_intents(p: &J) -> J {
    let affected = |a: &&J| {
        let s = a.at("sentence");
        json!({ "change": a["change"], "feature": feature_slug(p, a.s("feature")) })
            .with_if(!s.is_null(), "sentenceBefore", s.at("before").clone())
            .with_if(!s.is_null(), "sentenceAfter", s.at("after").clone())
    };
    let one = |i: &J| {
        json!({ "slug": i["slug"], "status": i["status"], "description": i["description"], "affects": affects_of(i).iter().map(affected).collect::<J>(), "quote": i.at("source").at("quote") })
            .with_if(i.filled("kinds"), "kinds", i.at("kinds").clone())
            .with_if(i.filled("views"), "views", i.at("views").clone())
    };
    p.list("intents").iter().filter(|i| i.s("status") != "proposed").map(one).collect()
}

/// The models a view may name, with their fields, by name.
pub fn view_models(models: &J) -> J {
    let plain = io_models(models);
    plain.sorted_keys().iter().map(|k| json!({ "name": k, "inputs": plain[k].at("inputs").keys(), "outputs": plain[k].at("outputs").keys() })).collect()
}

/// The extract step: prose against the features. `previous` is the proposal it is read again for, or null.
pub fn propose(prose: &str, features: &[J], previous: &J, models: &J) -> Ask {
    let slug = |id: String| feature(features, &id).get("slug").and_then(J::as_str).map_or(id.clone(), String::from);
    let case = |f: &J| {
        json!({ "slug": f["slug"], "name": f["name"], "description": f["description"] })
            .with_if(f.filled("surfaces"), "surfaces", f.at("surfaces").clone())
            .with_if(f.filled("dependsOn"), "dependsOn", f.strs("dependsOn").into_iter().map(slug).collect::<J>())
            .with_if(f.filled("proofs"), "proofs", proofs_shown(f.list("proofs").iter()))
    };
    let mut user = String::new();
    let reviewed = reviewed_intents(previous);
    if reviewed != json!([]) {
        user += &format!("{REVIEWED}\n\n<reviewed-intents>\n{}\n</reviewed-intents>\n\n", pretty(&reviewed));
    }
    let problem = previous.at("problem");
    if problem.filled("by") {
        user += &format!("{PROBLEM}\n\n<previous-problem>\n{}\n</previous-problem>\n\n", if problem.has("original") { problem.s("original") } else { problem.s("text") });
    }
    user += &format!("<features>\n{}\n</features>", pretty(&features.iter().map(case).collect()));
    let fields = view_models(models);
    if fields != json!([]) {
        user += &format!("\n\n<models>\n{}\n</models>", pretty(&fields));
    }
    ask!("extract", "propose", user + &format!("\n\n<prose>\n{prose}\n</prose>"))
}

/// Asks for a stale feature description again, from the intents that still apply to it.
pub fn recombine(p: &J, f: &str, instructions: Option<&str>) -> Fail<Ask> {
    let c = p.list("features").iter().find(|c| c.s("feature") == f || c.s("slug") == f).ok_or_else(|| format!("{f} is not touched by {}", p.s("id")))?;
    let mine = c.strs("intents");
    let one = |i: &J| json!({ "id": i["id"], "change": affect_of(i, c.s("feature")).map_or(&i["change"], |a| &a["change"]), "description": i["description"] });
    let intents: J = p.list("intents").iter().filter(|i| mine.iter().any(|m| m == i.s("id")) && i.s("status") != "rejected").map(one).collect();
    let user = json!({ "feature": c["feature"], "name": c["name"], "before": c.s("before"), "intents": intents }).with_if(instructions.is_some_and(|s| !s.is_empty()), "instructions", instructions);
    Ok(ask!("extract", "recombine", pretty(&user)))
}

/// The derive step of a proposal's approved intents.
pub fn derive(p: &J, features: &[J], models: &J, subjects: &[String]) -> Ask {
    let forward = forward_intents(p);
    let touched: Vec<&str> = forward.iter().flat_map(|i| affects_of(i)).map(|a| a.s("feature")).collect();
    let intent = |i: &&J| {
        json!({ "id": i["id"], "description": i["description"], "provability": i["provability"] })
            .with_if(i.filled("beyondProofReason"), "beyondProofReason", i.at("beyondProofReason").clone())
            .with("affects", affects_of(i).iter().map(|a| json!({ "change": a["change"], "feature": a["feature"], "replaces": a["replaces"] })).collect::<J>())
    };
    let change = |c: &J| json!({ "id": c["feature"], "change": c["change"], "name": c["name"], "before": c.s("before"), "after": c.s("after"), "proofs": proofs_shown(feature(features, c.s("feature")).list("proofs").iter()) });
    let decision = |d: &J| {
        let chosen = if d.has("chosen") { d.at("chosen") } else { d.at("recommended") };
        let label = chosen.as_u64().and_then(|n| d.list("options").get(n as usize)).map(|o| o["label"].clone());
        json!({ "question": d["question"] }).with_if(label.is_some(), "answer", label)
    };
    let user = json!({
        "models": models, "subjects": subjects, "approvedIntents": forward.iter().map(intent).collect::<J>(),
        "features": p.list("features").iter().filter(|c| touched.contains(&c.s("feature"))).map(change).collect::<J>(),
        "decisions": p.list("decisions").iter().map(decision).collect::<J>(), "notPromised": p["notPromised"],
    });
    ask!("derive", "derive", pretty(&user))
}

/// The derive step of established features: `targets` are ids.
pub fn derive_features(targets: &[String], features: &[J], models: &J, subjects: &[String]) -> Ask {
    let wanted = |f: &J| targets.iter().any(|t| t == f.s("id"));
    let user = json!({
        "models": models, "subjects": subjects,
        "featuresToProve": targets.iter().map(|t| feature(features, t)).map(|f| json!({ "id": f["id"], "name": f["name"], "description": f["description"] })).collect::<J>(),
        "provenFeatures": features.iter().filter(|f| !wanted(f) && passed_proofs(f).next().is_some()).map(|f| json!({ "id": f["id"], "name": f["name"], "proofs": proofs_shown(passed_proofs(f)) })).collect::<J>(),
    });
    ask!("derive", "derive-features", pretty(&user))
}

/// The derive step's quotes for the proofs that have none (see [`super::derive::quote_targets`]).
pub fn quotes(targets: &[J]) -> Ask {
    let one = |t: &J| json!({ "proof": t["proof"]["id"], "text": t["text"], "conditions": condition_lines(&t["proof"]) });
    ask!("derive", "quotes", pretty(&json!({ "proofs": targets.iter().map(one).collect::<J>() })))
}
