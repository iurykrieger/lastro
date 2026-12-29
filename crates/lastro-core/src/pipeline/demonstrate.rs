//! Demonstrations: pictures, recordings, diagrams and tables that show a reviewer each intent's behavior before and
//! after. Lastro does not build them: `lastro demonstrate` always hands the work to the calling agent, checks what it
//! answers and keeps it.

use super::ask::{ask, Ask};
use super::catalog::{required_demonstrations, DEMONSTRATION_KINDS};
use super::proposal::affect_of;
use super::Fail;
use crate::js::{json, locale_cmp, pretty, Get, Set, J};

const STATUSES: [&str; 3] = ["built", "failed", "skipped"];

/// The folder the agent writes a proposal's files to, from the repository's root.
pub fn folder(p: &J) -> String {
    format!(".lastro/demonstrations/{}", p.s("id"))
}

/// `I-02` as the proposal's `P-x.I-02`.
fn whole(p: &J, id: &str) -> String {
    if id.is_empty() || id.contains('.') { id.into() } else { format!("{}.{id}", p.s("id")) }
}

fn also(i: &J) -> J {
    i.list("also").iter().map(|a| a["feature"].clone()).collect()
}

/// What still needs demonstrating: each live intent with no demonstration yet (or the ones named in `only`, tried
/// again), then each feature's global one, once all its intents have theirs and it is missing or stale.
pub fn targets(p: &J, set: &J, only: Option<&[String]>) -> Vec<J> {
    let live = || p.list("intents").iter().filter(|i| i.s("status") != "rejected");
    let demos = set.list("demonstrations");
    let built = |i: &J, kind: Option<&str>| demos.iter().any(|d| d["intent"] == i["id"] && d.s("status") == "built" && kind.is_none_or(|k| d.s("kind") == k));
    let ready = |i: &J| built(i, None) && required_demonstrations(&i.strs("kinds")).into_iter().all(|k| built(i, Some(k)));
    let target = |i: &J| {
        json!({ "intent": i["id"], "feature": i["feature"] })
            .with_if(i.has("also"), "also", also(i))
            .with_if(i.filled("kinds"), "kinds", i.at("kinds").clone())
            .with_if(i.filled("kinds"), "required", required_demonstrations(&i.strs("kinds")))
    };
    if let Some(only) = only {
        let ids: Vec<String> = only.iter().map(|x| whole(p, x)).collect();
        return live().filter(|i| ids.iter().any(|x| x == i.s("id"))).map(target).collect();
    }
    let global = |c: &&J| {
        let f = c.s("feature");
        let mut mine = live().filter(|i| affect_of(i, f).is_some()).peekable();
        let have: Vec<&J> = demos.iter().filter(|d| d.s("intent").is_empty() && d.s("feature") == f).collect();
        mine.peek().is_some() && mine.all(ready) && (have.is_empty() || have.iter().any(|d| d.filled("stale")))
    };
    let intents = live().filter(|i| !demos.iter().any(|d| d["intent"] == i["id"])).map(target);
    intents.chain(p.list("features").iter().filter(|c| c.s("change") != "remove").filter(global).map(|c| json!({ "intent": "", "feature": c["feature"] }))).collect()
}

/// The repository's guides for the kinds the targets require; `read` gives a file's text, or None when it is not there.
pub fn guides(targets: &[J], folder: &str, read: &dyn Fn(&str) -> Option<String>) -> Vec<J> {
    let dir = folder.replace('\\', "/");
    let want = |k: &&str| targets.iter().any(|t| t.list("required").iter().any(|r| r == k));
    let one = |kind: &str| {
        let path = format!("{}/D-{kind}.md", dir.trim_end_matches('/'));
        let content = read(&path);
        json!({ "kind": kind, "path": path, "content": content.as_deref().unwrap_or("") }).with_if(content.is_none(), "missing", true)
    };
    DEMONSTRATION_KINDS.into_iter().filter(want).map(one).collect()
}

/// The request to the calling agent; `setup` asks it to set the repository's tools up first.
pub fn request(p: &J, targets: &[J], tools: &J, setup: bool, guides: &[J]) -> Ask {
    let on = |t: &J, f: &str| t.s("feature") == f || t.list("also").iter().any(|a| a == f);
    let missing: Vec<&str> = guides.iter().filter(|g| g.filled("missing")).map(|g| g.s("path")).collect();
    let task = match (setup, missing.is_empty()) {
        (false, _) => "Build the targets.".into(),
        (true, true) => "Set up the repository's demonstration tools that are missing, check each one, then build the targets.".into(),
        (true, false) => format!(
            "Set up the repository's demonstration tools that are missing, write each guide marked missing in \"guides\" ({}) with how this repository builds that type of demonstration, check each one, then build the targets.",
            missing.join(", ")
        ),
    };
    let case = |c: &J| json!({ "feature": c["feature"], "name": c["name"], "before": c.s("before") }).with_if(c.has("after"), "after", c.at("after").clone());
    let shown = |i: &&J| targets.iter().any(|t| t["intent"] == i["id"] || (t.s("intent").is_empty() && affect_of(i, t.s("feature")).is_some()));
    let intent = |i: &J| {
        json!({ "id": i["id"], "feature": i["feature"] }).with_if(i.has("also"), "also", also(i)).with("change", i["change"].clone()).with("name", i["name"].clone()).with("description", i["description"].clone())
    };
    let user = json!({
        "task": task, "proposal": { "id": p["id"], "name": p["name"] }, "folder": folder(p), "targets": targets,
        "features": p.list("features").iter().filter(|c| targets.iter().any(|t| on(t, c.s("feature")))).map(case).collect::<J>(),
        "intents": p.list("intents").iter().filter(shown).map(intent).collect::<J>(), "tools": tools["tools"],
    })
    .with_if(!guides.is_empty(), "guides", guides.to_vec());
    ask!("demonstrate", "demonstrate", pretty(&user))
}

/// The agent's answer with full ids and `/` in its paths, or every problem found in it.
pub fn check(p: &J, targets: &[J], out: &J) -> Fail<J> {
    let base = folder(p) + "/";
    let mut problems = vec![];
    let slashed = |d: &J, k: &str| d.strs(k).iter().map(|f| f.replace('\\', "/")).collect::<Vec<_>>();
    let complete = |d: &J| {
        let mut d = d.clone();
        d.put("intent", whole(p, d.s("intent")));
        for k in ["rows", "tools"] {
            d.put(k, d.list(k).to_vec());
        }
        for k in ["before", "after"] {
            d.put(k, slashed(&d, k));
        }
        d
    };
    let demos: Vec<J> = out.list("demonstrations").iter().map(complete).collect();
    let is = |d: &J, t: &J| t["intent"] == d["intent"] && t.at("feature") == d.at("feature");
    for (n, d) in demos.iter().enumerate() {
        let (at, status) = (format!("demonstrations[{n}]"), d.s("status"));
        let files: Vec<String> = [d.strs("before"), d.strs("after")].concat();
        if !targets.iter().any(|t| is(d, t)) {
            problems.push(format!("{at}: {} on {} is not a target", if d.filled("intent") { d.s("intent") } else { "global" }, d.s("feature")));
        }
        if !DEMONSTRATION_KINDS.contains(&d.s("kind")) {
            problems.push(format!("{at}: unknown kind \"{}\"", d.s("kind")));
        }
        if !STATUSES.contains(&status) {
            problems.push(format!("{at}: unknown status \"{status}\""));
        }
        problems.extend(files.iter().filter(|f| !f.starts_with(&base) || f.split('/').any(|x| x == "..")).map(|f| format!("{at}: {f} is not under {base}")));
        if status == "built" && files.is_empty() && !d.filled("rows") {
            problems.push(format!("{at}: built with no files and no rows"));
        }
        for side in ["before", "after"] {
            if status == "built" && (d.filled(side) || d.filled("rows")) && crate::js::trim(d.at("captions").s(side)).is_empty() {
                problems.push(format!("{at}: no sentence in captions.{side} saying what happens {side} the change"));
            }
        }
        if status == "failed" && !files.is_empty() {
            problems.push(format!("{at}: failed with files"));
        }
        if status == "failed" && d.list("steps").iter().all(|s| s.filled("ok")) {
            problems.push(format!("{at}: failed with no failing step"));
        }
    }
    for t in targets.iter().filter(|t| !demos.iter().any(|d| is(d, t))) {
        problems.push(format!("no demonstration for {}", if t.filled("intent") { t.s("intent").into() } else { format!("the global demonstration of {}", t.s("feature")) }));
    }
    for t in targets {
        let answered = |k: &str| demos.iter().any(|d| is(d, t) && d.s("kind") == k && ["built", "failed"].contains(&d.s("status")));
        problems.extend(t.strs("required").iter().filter(|k| !answered(k)).map(|k| format!("{}: no {k} demonstration, which its kinds require", t.s("intent"))));
    }
    if !problems.is_empty() {
        return Err(format!("Invalid demonstrations:\n - {}", problems.join("\n - ")));
    }
    Ok(json!({ "demonstrations": demos, "tools": out.list("tools") }))
}

/// The set and the tools with an answer in: it replaces the targets' demonstrations, and the global one of a feature
/// whose intents changed goes stale.
pub fn merge(set: &J, setup: &J, targets: &[J], out: &J) -> (J, J) {
    let is_target = |d: &J| targets.iter().any(|t| t["intent"] == d["intent"] && t["feature"] == d["feature"]);
    let changed = |f: &str| targets.iter().any(|t| t.filled("intent") && (t.s("feature") == f || t.list("also").iter().any(|a| a == f)));
    let mut demos: Vec<J> = set.list("demonstrations").iter().filter(|d| !is_target(d)).cloned().collect();
    demos.iter_mut().filter(|d| d.s("intent").is_empty() && changed(d.s("feature"))).for_each(|d| d.put("stale", true));
    demos.extend(out.list("demonstrations").iter().cloned());
    let mut tools: Vec<J> = setup.list("tools").iter().filter(|x| !out.list("tools").iter().any(|y| y["id"] == x["id"])).chain(out.list("tools")).cloned().collect();
    tools.sort_by(|a, b| locale_cmp(a.s("id"), b.s("id")));
    (json!({ "proposal": set["proposal"], "demonstrations": demos }), json!({ "tools": tools }))
}

/// Marks the failed demonstrations of these intents as skipped: they are reviewed without one.
pub fn skip(p: &J, set: &J, intents: &[String]) -> J {
    let ids: Vec<String> = intents.iter().map(|x| whole(p, x)).collect();
    let mut next = set.clone();
    next.list_mut("demonstrations").iter_mut().filter(|d| ids.iter().any(|x| x == d.s("intent")) && d.s("status") == "failed").for_each(|d| d.put("status", "skipped"));
    next
}
