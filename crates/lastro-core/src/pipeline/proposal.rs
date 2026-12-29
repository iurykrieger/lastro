//! Proposals: from the extraction's answer to an approved change.
//!
//! ```text
//! prose -> PROPOSAL -extract-> INTENTS (add, modify, remove a feature) -> review -> approval (a hash)
//!       -derive-> PROOFS (pending) -> code, by anyone -> prove (with every feature's proofs) -> apply
//! ```
//!
//! The AI's answers come in through [`from_extraction`] and [`crate::pipeline::derive`], which check them before
//! anything is kept.

use super::catalog::{self, check_views, io_models, is_intent_kind, kind_names, merge_links, ordered_kinds, put_links, surface_problems, BEYOND_PROOF_REASONS};
use super::{refuse, Fail};
use crate::js::{canonical, flat, hash_of, is_slug, js_space, json, locale_cmp, trim, unique, Get, Set, J};

pub const CHANGE_KINDS: [&str; 3] = ["add", "modify", "remove"];

/// The slug inside a prefixed id (`F-extract-intents` -> `extract-intents`).
pub fn slug_of_id(id: &str) -> &str {
    if id.len() > 2 && id.as_bytes()[0].is_ascii_uppercase() && id.as_bytes()[1] == b'-' { &id[2..] } else { id }
}

/// A proof's id: its slug and the feature it guards.
pub fn proof_id(slug: &str, feature: &str) -> String {
    format!("P-{slug}.{feature}")
}

/// A feature's passed proofs: its regression tests. Pending and failed ones are not.
pub fn passed_proofs(f: &J) -> impl Iterator<Item = &J> {
    f.list("proofs").iter().filter(|p| p.s("status") == "passed")
}

/// The hash over the features without their proofs: what the prose was read against.
pub fn baseline_of(features: &[J]) -> String {
    let mut sorted: Vec<&J> = features.iter().collect();
    sorted.sort_by(|a, b| locale_cmp(a.s("id"), b.s("id")));
    hash_of(&sorted.iter().map(|f| json!({ "id": f["id"], "slug": f["slug"], "name": f["name"], "description": f["description"] })).collect())
}

/// How proposals are reviewed, from the configuration's `review`.
pub fn read_policy(config: &J) -> J {
    let r = config.at("review");
    let approvals = r.at("approvals").as_i64().or(config.at("requiredApprovals").as_i64()).unwrap_or(1).max(1);
    json!({ "approvals": approvals, "submitterCanApprove": r.at("submitterCanApprove").as_bool().unwrap_or(true) })
}

fn needed(p: &J) -> usize {
    p.at("policy").at("approvals").as_u64().unwrap_or(1).max(1) as usize
}

fn submitter_can(p: &J) -> bool {
    p.at("policy").at("submitterCanApprove").as_bool().unwrap_or(true)
}

/// Where the prose says it: `{quote, start, end}`, in UTF-16 units. Case and runs of spaces do not count, so a quote
/// with other line breaks is still found.
pub fn anchor(prose: &str, quote: &str) -> Option<J> {
    let span = |from: usize, to: usize| {
        let start = prose[..from].encode_utf16().count();
        json!({ "quote": &prose[from..to], "start": start, "end": start + prose[from..to].encode_utf16().count() })
    };
    if quote.is_empty() {
        return None;
    }
    if let Some(at) = prose.find(quote) {
        return Some(span(at, at + quote.len()));
    }
    let fold = |c: char| c.to_uppercase().next().filter(|_| c.to_uppercase().count() == 1).unwrap_or(c);
    let words: Vec<Vec<char>> = quote.split(js_space).filter(|w| !w.is_empty()).map(|w| w.chars().map(fold).collect()).collect();
    if words.is_empty() {
        return None;
    }
    let text: Vec<(usize, char)> = prose.char_indices().collect();
    let end_at = |k: usize| text.get(k).map_or(prose.len(), |x| x.0);
    (0..text.len()).find_map(|from| {
        let mut k = from;
        for (i, w) in words.iter().enumerate() {
            if i > 0 {
                let before = k;
                while text.get(k).is_some_and(|x| js_space(x.1)) {
                    k += 1;
                }
                if k == before {
                    return None;
                }
            }
            if !w.iter().enumerate().all(|(j, c)| text.get(k + j).is_some_and(|x| fold(x.1) == *c)) {
                return None;
            }
            k += w.len();
        }
        Some(span(end_at(from), end_at(k)))
    })
}

// What an intent affects --------------------------------------------------------------------------------------------

/// Every feature an intent affects, the first one (kept on the intent itself) first.
pub fn affects_of(it: &J) -> Vec<&J> {
    std::iter::once(it).chain(it.list("also")).collect()
}

fn each_affect(it: &mut J, mut f: impl FnMut(&mut J)) {
    f(it);
    if it.has("also") {
        it.list_mut("also").iter_mut().for_each(f);
    }
}

/// How the intent affects one feature.
pub fn affect_of<'a>(it: &'a J, feature: &str) -> Option<&'a J> {
    affects_of(it).into_iter().find(|a| a.s("feature") == feature)
}

fn features_of(it: &J) -> Vec<String> {
    affects_of(it).iter().map(|a| a.s("feature").to_string()).collect()
}


fn pick(a: &J) -> J {
    json!({ "change": a["change"], "feature": a["feature"], "replaces": a["replaces"] }).with_if(a.has("sentence"), "sentence", a.at("sentence").clone())
}

fn intent<'a>(p: &'a J, id: &str) -> &'a J {
    p.list("intents").iter().find(|i| i.s("id") == id).unwrap_or(&J::Null)
}

pub fn list_as<'a>(p: &'a mut J, k: &str) -> impl Iterator<Item = &'a mut J> {
    p.list_mut(k).iter_mut()
}

/// Take features off an intent's list, in the proposal too: a feature's text is stale while other intents change it,
/// and the proposal no longer changes a feature no intent is left on.
fn take_off(p: &mut J, id: &str, features: &[String]) -> Fail<()> {
    let it = list_as(p, "intents").find(|i| i.s("id") == id).expect("an intent of the proposal");
    let all: Vec<J> = affects_of(it).into_iter().map(pick).collect();
    if let Some(f) = features.iter().find(|f| !all.iter().any(|a| a.s("feature") == *f)) {
        return Err(format!("{id} does not affect {f}"));
    }
    let (gone, mut kept): (Vec<J>, Vec<J>) = all.into_iter().partition(|a| features.iter().any(|f| f == a.s("feature")));
    if kept.is_empty() {
        return Err(format!("{id}: an intent affects at least one feature; reject it instead"));
    }
    it.drop_key("sentence");
    it.drop_key("also");
    for (k, v) in kept.remove(0).as_object().into_iter().flatten() {
        it.put(k, v.clone());
    }
    if !kept.is_empty() {
        it.put("also", kept);
    }
    it.list_mut("dropped").extend(gone);
    let rejected: Vec<String> = p.list("intents").iter().filter(|i| i.s("status") == "rejected").map(|i| i.s("id").into()).collect();
    for c in list_as(p, "features").filter(|c| features.iter().any(|f| f == c.s("feature"))) {
        c.list_mut("intents").retain(|i| i != id);
        if c.strs("intents").iter().any(|i| !rejected.contains(i)) {
            c.put("stale", true);
        } else {
            c.drop_key("stale");
        }
    }
    p.list_mut("features").retain(|c| c.filled("intents"));
    Ok(())
}

// Extraction --------------------------------------------------------------------------------------------------------

/// What an extraction is read against.
pub struct Extraction<'a> {
    /// The proposal's id; without one, `P-<slug>` from the answer's slug.
    pub id: Option<&'a str>,
    pub prose: &'a str,
    pub submitted_by: &'a str,
    pub features: &'a [J],
    pub policy: &'a J,
    /// The models views may name.
    pub models: &'a J,
}

/// The surfaces and dependencies of one extracted change: an add takes the ones proposed, a modify keeps the feature's
/// own and adds or removes those the change names, a remove has none.
fn put_changed_links(change: &mut J, entry: &J, existing: Option<&J>, id_of: &dyn Fn(&str) -> Option<String>, problems: &mut Vec<String>, at: &str) {
    let own = existing.cloned().unwrap_or(J::Null);
    let l = entry.at("links");
    let kind = entry.s("change");
    if kind == "remove" {
        return;
    }
    if l.is_null() {
        put_links(change, own.list("surfaces"), &own.strs("dependsOn"));
        return;
    }
    if kind == "add" && (l.filled("removeSurfaces") || l.filled("removeDependsOn")) {
        problems.push(format!("{at}: an add has no surfaces or dependencies to remove"));
        return;
    }
    let mut ids = |k: &str| -> Vec<String> {
        let find = |s: String| id_of(&s).unwrap_or_else(|| {
            problems.push(format!("{at}: depends on unknown feature \"{s}\""));
            s
        });
        l.strs(k).into_iter().map(find).collect()
    };
    let (add, remove) = (ids("addDependsOn"), ids("removeDependsOn"));
    match merge_links(if kind == "add" { &J::Null } else { &own }, l.list("addSurfaces"), &l.strs("removeSurfaces"), &add, &remove) {
        Ok((surfaces, deps)) => {
            problems.extend(surface_problems(&json!({ "id": at, "surfaces": surfaces, "dependsOn": deps })));
            put_links(change, &surfaces, &deps);
        }
        Err(e) => problems.push(format!("{at}: {e}")),
    }
}

/// The proposal an extraction's answer makes, or every problem found in it. Features are named by slug in the answer.
/// `warnings` gets one line per view left out.
pub fn from_extraction(input: &Extraction, out: &J, warnings: &mut Vec<String>) -> Fail<J> {
    let features = input.features;
    let slug = out.s("slug");
    let id = input.id.map_or_else(|| format!("P-{slug}"), String::from);
    let mut problems: Vec<String> = vec![];
    let by_slug = |s: &str| features.iter().find(|f| f.s("slug") == s);
    if !is_slug(slug) {
        problems.push(format!("proposal slug \"{slug}\" is not kebab-case"));
    }

    // The features the proposal adds, by slug.
    let mut added: Vec<String> = vec![];
    let mut seen: Vec<&str> = vec![];
    let mut intents: Vec<J> = vec![];
    for (n, d) in out.list("intents").iter().enumerate() {
        let iid = format!("{id}.I-{:02}", n + 1);
        let dslug = d.s("slug");
        if !is_slug(dslug) {
            problems.push(format!("{iid}: slug \"{dslug}\" is not kebab-case"));
        }
        if seen.contains(&dslug) {
            problems.push(format!("{iid}: duplicate intent slug \"{dslug}\""));
        }
        seen.push(dslug);
        let source = anchor(input.prose, d.s("quote"));
        if source.is_none() {
            problems.push(format!("{iid}: quote not found in prose: \"{}\"", d.s("quote")));
        }
        let reason = Some(d.s("beyondProofReason")).filter(|r| !r.is_empty() && *r != "none");
        if d.s("provability") == "beyond-proof" && reason.is_none() {
            problems.push(format!("{iid}: beyond-proof intent needs a beyondProofReason"));
        }
        if let Some(r) = reason.filter(|r| !BEYOND_PROOF_REASONS.contains(r)) {
            problems.push(format!("{iid}: unknown beyondProofReason \"{r}\""));
        }
        // An answer written before `affects` existed names its only feature on the intent.
        let listed: Vec<J> = if d.has("affects") { d.list("affects").to_vec() } else { vec![d.clone()] };
        if listed.is_empty() {
            problems.push(format!("{iid}: an intent affects at least one feature"));
        }
        let mut affects: Vec<J> = vec![];
        for (k, a) in listed.iter().enumerate() {
            let (name, change) = (a.s("feature"), a.s("change"));
            if listed[..k].iter().any(|x| x.s("feature") == name) {
                problems.push(format!("{iid}: lists {name} twice"));
            }
            let existing = by_slug(name);
            if !CHANGE_KINDS.contains(&change) {
                problems.push(format!("{iid}: unknown change \"{change}\""));
            }
            match existing {
                Some(f) if change == "add" => problems.push(format!("{iid}: add names existing feature {} ({name}); an add names a new slug", f.s("id"))),
                None if change != "add" => problems.push(format!("{iid}: {change} names unknown feature \"{name}\"")),
                None if !is_slug(name) => problems.push(format!("{iid}: new feature slug \"{name}\" is not kebab-case")),
                _ => {}
            }
            if existing.is_none() && change == "add" && !added.iter().any(|x| x == name) {
                added.push(name.into());
            }
            let feature = match existing {
                Some(f) => f.s("id").to_string(),
                None if added.iter().any(|x| x == name) => format!("F-{name}"),
                None => name.into(),
            };
            let mut gone = a.list("replaces").to_vec();
            if let ("remove", Some(f)) = (change, existing) {
                gone = f.list("proofs").iter().map(|p| json!({ "proof": p["id"], "reason": "the feature is removed" })).collect();
            } else if change == "add" && !gone.is_empty() {
                problems.push(format!("{iid}: an add cannot replace proofs"));
            } else {
                for r in &gone {
                    let proof = r.s("proof");
                    match features.iter().find(|f| f.list("proofs").iter().any(|p| p.s("id") == proof)) {
                        None => problems.push(format!("{iid}: replaces unknown proof {proof}")),
                        Some(f) if f.s("id") != feature => problems.push(format!("{iid}: replaces {proof}, which belongs to {}, not {feature}", f.s("id"))),
                        _ => {}
                    }
                }
            }
            let sentence = a.get("sentenceBefore").is_some() || a.get("sentenceAfter").is_some();
            affects.push(json!({ "change": change, "feature": feature, "replaces": gone }).with_if(sentence, "sentence", json!({ "before": a.s("sentenceBefore"), "after": a.s("sentenceAfter") })));
        }
        let views = check_views(&iid, d.list("views"), &io_models(input.models), warnings);
        let named = d.strs("kinds");
        if d.get("kinds").is_some() {
            if named.is_empty() {
                problems.push(format!("{iid}: an intent has at least one kind"));
            }
            for k in named.iter().filter(|k| !is_intent_kind(k)) {
                problems.push(format!("{iid}: unknown kind \"{k}\" (kinds: {})", kind_names().join(", ")));
            }
        }
        let kinds = ordered_kinds(&named);
        if affects.is_empty() {
            affects.push(json!({ "change": "modify", "feature": "", "replaces": [] }));
        }
        let head = affects.remove(0);
        intents.push(
            json!({ "id": iid, "slug": dslug, "name": d["name"], "description": d["description"], "change": head["change"], "feature": head["feature"], "provability": d["provability"] })
                .with_if(reason.is_some(), "beyondProofReason", reason)
                .with("source", source.unwrap_or_else(|| json!({ "quote": d["quote"], "start": 0, "end": 0 })))
                .with("replaces", head["replaces"].clone())
                .with("status", "proposed")
                .with("approvals", json!([]))
                .with_if(!views.is_empty(), "views", views)
                .with_if(head.has("sentence"), "sentence", head.at("sentence").clone())
                .with_if(!kinds.is_empty(), "kinds", kinds)
                .with_if(!affects.is_empty(), "also", affects),
        );
    }

    // Exactly one change per touched feature, and its intents agree on it.
    let mut decisions: Vec<J> = vec![];
    let mut changes: Vec<J> = vec![];
    for uc in unique(intents.iter().flat_map(features_of)) {
        let its: Vec<J> = intents
            .iter()
            .flat_map(|i| affects_of(i).into_iter().filter(|a| a.s("feature") == uc).map(|a| json!({ "id": i["id"], "change": a["change"], "sentence": a.at("sentence") })).collect::<Vec<_>>())
            .collect();
        let existing = features.iter().find(|f| f.s("id") == uc);
        let slug = added.iter().find(|s| format!("F-{s}") == uc).cloned().or(existing.map(|f| f.s("slug").into())).unwrap_or_else(|| uc.clone());
        let at = format!("{uc} ({slug})");
        let entries: Vec<&J> = out.list("features").iter().filter(|c| c.s("slug") == slug).collect();
        let [entry] = entries[..] else {
            problems.push(format!("{at}: expected exactly one feature change, got {}", entries.len()));
            continue;
        };
        let (change, after) = (entry.s("change"), entry.s("after"));
        let ids: Vec<&str> = its.iter().map(|i| i.s("id")).collect();
        let kinds = unique(its.iter().map(|i| i.s("change")));
        if kinds.len() > 1 {
            let option = |k: &&str| json!({ "label": k, "consequence": format!("{uc} is {}; reject the intents that say otherwise.", match *k { "add" => "added", "modify" => "modified", _ => "removed" }) });
            decisions.push(json!({
                "id": "", "slug": format!("change-kind-{slug}"), "name": format!("How {slug} changes"), "origin": "extraction",
                "question": format!("The intents on {at} disagree on whether it is added, modified or removed. Which one is meant?"),
                "options": kinds.iter().map(option).collect::<Vec<_>>(), "recommended": 0, "intents": ids,
            }));
        } else if change != kinds[0] {
            problems.push(format!("{at}: the feature change says {change} but its intents say {}", kinds[0]));
        }
        if change != "remove" && trim(after).is_empty() {
            problems.push(format!("{at}: {change} needs the complete after description"));
        }
        for (k, i) in its.iter().enumerate().filter(|(_, i)| i.has("sentence")) {
            let (iid, s) = (i.s("id"), i.at("sentence"));
            let (old, new) = (s.s("before"), s.s("after"));
            if !old.is_empty() && !existing.is_some_and(|f| f.s("description").contains(old)) {
                problems.push(format!("{iid}: sentenceBefore is not in {uc}'s description: \"{old}\""));
            }
            if !new.is_empty() && !after.contains(new) {
                problems.push(format!("{iid}: sentenceAfter is not in {uc}'s after: \"{new}\""));
            }
            if old.is_empty() && new.is_empty() {
                problems.push(format!("{iid}: sentenceBefore and sentenceAfter are both empty"));
            }
            let same = |x: &&J| (!old.is_empty() && x.at("sentence").s("before") == old) || (!new.is_empty() && x.at("sentence").s("after") == new);
            if let Some(twin) = its[..k].iter().filter(|x| x.s("id") < iid).find(same) {
                problems.push(format!("{} and {iid} change the same sentence of {uc}: they are one decision, so write one intent", twin.s("id")));
            }
        }
        let own = existing.map_or("", |f| f.s("name"));
        let renaming = change == "modify" && existing.is_some();
        let name = match entry.s("name") {
            n if renaming && trim(n) == own => own,
            "" if existing.is_some() => own,
            "" => &slug,
            n => n,
        };
        let mut c = json!({ "feature": uc, "slug": slug, "change": change, "name": name })
            .with_if(renaming && name != own, "renamedFrom", own)
            .with_if(existing.is_some() && change != "add", "before", existing.map(|f| f["description"].clone()))
            .with_if(change != "remove", "after", entry["after"].clone())
            .with("intents", ids);
        let id_of = |s: &str| added.iter().find(|x| *x == s).map(|x| format!("F-{x}")).or(by_slug(s).map(|f| f.s("id").into()));
        put_changed_links(&mut c, entry, existing, &id_of, &mut problems, &at);
        changes.push(c);
    }
    for c in out.list("features") {
        let s = c.s("slug");
        if !changes.iter().any(|x| x.s("slug") == s) && !problems.iter().any(|p| p.contains(&format!("({s})"))) {
            problems.push(format!("feature change \"{s}\" has no intent"));
        }
    }

    for d in out.list("decisions") {
        let dslug = if d.s("slug").is_empty() { format!("decision-{}", decisions.len() + 1) } else { d.s("slug").into() };
        decision_problems(d, &dslug, &mut problems);
        let find = |s: &String| intents.iter().find(|i| i.s("slug") == s || i.s("id") == s).map(|i| i.s("id"));
        let named = d.strs("intents");
        problems.extend(named.iter().filter(|s| find(s).is_none()).map(|s| format!("decision \"{dslug}\": unknown intent \"{s}\"")));
        let refs: Vec<&str> = named.iter().filter_map(find).collect();
        let name = if d.s("name").is_empty() { d.s("question") } else { d.s("name") };
        decisions.insert(0, json!({ "id": "", "slug": dslug, "name": name, "origin": "extraction", "question": d["question"], "options": d["options"], "recommended": d["recommended"], "intents": refs }));
    }
    if intents.is_empty() {
        problems.push("the extraction found no intent".into());
    }
    if !problems.is_empty() {
        return refuse(&problems);
    }
    for (k, d) in decisions.iter_mut().enumerate() {
        d.put("id", format!("D{}", k + 1));
    }
    let problem = trim(out.s("problem"));
    Ok(json!({ "lastro": "proposal/v1", "id": id, "slug": slug, "name": out["name"], "description": out["description"] })
        .with_if(!problem.is_empty(), "problem", json!({ "text": problem }))
        .with("status", "open")
        .with("submittedBy", input.submitted_by)
        .with("prose", input.prose)
        .with("baseline", baseline_of(features))
        .with("intents", intents)
        .with("features", changes)
        .with("decisions", decisions)
        .with("threads", json!([]))
        .with("notPromised", out.list("notPromised").to_vec())
        .with("policy", input.policy.clone())
        .with("proofs", json!([]))
        .with("supersedes", json!([])))
}

pub(super) fn decision_problems(d: &J, slug: &str, problems: &mut Vec<String>) {
    let options = d.list("options").len();
    if options < 2 {
        problems.push(format!("decision \"{slug}\" needs at least two options"));
    }
    if !d.at("recommended").as_u64().is_some_and(|r| (r as usize) < options) {
        problems.push(format!("decision \"{slug}\": recommended out of range"));
    }
}

/// The slug of the feature an intent changes.
pub fn feature_slug<'a>(p: &'a J, feature: &'a str) -> &'a str {
    p.list("features").iter().find(|c| c.s("feature") == feature).map_or(slug_of_id(feature), |c| c.s("slug"))
}

fn norm(s: &str) -> String {
    flat(s).to_lowercase()
}

/// Carry the review of a proposal over to a new extraction of its prose, as a pull request keeps the approvals of files
/// that did not change. An intent with the same change, features, description, views and kinds keeps its status and
/// approvals; an amended one is applied again when the extraction repeats its first reading. Everything else needs
/// review, and an intent approved before comes back with the wording that was approved, as `previous`.
pub fn carry_review(previous: &J, next: &J) -> J {
    let mut out = next.clone();
    // The features in any order: a decision does not change when the answer lists them differently.
    let key = |p: &J, i: &J, text: &str, dropped: &[J]| {
        let mut on: Vec<String> = affects_of(i).into_iter().chain(dropped).map(|a| format!("{}|{}", a.s("change"), feature_slug(p, a.s("feature")))).collect();
        on.sort_by(|a, b| a.encode_utf16().cmp(b.encode_utf16()));
        let list = |k: &str| canonical(&i.list(k).to_vec().into());
        format!("{}|{}|{}|{}", on.join(","), norm(text), list("views"), list("kinds"))
    };
    let reviewed: Vec<&J> = previous.list("intents").iter().filter(|i| i.s("status") != "proposed" || i.filled("approvals")).collect();
    let mut moved: Vec<(String, String)> = vec![];
    let ids: Vec<String> = next.list("intents").iter().map(|i| i.s("id").into()).collect();
    for id in &ids {
        let now = intent(&out, id).clone();
        let quote = norm(now.at("source").s("quote"));
        let own = key(&out, &now, now.s("description"), &[]);
        let same = reviewed.iter().find(|p| key(previous, p, p.s("description"), &[]) == own);
        let amended = reviewed.iter().find(|p| p.s("status") == "amended" && p.filled("originalDescription") && key(previous, p, p.s("originalDescription"), p.list("dropped")) == own && norm(p.at("source").s("quote")) == quote);
        let Some(from) = same.or(amended) else {
            let all = previous.list("intents");
            let Some(before) = all.iter().find(|p| p.s("slug") == now.s("slug")).or(all.iter().find(|p| norm(p.at("source").s("quote")) == quote)) else { continue };
            let it = list_as(&mut out, "intents").find(|i| i.s("id") == id).expect("an intent");
            if ["approved", "amended"].contains(&before.s("status")) {
                let slugs: Vec<&str> = affects_of(before).iter().map(|a| feature_slug(previous, a.s("feature"))).collect();
                it.put(
                    "previous",
                    json!({ "description": before["description"], "feature": slugs[0] })
                        .with_if(before.has("also"), "features", slugs)
                        .with("approvals", before["approvals"].clone())
                        .with_if(before.filled("views"), "views", before.at("views").clone()),
                );
            } else if before.has("previous") && before.s("status") == "proposed" {
                it.put("previous", before["previous"].clone());
            }
            continue;
        };
        let it = list_as(&mut out, "intents").find(|i| i.s("id") == id).expect("an intent");
        if same.is_none() {
            it.put("originalDescription", now["description"].clone());
            it.put("description", from["description"].clone());
            if from.has("dropped") {
                let gone: Vec<&str> = from.list("dropped").iter().map(|a| feature_slug(previous, a.s("feature"))).collect();
                let off: Vec<String> = features_of(&now).into_iter().filter(|f| gone.contains(&feature_slug(next, f))).collect();
                let _ = take_off(&mut out, id, &off);
            }
            let slugs = out.clone();
            let it = list_as(&mut out, "intents").find(|i| i.s("id") == id).expect("an intent");
            each_affect(it, |a| {
                let slug = feature_slug(&slugs, a.s("feature")).to_string();
                if let Some(b) = affects_of(from).into_iter().find(|b| feature_slug(previous, b.s("feature")) == slug) {
                    a.put("replaces", b["replaces"].clone());
                }
            });
        } else {
            for k in ["originalDescription", "dropped"] {
                if from.filled(k) {
                    it.put(k, from[k].clone());
                }
            }
        }
        moved.push((from.s("id").into(), id.clone()));
        let it = list_as(&mut out, "intents").find(|i| i.s("id") == id).expect("an intent");
        it.put("status", from["status"].clone());
        it.put("approvals", from["approvals"].clone());
        if from.filled("reviewNote") {
            it.put("reviewNote", from["reviewNote"].clone());
        }
    }
    for d in list_as(&mut out, "decisions") {
        let Some(prev) = previous.list("decisions").iter().find(|p| norm(p.s("question")) == norm(d.s("question"))) else { continue };
        if prev.at("chosen").as_u64().is_some_and(|c| (c as usize) < d.list("options").len()) {
            moved.push((prev.s("id").into(), d.s("id").into()));
            d.put("chosen", prev["chosen"].clone());
            if prev.filled("answeredBy") {
                d.put("answeredBy", prev["answeredBy"].clone());
            }
        }
    }
    // A corrected problem stays while the extraction reads the same problem, or none.
    if let Some(was) = previous.get("problem").filter(|x| x.is_object()) {
        let read = if was.has("original") { was.s("original") } else { was.s("text") };
        if !out.has("problem") || norm(out.at("problem").s("text")) == norm(read) {
            out.put("problem", was.clone());
        }
    }
    out.put("threads", previous.list("threads").to_vec());
    let answers = super::chat::carry(previous.list("chatAnswers"), &moved);
    if !answers.is_empty() {
        out.put("chatAnswers", answers);
    }
    out.put("policy", previous["policy"].clone());
    out.put("submittedBy", previous["submittedBy"].clone());
    with_status(out)
}

// Where a proposal is ----------------------------------------------------------------------------------------------

/// Approvals that count under the proposal's policy.
pub fn counted_approvals(p: &J, it: &J) -> Vec<String> {
    if !is_forward(it) {
        return vec![];
    }
    it.strs("approvals").into_iter().filter(|a| submitter_can(p) || a != p.s("submittedBy")).collect()
}

fn is_forward(it: &J) -> bool {
    ["approved", "amended"].contains(&it.s("status"))
}

/// The intents that go forward to derivation and implementation.
pub fn forward_intents(p: &J) -> Vec<&J> {
    p.list("intents").iter().filter(|i| is_forward(i)).collect()
}

/// The feature changes that still apply.
pub fn live_changes(p: &J) -> Vec<&J> {
    let live: Vec<&str> = forward_intents(p).iter().map(|i| i.s("id")).collect();
    p.list("features").iter().filter(|c| c.strs("intents").iter().any(|i| live.contains(&i.as_str()))).collect()
}

/// What blocks approval: unreviewed intents, missing approvals, stale features, open decisions and threads.
pub fn pending(p: &J) -> Vec<String> {
    let mut out = vec![];
    let need = needed(p);
    for it in p.list("intents").iter().filter(|i| i.s("status") != "rejected") {
        let n = counted_approvals(p, it).len();
        if it.s("status") == "proposed" && !it.filled("approvals") {
            out.push(format!("{} not reviewed", it.s("id")));
        } else if n < need {
            out.push(format!("{} needs {} more approval(s){}", it.s("id"), need - n, if submitter_can(p) { "" } else { " from someone other than the submitter" }));
        }
    }
    for c in p.list("features") {
        if c.filled("stale") && c.strs("intents").iter().any(|i| intent(p, i).s("status") != "rejected") {
            out.push(format!("{} after is stale: rewrite it or recombine it", c.s("feature")));
        }
    }
    out.extend(p.list("decisions").iter().filter(|d| !d.has("chosen")).map(|d| format!("{} unanswered: {}", d.s("id"), d.s("question"))));
    out.extend(p.list("threads").iter().filter(|t| !t.filled("resolved")).map(|t| format!("{} open thread on {}", t.s("id"), t.s("on"))));
    out
}

/// The hash of the part of a proposal that approval binds.
pub fn review_hash(p: &J) -> String {
    let keys = ["lastro", "id", "slug", "name", "description", "submittedBy", "prose", "baseline", "intents", "features", "decisions", "threads", "notPromised", "policy", "supersedes"];
    let mut core = J::Object(keys.iter().filter_map(|k| p.get(*k).map(|v| (k.to_string(), v.clone()))).collect());
    for k in ["origin", "setup"] {
        if p.has(k) {
            core.put(k, p[k].clone());
        }
    }
    hash_of(&core)
}

pub fn is_approved(p: &J) -> bool {
    p.filled("hash") && review_hash(p) == p.s("hash")
}

/// The proofs its approved intents replace.
pub fn supersedes_of(p: &J) -> Vec<String> {
    let mut l = unique(forward_intents(p).into_iter().flat_map(affects_of).flat_map(|a| a.list("replaces")).map(|r| r.s("proof").to_string()));
    l.sort_by(|a, b| a.encode_utf16().cmp(b.encode_utf16()));
    l
}

/// Intents beyond proof for human judgment, which wait for a sign-off after the proof run.
pub fn judgment_intents(p: &J) -> Vec<String> {
    forward_intents(p).iter().filter(|i| i.s("provability") == "beyond-proof" && i.s("beyondProofReason") == "human-judgment").map(|i| i.s("id").into()).collect()
}

/// What a run leaves to people: sign-offs, unexpected changes nobody accepted, and intents someone asked changes on.
#[derive(Default)]
pub struct Due {
    pub signoffs: Vec<String>,
    pub unexpected: Vec<String>,
    pub changes_requested: Vec<String>,
}

pub fn due_of(p: &J) -> Due {
    if p.has("lastRun") { due(judgment_intents(p), p.list("signoffs"), p.list("unexpected"), needed(p)) } else { Due::default() }
}

/// What still waits for people: `judgment` are the intents that need a sign-off, each by `need` distinct people.
pub fn due(judgment: Vec<String>, signoffs: &[J], unexpected: &[J], need: usize) -> Due {
    let by = |intent: &str, verdict: &str| unique(signoffs.iter().filter(|s| s.s("intent") == intent && s.s("verdict") == verdict).map(|s| s.s("by").to_string()));
    let (changes_requested, rest): (Vec<String>, Vec<String>) = judgment.into_iter().partition(|i| !by(i, "changes-requested").is_empty());
    Due {
        signoffs: rest.into_iter().filter(|i| by(i, "signed-off").len() < need).collect(),
        unexpected: unexpected.iter().filter(|u| unique(u.strs("acceptedBy")).len() < need).map(|u| u.s("id").into()).collect(),
        changes_requested,
    }
}

/// The status that follows from the proposal's content. Applied, closed and draft are kept.
pub fn with_status(mut p: J) -> J {
    if ["applied", "closed", "draft"].contains(&p.s("status")) {
        return p;
    }
    let status = if is_approved(&p) {
        let passed = p.at("lastRun").filled("ok") && p.list("proofs").iter().all(|x| x.s("status") == "passed");
        let due = due_of(&p);
        if !due.changes_requested.is_empty() {
            "changes-requested"
        } else if !p.filled("proofs") {
            "approved"
        } else if passed && due.signoffs.is_empty() && due.unexpected.is_empty() {
            "proved"
        } else {
            "proving"
        }
    } else {
        p.drop_key("hash");
        let stale = p.list("features").iter().any(|c| c.filled("stale"));
        let raised = p.list("decisions").iter().any(|d| d.s("origin") != "extraction" && !d.has("chosen"));
        if stale || raised { "changes-requested" } else { "open" }
    };
    p.put("status", status);
    p
}

pub const STAGES: [&str; 5] = ["proposed", "in-review", "implementing", "testing", "done"];

/// Whether anyone reviewed the proposal.
pub fn is_review_started(p: &J) -> bool {
    p.list("intents").iter().any(|i| i.s("status") != "proposed" || i.filled("approvals") || i.has("previous")) || p.list("decisions").iter().any(|d| d.has("chosen")) || p.filled("threads")
}

/// Where a proposal is: `{stage, outcome?, closed}`. A closed one keeps the stage its content reached.
pub fn stage(p: &J) -> J {
    let closed = p.s("status") == "closed";
    let status = if closed { with_status(p.clone().with("status", "open")).s("status").to_string() } else { p.s("status").to_string() };
    let (stage, outcome) = match status.as_str() {
        "draft" => ("draft", ""),
        "applied" => ("done", "applied"),
        "proved" => ("done", "proved"),
        "proving" if p.has("lastRun") => ("testing", ""),
        "proving" | "approved" => ("implementing", ""),
        "changes-requested" => ("in-review", ""),
        _ if is_review_started(p) => ("in-review", ""),
        _ => ("proposed", ""),
    };
    json!({ "stage": stage }).with_if(!outcome.is_empty(), "outcome", outcome).with("closed", closed)
}

pub fn stage_label(stage: &str) -> &'static str {
    match stage {
        "draft" => "Draft, iterating",
        "proposed" => "Proposed",
        "in-review" => "In review",
        "implementing" => "Implementing",
        "testing" => "Testing",
        _ => "Done",
    }
}

/// The stage on one line: "✓ Proposed › ● In review › ○ Implementing › ○ Testing › ○ Done".
pub fn stage_line(s: &J) -> String {
    let now = s.s("stage");
    if now == "draft" {
        return format!("● {} · not ready for review", stage_label("draft"));
    }
    let k = STAGES.iter().position(|x| *x == now).unwrap_or(0);
    let step = |(i, x): (usize, &&str)| {
        let mark = match i.cmp(&k) {
            std::cmp::Ordering::Less => "✓",
            std::cmp::Ordering::Equal => "●",
            _ => "○",
        };
        format!("{mark} {}{}", stage_label(x), if i == k && s.has("outcome") { format!(" ({})", s.s("outcome")) } else { String::new() })
    };
    let line = STAGES.iter().enumerate().map(step).collect::<Vec<_>>().join(" › ");
    if s.filled("closed") { format!("{line} · closed") } else { line }
}

// Review -----------------------------------------------------------------------------------------------------------

/// Names an agent would use. People review intents; the agent is their author, never a reviewer.
pub fn is_agent(name: &str) -> bool {
    ["claude", "codex", "agent", "assistant", "ai", "bot"].contains(&trim(name).to_lowercase().as_str())
}

/// What an amendment changes besides the description.
#[derive(Default)]
pub struct Patch {
    pub replaces: Option<Vec<J>>,
    pub provability: Option<String>,
    pub beyond_proof_reason: Option<String>,
    pub kinds: Option<Vec<String>>,
    /// Features to take off its list, by id or slug.
    pub drop: Vec<String>,
}

/// What an intent says: its description, then its sentence in each feature. Empty for anything else.
fn wording(p: &J, id: &str) -> Vec<String> {
    let Some(it) = p.list("intents").iter().find(|i| i.s("id") == id) else { return vec![] };
    std::iter::once(it.s("description").to_string()).chain(affects_of(it).iter().map(|a| a.at("sentence").s("after").to_string())).collect()
}

/// One person's review of a proposal. Nothing is kept until [`Review::done`].
pub struct Review {
    pub p: J,
    by: String,
}

impl Review {
    pub fn new(p: &J, reviewer: &str) -> Fail<Self> {
        let id = p.s("id");
        match p.s("status") {
            s @ ("applied" | "closed") => return Err(format!("{id} is {s}")),
            "draft" => return Err(format!("{id} is a draft: nothing to review until `lastro propose` extracts it")),
            _ => {}
        }
        if reviewer.is_empty() {
            return Err("review needs the reviewer's name".into());
        }
        Ok(Review { p: p.clone(), by: reviewer.into() })
    }

    fn id(&self) -> String {
        self.p.s("id").into()
    }

    fn intent(&mut self, id: &str) -> Fail<&mut J> {
        let full = format!("{}.{id}", self.p.s("id"));
        list_as(&mut self.p, "intents").find(|x| x.s("id") == id || x.s("id") == full || x.s("slug") == id).ok_or(format!("Unknown intent {id}"))
    }

    fn change(&mut self, feature: &str) -> Fail<&mut J> {
        let problem = format!("{feature} is not touched by {}", self.p.s("id"));
        list_as(&mut self.p, "features").find(|x| x.s("feature") == feature || x.s("slug") == feature).ok_or(problem)
    }

    /// Approving an intent accepts the replacement of the proofs it lists.
    pub fn approve(&mut self, ids: &[String]) -> Fail<()> {
        let by = self.by.clone();
        if by == self.p.s("submittedBy") && !submitter_can(&self.p) {
            return Err(format!("{by} submitted {}; under this policy the submitter can amend but not approve", self.id()));
        }
        for id in ids {
            let it = self.intent(id)?;
            match it.s("status") {
                "rejected" => return Err(format!("{} is rejected; amend it to bring it back", it.s("id"))),
                "proposed" => it.put("status", "approved"),
                _ => {}
            }
            if !it.strs("approvals").contains(&by) {
                it.list_mut("approvals").push(by.clone().into());
            }
            it.drop_key("previous");
        }
        Ok(())
    }

    /// Approve every intent that is not rejected.
    pub fn approve_all(&mut self) -> Fail<()> {
        let ids: Vec<String> = self.p.list("intents").iter().filter(|i| i.s("status") != "rejected").map(|i| i.s("id").into()).collect();
        self.approve(&ids)
    }

    /// Rewrite an intent, or take features off its list. It needs approval again, and the text of every feature it
    /// affects becomes stale.
    pub fn amend(&mut self, id: &str, description: &str, patch: Patch, note: Option<&str>) -> Fail<()> {
        let iid = self.intent(id)?.s("id").to_string();
        if let Some(kinds) = &patch.kinds {
            let bad: Vec<String> = kinds.iter().filter(|k| !is_intent_kind(k)).map(|k| format!("\"{k}\"")).collect();
            if !bad.is_empty() {
                return Err(format!("unknown kind {} (kinds: {})", bad.join(", "), kind_names().join(", ")));
            }
            if kinds.is_empty() {
                return Err(format!("{iid}: an intent has at least one kind"));
            }
        }
        if !patch.drop.is_empty() {
            let off = patch.drop.iter().map(|f| Ok(self.change(f)?.s("feature").to_string())).collect::<Fail<Vec<_>>>()?;
            take_off(&mut self.p, &iid, &off)?;
        }
        let by = self.by.clone();
        let it = self.intent(&iid)?;
        if !it.has("originalDescription") {
            it.put("originalDescription", it["description"].clone());
        }
        it.put("description", description);
        if let Some(gone) = &patch.replaces {
            // A proof's id ends in its feature's; one no other listed feature owns goes with the first.
            let on = features_of(it);
            let owner = |r: &J| on.iter().find(|f| r.s("proof").ends_with(&format!(".{f}"))).unwrap_or(&on[0]).clone();
            each_affect(it, |a| {
                let own: Vec<J> = gone.iter().filter(|r| owner(r) == a.s("feature")).cloned().collect();
                a.put("replaces", own);
            });
        }
        if let Some(x) = patch.provability {
            it.put("provability", x);
        }
        if let Some(x) = patch.beyond_proof_reason {
            it.put("beyondProofReason", x);
        }
        if let Some(kinds) = &patch.kinds {
            it.put("kinds", ordered_kinds(kinds));
        }
        it.put("status", "amended");
        it.put("reviewNote", format!("{} ({by})", note.unwrap_or("amended by reviewer")));
        it.put("approvals", vec![by]);
        it.drop_key("previous");
        for f in features_of(it) {
            self.change(&f)?.put("stale", true);
        }
        Ok(())
    }

    /// The intent should not be built, in any feature.
    pub fn reject(&mut self, id: &str, note: &str) -> Fail<()> {
        let by = self.by.clone();
        let it = self.intent(id)?;
        it.put("status", "rejected");
        it.put("reviewNote", format!("{note} ({by})"));
        it.put("approvals", json!([]));
        it.drop_key("previous");
        for f in features_of(it) {
            let left = self.change(&f)?.strs("intents").iter().any(|i| intent(&self.p, i).s("status") != "rejected");
            self.change(&f)?.put("stale", left);
        }
        Ok(())
    }

    /// Write a feature's text by hand. Its intents need review again.
    pub fn rewrite_after(&mut self, feature: &str, after: &str, name: Option<&str>) -> Fail<()> {
        let c = self.change(feature)?;
        if c.s("change") == "remove" {
            return Err(format!("{} is removed; it has no after", c.s("feature")));
        }
        c.put("after", after);
        if let Some(name) = name.filter(|n| !n.is_empty()) {
            let original = if c.has("renamedFrom") { c.s("renamedFrom") } else { c.s("name") }.to_string();
            let name = if trim(name) == original { original.clone() } else { name.to_string() };
            if c.s("change") == "modify" && name != original {
                c.put("name", name);
                c.put("renamedFrom", original);
            } else {
                c.put("name", name);
                c.drop_key("renamedFrom");
            }
        }
        c.drop_key("stale");
        for i in c.strs("intents") {
            let it = self.intent(&i)?;
            if it.s("status") == "rejected" {
                continue;
            }
            it.put("approvals", json!([]));
            if it.s("status") == "approved" {
                it.put("status", "proposed");
            }
        }
        Ok(())
    }

    pub fn answer(&mut self, decision: &str, option: i64) -> Fail<()> {
        let by = self.by.clone();
        let d = list_as(&mut self.p, "decisions").find(|x| x.s("id") == decision || x.s("slug") == decision).ok_or(format!("Unknown decision {decision}"))?;
        if option < 0 || option as usize >= d.list("options").len() {
            return Err(format!("Option {option} out of range for {}", d.s("id")));
        }
        d.put("chosen", option);
        d.put("answeredBy", by);
        Ok(())
    }

    /// Start a thread on an intent, a proof, a feature or the prose. Its type is a "question", which changes nothing, or
    /// a "change" request; a thread without one, as the earlier ones, counts as a change request.
    pub fn comment(&mut self, on: &str, text: &str, kind: &str) -> Fail<()> {
        if !["", "question", "change"].contains(&kind) {
            return Err(format!("unknown comment type {kind} (types: question, change)"));
        }
        let id = self.id();
        let full = format!("{id}.{on}");
        let named = |k: &str| self.p.list(k).iter().find(|x| x.s("id") == on || x.s("id") == full || x.s("slug") == on).map(|x| x.s("id").to_string());
        let feature = || self.p.list("features").iter().find(|c| c.s("feature") == on || c.s("slug") == on).map(|c| c.s("feature").to_string());
        let target = if on == "prose" { Some(on.to_string()) } else { named("intents").or_else(|| named("proofs")).or_else(feature) }.ok_or(format!("Nothing called {on} in {id}"))?;
        let by = self.by.clone();
        let wording = wording(&self.p, &target);
        let threads = self.p.list_mut("threads");
        let thread = json!({ "id": format!("T{}", threads.len() + 1), "on": target, "by": by, "comments": [{ "by": by, "text": text }], "resolved": false });
        threads.push(thread.with_if(!kind.is_empty(), "type", kind).with_if(!wording.is_empty(), "wording", wording));
        Ok(())
    }

    fn thread(&mut self, id: &str) -> Fail<&mut J> {
        list_as(&mut self.p, "threads").find(|x| x.s("id") == id).ok_or(format!("Unknown thread {id}"))
    }

    /// An agent's reply shows what it changed in the intent's text since the thread started, or since its last reply.
    pub fn reply(&mut self, thread: &str, text: &str) -> Fail<()> {
        let by = self.by.clone();
        let mut comment = json!({ "by": by, "text": text });
        if is_agent(&by) {
            let on = self.thread(thread)?.s("on").to_string();
            let now = wording(&self.p, &on);
            let t = self.thread(thread)?;
            let changed: Vec<J> = t.strs("wording").iter().zip(&now).filter(|(a, b)| a != b).map(|(a, b)| json!({ "before": a, "after": b })).collect();
            if !changed.is_empty() {
                comment.put("change", changed);
                t.put("wording", now);
            }
        }
        self.thread(thread)?.list_mut("comments").push(comment);
        Ok(())
    }

    /// Threads are resolved by whoever started them or by the submitter.
    pub fn resolve(&mut self, thread: &str) -> Fail<()> {
        let (by, submitter) = (self.by.clone(), self.p.s("submittedBy").to_string());
        let t = self.thread(thread)?;
        if by != t.s("by") && by != submitter {
            return Err(format!("{} can be resolved by {} or {submitter}", t.s("id"), t.s("by")));
        }
        t.put("resolved", true);
        t.put("resolvedBy", by);
        Ok(())
    }

    fn judgment(&mut self, id: &str) -> Fail<String> {
        let iid = self.intent(id)?.s("id").to_string();
        if !self.p.has("lastRun") {
            return Err(format!("{} has not been proved yet: sign-offs come after the proof run", self.id()));
        }
        if !judgment_intents(&self.p).contains(&iid) {
            return Err(format!("{iid} is not beyond proof for human judgment; it needs no sign-off"));
        }
        Ok(iid)
    }

    fn sign(&mut self, id: String, sign: J) {
        let by = self.by.clone();
        let list = self.p.list_mut("signoffs");
        list.retain(|s| s.s("intent") != id || s.s("by") != by);
        list.push(sign);
    }

    /// After the proof run, sign off an intent beyond proof for human judgment. The after screenshots in `references`
    /// become the reference screenshots of their scenario steps.
    pub fn sign_off(&mut self, id: &str, references: &[String]) -> Fail<()> {
        let id = self.judgment(id)?;
        for r in references {
            self.reference(r)?;
        }
        let sign = json!({ "intent": id, "by": self.by, "verdict": "signed-off" }).with_if(!references.is_empty(), "references", references.to_vec());
        self.sign(id, sign);
        Ok(())
    }

    /// After the proof run, ask for changes on an intent beyond proof for human judgment.
    pub fn request_changes(&mut self, id: &str, note: &str) -> Fail<()> {
        let id = self.judgment(id)?;
        let sign = json!({ "intent": id, "by": self.by, "verdict": "changes-requested", "note": note });
        self.sign(id, sign);
        Ok(())
    }

    /// Take an after screenshot (`<folder>/after/<proof-slug>-<step>.png`) as the reference of its step, for the
    /// regressions that follow.
    pub fn reference(&mut self, shot: &str) -> Fail<()> {
        let id = self.id();
        if !self.p.has("lastRun") {
            return Err(format!("{id} has not been proved yet: screenshots are signed off after the proof run"));
        }
        let parts = (|| {
            let (folder, file) = shot.rsplit_once("/after/")?;
            let (slug, step) = file.strip_suffix(".png")?.rsplit_once('-')?;
            (is_slug(slug) && step.bytes().all(|b| b.is_ascii_digit())).then_some((folder, slug, step.parse::<usize>().ok()?, step))
        })();
        let known = self.p.list("snapshots").iter().any(|x| x.s("path") == shot && x.s("side") == "after");
        let step = parts.and_then(|(folder, slug, n, text)| {
            let proof = list_as(&mut self.p, "proofs").find(|x| x.s("slug") == slug && x.at("check").s("kind") == "driven")?;
            Some((proof["check"]["steps"].get_mut(n.checked_sub(1)?)?, format!("{folder}/reference/{slug}-{text}.png")))
        });
        let (step, to) = step.ok_or(format!("{shot} is not an after screenshot of a driven scenario step of {id}"))?;
        if !known {
            return Err(format!("{shot} is not one of {id}'s after snapshots"));
        }
        step.put("reference", to);
        Ok(())
    }

    /// Accept an unexpected change: its new output is intended.
    pub fn accept(&mut self, change: &str) -> Fail<()> {
        let by = self.by.clone();
        let u = list_as(&mut self.p, "unexpected").find(|x| x.s("id") == change).ok_or(format!("Unknown unexpected change {change}"))?;
        if !u.strs("acceptedBy").contains(&by) {
            u.list_mut("acceptedBy").push(by.into());
        }
        Ok(())
    }

    /// The proposal as reviewed. Any change after approval withdraws it, with the derived proofs and the runs.
    pub fn done(self) -> J {
        Self::settled(self.p)
    }

    /// The same, from the proposal alone.
    pub fn settled(mut p: J) -> J {
        let gone = supersedes_of(&p);
        p.put("supersedes", gone);
        if p.filled("hash") && !is_approved(&p) {
            p.drop_key("hash");
            p.put("proofs", json!([]));
            p.drop_key("lastRun");
        }
        with_status(p)
    }
}

/// Correct the problem the proposal solves, at any stage after the draft. Approval does not bind it: the hash, the
/// status and every approval stay.
pub fn correct_problem(p: &J, by: &str, text: &str) -> Fail<J> {
    if p.s("status") == "draft" {
        return Err(format!("{} is a draft: nothing to review until `lastro propose` extracts it", p.s("id")));
    }
    if trim(by).is_empty() {
        return Err("review needs the reviewer's name".into());
    }
    if trim(text).is_empty() {
        return Err("the problem needs a text".into());
    }
    let was = p.at("problem");
    // Without `by`, the text is still the extraction's own.
    let original = if was.has("original") { was.at("original") } else if was.filled("by") { &J::Null } else { was.at("text") };
    Ok(p.clone().with("problem", json!({ "text": trim(text) }).with_if(!original.is_null(), "original", original.clone()).with("by", by)))
}

/// Approve a fully reviewed proposal. The hash binds the features the prose was read against: if they changed since,
/// the approval is refused and the prose must be extracted again.
pub fn approve(p: &J, features: &[J]) -> Fail<J> {
    if is_approved(p) {
        return Ok(p.clone());
    }
    let mut left = pending(p);
    if baseline_of(features) != p.s("baseline") {
        left.push(format!("the features changed since {} was extracted: run propose again", p.s("id")));
    }
    if !left.is_empty() {
        return refuse(&left);
    }
    let mut out = p.clone();
    out.drop_key("hash");
    let gone = supersedes_of(&out);
    out.put("supersedes", gone);
    out.put("proofs", json!([]));
    out.drop_key("lastRun");
    let hash = review_hash(&out);
    out.put("hash", hash);
    Ok(with_status(out))
}

// Apply ------------------------------------------------------------------------------------------------------------

/// The last run's failures that block apply: every failing proof of the proposal or regression, except a waived
/// regression that could not run here.
pub fn blocking(p: &J) -> Vec<&J> {
    let waived: Vec<&str> = p.list("waivers").iter().map(|w| w.s("proof")).collect();
    p.at("lastRun")
        .list("outcomes")
        .iter()
        .filter(|x| ["proposal", "regression"].contains(&x.s("role")) && !x.filled("passed") && !(x.s("role") == "regression" && x.s("verdict") == "not-run" && waived.contains(&x.s("proof"))))
        .collect()
}

/// The regressions of the last run that could not run here, which a reviewer can waive: `{outcome, waiver?}`.
pub fn waivable(p: &J) -> Vec<J> {
    let all = p.at("lastRun").list("outcomes").iter().filter(|x| x.s("role") == "regression" && x.s("verdict") == "not-run");
    all.map(|o| {
        let w = p.list("waivers").iter().find(|w| w["proof"] == o["proof"]).cloned();
        json!({ "outcome": o }).with_if(w.is_some(), "waiver", w)
    })
    .collect()
}

/// Waive a regression that could not run on this machine, with the reason it may be applied anyway. Never by an agent;
/// by the submitter only when the policy lets them approve. A waived proof stays not-run.
pub fn waive(p: &J, proof: &str, by: &str, reason: &str, at: &str) -> Fail<J> {
    let id = p.s("id");
    let mut problems = vec![];
    match p.at("lastRun").list("outcomes").iter().find(|x| x.s("proof") == proof) {
        _ if !p.has("lastRun") => problems.push(format!("{id} has not been proved: run prove first")),
        None => problems.push(format!("{proof} is not in {id}'s last run")),
        Some(o) if o.s("role") != "regression" => problems.push(format!("{proof} is one of {id}'s own proofs: it must run here")),
        Some(o) if o.s("verdict") != "not-run" => {
            let how = if o.filled("passed") { "passed".into() } else { format!("is {}", o.s("verdict")) };
            problems.push(format!("{proof} {how}: only a regression that could not run here can be waived"));
        }
        _ => {}
    }
    if trim(by).is_empty() || is_agent(by) {
        problems.push(format!("a waiver needs a person's name, not \"{by}\""));
    } else if by == p.s("submittedBy") && !submitter_can(p) {
        problems.push(format!("{by} submitted {id}, and the policy does not let the submitter approve"));
    }
    if trim(reason).is_empty() {
        problems.push("a waiver needs a reason".into());
    }
    if !problems.is_empty() {
        return refuse(&problems);
    }
    let mut next = p.clone();
    let list = next.list_mut("waivers");
    list.retain(|w| w.s("proof") != proof);
    list.push(json!({ "proof": proof, "by": by, "reason": trim(reason), "at": at }));
    Ok(next)
}

pub struct Applied {
    pub proposal: J,
    /// Every feature after the change.
    pub features: Vec<J>,
    /// Features whose files must be written, and the ones whose files must go.
    pub written: Vec<String>,
    pub removed: Vec<String>,
    /// The proofs, new and regression, that had not passed.
    pub unpassed: Vec<String>,
}

/// Attach the proofs and sync the features. Refuses unless the proposal is approved, the features are the ones it was
/// read against and the last run passed every proof, as far as the enforcement level asks.
pub fn apply(p: &J, features: &[J], enforcement: &str) -> Fail<Applied> {
    let id = p.s("id");
    let mut problems = vec![];
    if !is_approved(p) {
        problems.push(format!("{id} is not approved"));
    }
    if baseline_of(features) != p.s("baseline") {
        problems.push(format!("the features changed since {id} was extracted: run propose again"));
    }
    let run = p.at("lastRun");
    let failed = || p.list("proofs").iter().filter(|x| x.s("status") != "passed");
    let unpassed: Vec<String> = failed().map(|x| x.s("id").into()).chain(run.strs("regressions")).collect();
    let block = blocking(p);
    if enforcement != "none" && run.is_null() {
        problems.push(format!("{id} has not been proved: run prove first"));
    } else if enforcement == "required" && !block.is_empty() {
        let violated: Vec<&str> = block.iter().filter(|x| x.s("verdict") != "not-run").map(|x| x.s("proof")).collect();
        let not_run: Vec<String> = block.iter().filter(|x| x.s("verdict") == "not-run").map(|x| if x.filled("note") { format!("{} ({})", x.s("proof"), x.s("note")) } else { x.s("proof").into() }).collect();
        let mut parts = vec![];
        if !violated.is_empty() {
            parts.push(format!("violated: {}", violated.join(", ")));
        }
        if !not_run.is_empty() {
            parts.push(format!("not run here: {}; a reviewer can waive a regression that cannot run here (lastro waive)", not_run.join(", ")));
        }
        problems.push(format!("{id}'s last run failed: {}", parts.join("; ")));
    }
    if enforcement == "required" {
        problems.extend(failed().map(|x| format!("{} is {}", x.s("id"), x.s("status"))));
    }
    let reused = run.list("outcomes").iter().filter(|x| x.filled("reusedFrom")).count();
    if reused > 0 {
        problems.push(format!("{id}'s last run reused {reused} result(s) from earlier runs: run prove --fresh first"));
    }
    let due = due_of(p);
    problems.extend(due.changes_requested.iter().map(|i| format!("{i}: a reviewer requested changes after looking at its snapshots")));
    problems.extend(due.signoffs.iter().map(|i| format!("{i} waits for its sign-off")));
    problems.extend(due.unexpected.iter().map(|u| format!("unexpected change {u} is not accepted")));
    if !problems.is_empty() {
        return refuse(&problems);
    }

    let gone = p.strs("supersedes");
    let superseded = |x: &J| gone.iter().any(|g| g == x.s("id"));
    let mut out = features.to_vec();
    let (mut written, mut removed): (Vec<String>, Vec<String>) = (vec![], vec![]);
    let record = |f: &mut J| {
        if !f.strs("history").iter().any(|h| h == id) {
            f.list_mut("history").push(id.into());
        }
    };
    let attach = |f: &mut J| {
        let own = f.s("id").to_string();
        let list = f.list_mut("proofs");
        list.retain(|x| !superseded(x));
        for x in p.list("proofs").iter().filter(|x| x.s("feature") == own) {
            let mut x = x.clone();
            // A proof that had not passed joins as pending: no regression until `prove --features` passes it.
            if x.s("status") != "passed" {
                x.put("status", "pending");
                x.drop_key("verdict");
                x.drop_key("evidence");
            }
            list.push(x);
        }
        record(f);
    };
    for c in live_changes(p) {
        let fid = c.s("feature");
        let at = out.iter().position(|f| f.s("id") == fid);
        if c.s("change") == "remove" {
            if let Some(i) = at {
                out.remove(i);
            }
            removed.push(fid.into());
            continue;
        }
        let i = match at {
            Some(i) if c.s("change") != "add" => {
                out[i].put("name", c["name"].clone());
                out[i].put("description", c["after"].clone());
                out[i].drop_key("surfaces");
                out[i].drop_key("dependsOn");
                i
            }
            _ => {
                out.push(json!({ "id": fid, "slug": c["slug"], "name": c["name"], "description": c["after"], "proofs": [], "history": [] }));
                out.len() - 1
            }
        };
        put_links(&mut out[i], c.list("surfaces"), &c.strs("dependsOn"));
        super::language::put(&mut out[i], p.s("language"));
        attach(&mut out[i]);
        written.push(fid.into());
    }
    // A superseded proof of a feature the proposal does not otherwise change goes too.
    for f in out.iter_mut().filter(|f| !written.iter().any(|w| w == f.s("id"))).collect::<Vec<_>>() {
        if f.list("proofs").iter().any(superseded) {
            f.list_mut("proofs").retain(|x| !superseded(x));
            record(f);
            written.push(f.s("id").into());
        }
    }
    out.sort_by(|a, b| locale_cmp(a.s("id"), b.s("id")));
    if let Err(e) = catalog::feature_map(&out, &[]) {
        return refuse(&[format!("the feature map after {id} is invalid: {e}")]);
    }
    let mut next = p.clone().with("status", "applied");
    if !unpassed.is_empty() {
        next.put("appliedWith", json!({ "enforcement": enforcement, "unpassed": unpassed }));
    }
    // What it replaced, so that an amendment can take it back.
    let touched = |f: &&J| written.iter().chain(&removed).any(|w| w == f.s("id"));
    let added: Vec<&String> = written.iter().filter(|w| !features.iter().any(|f| f.s("id") == *w)).collect();
    next.put("appliedFrom", json!({ "features": features.iter().filter(touched).collect::<Vec<_>>(), "added": added }));
    Ok(Applied { proposal: next, features: out, written, removed, unpassed })
}
