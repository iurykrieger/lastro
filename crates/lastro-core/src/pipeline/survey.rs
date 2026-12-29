//! Bootstrap: features and proofs for a repository that already exists.
//!
//! The survey reads the repository's digest (files, tests and commits; see `host::scan`) instead of prose and proposes one
//! intent for each behavior the code shows today, each grounded in files, tests and commits of the digest. People review
//! it like any proposal. The code is the reference: a proof that fails means the description is wrong, or the code has a
//! bug the team now has to decide about. With `--surfaces` it only proposes how each feature is reached.

use super::ask::{ask, Ask};
use super::catalog::surface_problems;
use super::proposal::{baseline_of, from_extraction, Extraction};
use super::{refuse, Fail};
use crate::js::{canonical, compact, hash_of, is_slug, json, locale_cmp, pretty, slice16, trim, unique, Get, Set, J};

pub fn digest_hash(d: &J) -> String {
    let mut core = d.clone();
    core.drop_key("hash");
    hash_of(&core)
}

/// What a value is in a message: JavaScript writes a missing one as `undefined`.
fn said(x: &J, k: &str) -> String {
    match x.get(k) {
        None => "undefined".into(),
        Some(J::String(s)) => s.clone(),
        Some(v) => compact(v),
    }
}

/// A commit named by its whole hash or at least 7 of its first letters.
fn commit<'a>(digest: &'a J, r: &str) -> Option<&'a J> {
    let r = trim(r).to_lowercase();
    let mut hits = digest.list("commits").iter().filter(|c| r.len() >= 7 && c.s("sha").starts_with(&r));
    hits.next().filter(|_| hits.next().is_none())
}

fn domain_problem(d: &J) -> Option<String> {
    if !d.is_object() {
        return Some("not a domain".into());
    }
    let integer = |k: &str| d.get(k).is_none_or(|v| v.as_f64().is_some_and(|n| n.fract() == 0.0));
    let (ok, why) = match d.s("type") {
        "bool" => (true, ""),
        "enum" => (d.filled("values") && d.list("values").iter().all(|v| v.is_string() || v.is_number()), "enum needs values"),
        "int" => (integer("min") && integer("max"), "int bounds must be integers"),
        "string" => (d.get("examples").is_none_or(|l| l.as_array().is_some_and(|l| l.iter().all(J::is_string))), "string examples must be strings"),
        _ => return Some(format!("unknown domain type \"{}\"", said(d, "type"))),
    };
    (!ok).then(|| why.into())
}

/// A model's shape. The expressions in it are checked when proofs use them.
pub fn model_problems(at: &str, m: &J) -> Vec<String> {
    if !m.is_object() {
        return vec![format!("{at}: not a model")];
    }
    let mut out = vec![];
    if m.s("name").is_empty() {
        out.push(format!("{at}: model needs a name"));
    }
    for side in ["inputs", "outputs"] {
        let t = m.at(side);
        if t.keys().is_empty() {
            out.push(format!("{at}: model needs {side}"));
        }
        out.extend(t.keys().iter().filter_map(|k| Some(format!("{at}.{side}.{k}: {}", domain_problem(&t[k])?))));
    }
    out
}

/// The proposal's prose: what the survey read, one section per feature and one line per behavior with its grounds.
pub fn report(digest: &J, out: &J) -> String {
    let named = |r: &String| match commit(digest, r) {
        Some(c) => format!("{} ({})", slice16(c.s("sha"), 7), c.s("subject")),
        None => slice16(r, 7).into(),
    };
    let code = |l: Vec<String>| l.iter().map(|x| format!("`{x}`")).collect::<Vec<_>>().join(", ");
    let count = |k: &str| digest.list(k).len();
    let from = if digest.filled("head") { format!("commit {}", slice16(digest.s("head"), 12)) } else { "a folder outside git".into() };
    let scope = if digest.filled("scope") { format!(", scope {}", digest.strs("scope").join(", ")) } else { String::new() };
    let mut l = vec![format!("# {}", out.s("name")), String::new(), out.s("description").into(), String::new()];
    l.push(format!("Read from {from}: {} files, {} tests, {} of {} commits{scope}.", count("files"), count("tests"), count("commits"), digest.at("totals").at("commits")));
    l.push(String::new());
    for f in out.list("features") {
        l.extend([format!("## {} ({}, {}, {} confidence)", f.s("name"), f.s("slug"), f.s("change"), f.s("confidence")), String::new(), f.s("description").into(), String::new()]);
        for b in f.list("behaviors") {
            l.push(format!("- {}", b.s("description")));
            let mut g = vec![];
            if b.filled("files") {
                g.push(format!("files {}", code(b.strs("files"))));
            }
            if b.filled("tests") {
                g.push(format!("tests {}", code(b.strs("tests"))));
            }
            if b.filled("commits") {
                g.push(format!("commits {}", b.strs("commits").iter().map(named).collect::<Vec<_>>().join(", ")));
            }
            if !g.is_empty() {
                l.push(format!("  Grounds: {}.", g.join("; ")));
            }
        }
        l.push(String::new());
    }
    if out.filled("notCovered") {
        l.extend(["## Not covered".into(), String::new()]);
        l.extend(out.list("notCovered").iter().map(|n| format!("- `{}`: {}", n.s("path"), n.s("reason"))));
        l.push(String::new());
    }
    l.join("\n").trim_end().to_string() + "\n"
}

/// What a bootstrap is read against.
pub struct Survey<'a> {
    /// The proposal's id, when the caller chose it; else its slug gives it.
    pub id: Option<&'a str>,
    pub digest: &'a J,
    pub submitted_by: &'a str,
    pub features: &'a [J],
    pub policy: &'a J,
    /// The models and subjects already declared.
    pub models: &'a J,
    pub subjects: &'a J,
}

fn grounds(b: &J, confidence: &J, digest: &J, problems: &mut Vec<String>) -> J {
    let at = format!("behavior \"{}\"", b.s("slug"));
    let known = |list: &str, key: &str, x: &String| digest.list(list).iter().any(|y| y.s(key) == x);
    let (mut files, mut tests, mut commits) = (vec![], vec![], vec![]);
    for f in b.strs("files") {
        if known("files", "path", &f) { files.push(f) } else { problems.push(format!("{at}: file {f} is not in the digest")) }
    }
    for t in b.strs("tests") {
        if known("tests", "id", &t) { tests.push(t) } else { problems.push(format!("{at}: test {t} is not in the digest (use \"<file>::<name>\")")) }
    }
    for c in b.strs("commits") {
        match commit(digest, &c) {
            Some(x) => commits.push(x.s("sha").to_string()),
            None => problems.push(format!("{at}: commit {c} is not in the digest (or the prefix is ambiguous)")),
        }
    }
    if !b.filled("files") && !b.filled("tests") {
        problems.push(format!("{at}: needs at least one file or test as grounds"));
    }
    json!({ "files": unique(files), "tests": unique(tests), "commits": unique(commits), "confidence": confidence })
}

/// The bootstrap proposal a survey's answer makes. Every behavior becomes an intent that adds one feature, or modifies
/// one that has no proofs yet.
pub fn proposal(s: &Survey, out: &J, warnings: &mut Vec<String>) -> Fail<J> {
    let mut problems = vec![];
    let mut all_grounds = vec![];
    if !out.filled("features") {
        problems.push("the survey found no feature".into());
    }
    for f in out.list("features") {
        let at = format!("feature \"{}\"", f.s("slug"));
        let have = s.features.iter().find(|x| x.s("slug") == f.s("slug"));
        if !is_slug(f.s("slug")) {
            problems.push(format!("{at}: slug is not kebab-case"));
        }
        match (f.s("change"), have) {
            ("add", Some(x)) => problems.push(format!("{at}: already exists as {}; modify it or leave it out", x.s("id"))),
            ("modify", None) => problems.push(format!("{at}: modify names an unknown feature")),
            ("modify", Some(x)) if x.filled("proofs") => problems.push(format!("{at}: {} already has proofs; change proven behavior with a proposal, not a bootstrap", x.s("id"))),
            ("add" | "modify", _) => {}
            _ => problems.push(format!("{at}: a bootstrap only adds or modifies features, not \"{}\"", said(f, "change"))),
        }
        if !["high", "medium", "low"].contains(&f.s("confidence")) {
            problems.push(format!("{at}: confidence must be high, medium or low"));
        }
        if !f.filled("behaviors") {
            problems.push(format!("{at}: no behavior"));
        }
        all_grounds.extend(f.list("behaviors").iter().map(|b| grounds(b, f.at("confidence"), s.digest, &mut problems)).collect::<Vec<_>>());
    }

    // The models and subjects the proofs will need, reviewed with the intents.
    let (mut models, mut subjects) = (json!({}), json!({}));
    for m in out.list("models") {
        let name = m.s("name");
        let Ok(model) = serde_json::from_str::<J>(m.s("json")) else {
            problems.push(format!("model {name}: not valid JSON"));
            continue;
        };
        let mut errs = model_problems(&format!("model {name}"), &model);
        if model.s("name") != name {
            errs.push(format!("model {name}: its json names \"{}\"", said(&model, "name")));
        }
        if s.models.has(name) {
            errs.push(format!("model {name} is already declared in docs/models"));
        }
        if errs.is_empty() {
            models.put(name, model);
        }
        problems.extend(errs);
    }
    for x in out.list("subjects") {
        let (name, model) = (x.s("name"), x.s("model"));
        if name.is_empty() || x.s("module").is_empty() {
            problems.push(format!("subject \"{name}\": needs a name and a module"));
        }
        if s.subjects.has(name) {
            problems.push(format!("subject {name} is already declared in docs/subjects"));
        }
        if !model.is_empty() && !models.has(model) && !s.models.has(model) {
            problems.push(format!("subject {name}: unknown model {model}"));
        }
        subjects.put(name, json!({ "module": x["module"] }).with_if(!["", "default"].contains(&x.s("export")), "export", x.at("export").clone()));
    }
    if !problems.is_empty() {
        return refuse(&problems);
    }

    let prose = report(s.digest, out);
    let intent = |f: &J, b: &J| {
        json!({
            "slug": b["slug"], "name": b["name"], "description": b["description"], "change": f["change"], "feature": f["slug"],
            "provability": b["provability"], "beyondProofReason": b["beyondProofReason"], "quote": b["description"], "replaces": [],
        })
    };
    let decision = |d: &J| json!({ "slug": d["slug"], "name": d["name"], "question": d["question"], "options": d["options"], "recommended": d["recommended"], "intents": d["behaviors"] });
    let extracted = json!({
        "name": out["name"], "slug": out["slug"], "description": out["description"],
        "intents": out.list("features").iter().flat_map(|f| f.list("behaviors").iter().map(move |b| intent(f, b))).collect::<J>(),
        "features": out.list("features").iter().map(|f| json!({ "slug": f["slug"], "change": f["change"], "name": f["name"], "after": f["description"] })).collect::<J>(),
        "decisions": out.list("decisions").iter().map(decision).collect::<J>(),
        "notPromised": out.list("notCovered").iter().map(|n| format!("Not covered: {} ({})", n.s("path"), n.s("reason"))).collect::<J>(),
    });
    let mut p = from_extraction(&Extraction { id: s.id, prose: &prose, submitted_by: s.submitted_by, features: s.features, policy: s.policy, models: &J::Null }, &extracted, warnings)?;
    for (i, g) in p.list_mut("intents").iter_mut().zip(all_grounds) {
        i.put("grounds", g);
    }
    p.put("origin", json!({ "kind": "bootstrap", "head": s.digest["head"], "digest": s.digest["hash"], "scope": s.digest["scope"] }));
    if !models.keys().is_empty() || !subjects.keys().is_empty() {
        p.put("setup", json!({ "models": models, "subjects": subjects }));
    }
    Ok(p)
}

pub fn is_bootstrap(p: &J) -> bool {
    p.at("origin").s("kind") == "bootstrap"
}

/// The models and subjects of the configuration with the ones a proposal brings.
pub fn setup_of(p: &J, models: &J, subjects: &J) -> (J, J) {
    let join = |own: &J, k: &str| {
        let mut all = if own.is_null() { json!({}) } else { own.clone() };
        p.at("setup").at(k).as_object().into_iter().flatten().for_each(|(k, v)| all.put(k, v.clone()));
        all
    };
    (join(models, "models"), join(subjects, "subjects"))
}

/// What a failing proof means in a bootstrap.
pub const FEEDBACK_NOTE: &str = "This is a bootstrap proposal: the proofs describe the code as it is today, so do not change the code to make them pass. A failing proof means the feature or the proof misreads the code (amend the intent and derive again), or the code has a bug the team must decide about (reject the intent, or keep it and open a proposal that fixes the code).";

/// The digest's areas, largest first: how a large repository splits its bootstrap.
pub fn suggest_scopes(digest: &J) -> Vec<String> {
    let files = |a: &J| a.at("files").as_u64().unwrap_or(0);
    let mut areas: Vec<&J> = digest.list("areas").iter().filter(|a| files(a) > 0 && a.s("path") != ".").collect();
    areas.sort_by(|a, b| files(b).cmp(&files(a)).then_with(|| locale_cmp(a.s("path"), b.s("path"))));
    areas.iter().map(|a| a.s("path").into()).collect()
}

fn source(excerpts: &[J]) -> String {
    let one = |e: &J| format!("<file path=\"{}\"{}>\n{}\n</file>", e.s("path"), if e.filled("truncated") { " truncated=\"true\"" } else { "" }, e.s("text"));
    format!("<source>\n{}\n</source>", excerpts.iter().map(one).collect::<Vec<_>>().join("\n"))
}

/// The survey step. An excerpt is `{path, text, truncated}`.
pub fn survey(digest: &J, excerpts: &[J], features: &[J], models: &J) -> Ask {
    let recorded: J = features.iter().map(|f| json!({ "slug": f["slug"], "name": f["name"], "description": f["description"], "proofs": f.list("proofs").len() })).collect();
    let file = |f: &J| json!({ "path": f["path"], "role": f["role"], "lines": f["lines"] }).with_if(f.filled("symbols"), "symbols", f.at("symbols").clone());
    let change = |c: &J| {
        json!({ "sha": c["sha"], "date": slice16(c.s("date"), 10), "subject": c["subject"] })
            .with_if(c.filled("body"), "body", c.at("body").clone())
            .with("files", c["files"].clone())
            .with_if(c.filled("moreFiles"), "moreFiles", c.at("moreFiles").clone())
    };
    let mut view = json!({});
    for k in ["head", "scope", "totals", "truncated", "manifests", "areas"] {
        view.put(k, digest[k].clone());
    }
    view.put("files", digest.list("files").iter().map(file).collect::<J>());
    view.put("tests", digest.list("tests").iter().map(|t| t["id"].clone()).collect::<J>());
    view.put("commits", digest.list("commits").iter().map(change).collect::<J>());
    let mut l = vec![format!("<features>\n{}\n</features>", pretty(&recorded))];
    if !models.keys().is_empty() {
        l.push(format!("<declared-models>\n{}\n</declared-models>", compact(&json!(models.keys()))));
    }
    l.push(format!("<digest>\n{}\n</digest>", pretty(&view)));
    l.push(source(excerpts));
    l.push("Excerpts are cut to a budget. If you can read the repository yourself, open any file of the digest you need; cite only paths, tests and commits that are in the digest.".into());
    ask!("survey", "survey", l.join("\n\n"))
}

// Surfaces ----------------------------------------------------------------------------------------------------------

/// The features a surfaces bootstrap proposes for: the ones with none yet.
pub fn without_surfaces(features: &[J]) -> Vec<&J> {
    features.iter().filter(|f| !f.filled("surfaces")).collect()
}

/// The survey step that only asks how each feature is reached.
pub fn surfaces(digest: &J, excerpts: &[J], features: &[J]) -> Ask {
    let open: J = without_surfaces(features).iter().map(|f| json!({ "slug": f["slug"], "name": f["name"], "description": f["description"] })).collect();
    let recorded: J = features.iter().filter(|f| f.filled("surfaces")).map(|f| json!({ "slug": f["slug"], "name": f["name"] })).collect();
    let files: J = digest.list("files").iter().map(|f| json!({ "path": f["path"], "symbols": f["symbols"] })).collect();
    let l = [
        format!("<features-without-surfaces>\n{}\n</features-without-surfaces>", pretty(&open)),
        format!("<features-with-surfaces>\n{}\n</features-with-surfaces>", compact(&recorded)),
        format!("<digest>\n{}\n</digest>", canonical(&json!({ "files": files, "manifests": digest["manifests"] }))),
        source(excerpts),
    ];
    ask!("survey", "surfaces", l.join("\n\n"))
}

/// The proposal of its answer: intents that only add surfaces and dependencies, and never change a description.
pub fn surfaces_proposal(s: &Survey, out: &J) -> Fail<J> {
    let id = s.id.unwrap_or("P-bootstrap-surfaces");
    let by_slug = |slug: &str| s.features.iter().find(|f| f.s("slug") == slug);
    let (mut problems, mut intents, mut changes) = (vec![], vec![], vec![]);
    for f in out.list("features") {
        let at = format!("feature \"{}\"", f.s("slug"));
        let Some(u) = by_slug(f.s("slug")) else {
            problems.push(format!("{at}: unknown feature"));
            continue;
        };
        let refused = if u.filled("surfaces") {
            format!("{} already has surfaces; change them with a proposal", u.s("id"))
        } else if !trim(f.s("description")).is_empty() && trim(f.s("description")) != trim(u.s("description")) {
            "a surfaces bootstrap never changes a description".into()
        } else if !f.filled("surfaces") && !f.filled("dependsOn") {
            "adds no surface or dependency".into()
        } else {
            String::new()
        };
        if !refused.is_empty() {
            problems.push(format!("{at}: {refused}"));
            continue;
        }
        let mut deps = vec![];
        for d in f.strs("dependsOn") {
            match by_slug(&d) {
                Some(x) => deps.push(x.s("id").to_string()),
                None => {
                    problems.push(format!("{at}: depends on unknown feature \"{d}\""));
                    deps.push(d);
                }
            }
        }
        let surfaces: J = f.list("surfaces").to_vec().into();
        problems.extend(surface_problems(&json!({ "id": u["id"], "surfaces": surfaces, "dependsOn": deps })));
        problems.extend(f.strs("files").iter().filter(|p| !s.digest.list("files").iter().any(|x| x.s("path") == *p)).map(|p| format!("{at}: file {p} is not in the digest")));
        let iid = format!("{id}.I-{:02}", intents.len() + 1);
        let what = f.list("surfaces").iter().map(|x| format!("{} {} ({})", x.s("kind"), x.s("locator"), x.s("name"))).chain(deps.iter().map(|d| format!("depends on {d}"))).collect::<Vec<_>>().join("; ");
        intents.push(json!({
            "id": iid, "slug": slice16(&format!("surfaces-of-{}", u.s("slug")), 80).trim_end_matches('-'), "name": format!("Surfaces of {}", u.s("name")),
            "description": format!("{} is reached through: {what}.", u.s("id")), "change": "modify", "feature": u["id"], "provability": "empirical",
            "source": { "quote": "", "start": 0, "end": 0 }, "replaces": [], "status": "proposed", "approvals": [],
            "grounds": { "files": f.strs("files"), "tests": [], "commits": [], "confidence": "medium" },
        }));
        changes.push(
            json!({ "feature": u["id"], "slug": u["slug"], "change": "modify", "name": u["name"], "before": u["description"], "after": u["description"], "intents": [iid] })
                .with_if(f.filled("surfaces"), "surfaces", surfaces)
                .with_if(!deps.is_empty(), "dependsOn", deps),
        );
    }
    if intents.is_empty() && problems.is_empty() {
        problems.push("the survey proposed no surface".into());
    }
    problems.extend(intents.iter().filter(|i| !is_slug(i.s("slug"))).map(|i| format!("{}: slug \"{}\" is not kebab-case", i.s("id"), i.s("slug"))));
    if !problems.is_empty() {
        return refuse(&problems);
    }
    let prose = intents.iter().map(|i| format!("- {}", i.s("description"))).collect::<Vec<_>>().join("\n");
    Ok(json!({
        "lastro": "proposal/v1", "id": id, "slug": "bootstrap-surfaces", "name": "Bootstrap the feature map",
        "description": format!("The surfaces and dependencies of {} feature(s), read from the code. Descriptions are unchanged.", intents.len()),
        "status": "open", "submittedBy": s.submitted_by, "prose": prose, "baseline": baseline_of(s.features), "intents": intents, "features": changes,
        "decisions": [], "threads": [], "notPromised": ["A surfaces bootstrap does not change what any feature does."], "policy": s.policy, "proofs": [], "supersedes": [],
        "origin": { "kind": "bootstrap", "head": s.digest["head"], "digest": s.digest["hash"], "scope": s.digest["scope"], "surfaces": true },
    }))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_survey_cites_only_what_the_digest_has() {
        let digest = json!({ "head": null, "scope": [], "hash": "h", "files": [{ "path": "a.ts" }], "tests": [], "commits": [{ "sha": "abcdef0123", "subject": "x" }], "totals": { "commits": 1 } });
        let policy = json!({ "approvals": 1 });
        let s = Survey { id: None, digest: &digest, submitted_by: "me", features: &[], policy: &policy, models: &J::Null, subjects: &J::Null };
        let behavior = |file: &str| json!({ "slug": "adds", "name": "Adds", "description": "It adds.", "provability": "formal", "beyondProofReason": "", "files": [file], "tests": [], "commits": ["abcdef0"] });
        let out = |file: &str| json!({ "name": "N", "slug": "n", "description": "D", "features": [{ "slug": "sum", "change": "add", "name": "Sum", "description": "It adds.", "confidence": "high", "behaviors": [behavior(file)] }], "models": [{ "name": "m", "json": "{\"name\":\"m\",\"inputs\":{\"a\":{\"type\":\"bool\"}},\"outputs\":{\"b\":{\"type\":\"bool\"}}}" }] });
        let p = proposal(&s, &out("a.ts"), &mut vec![]).unwrap();
        assert_eq!(p["intents"][0]["grounds"]["commits"], json!(["abcdef0123"]));
        assert!(p["setup"]["models"].has("m") && p.s("prose").contains("  Grounds: files `a.ts`; commits abcdef0 (x)."));
        assert!(proposal(&s, &out("b.ts"), &mut vec![]).unwrap_err().contains("file b.ts is not in the digest"));
    }
}
