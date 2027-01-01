//! The fixed lists a proposal picks from (intent kinds, demonstrations, surfaces, views) and what is computed over
//! features: their map, and the line difference between two descriptions.

use crate::js::{flat, json, js_space, trim, unique, words, Get, Set, J};
use crate::pipeline::Fail;

/// An intent's kinds, each with the demonstration it requires.
pub const INTENT_KINDS: [(&str, &str); 9] = [
    ("ui", "screenshot"),
    ("flow", "recording"),
    ("data", "data"),
    ("logic", "examples"),
    ("lifecycle", "statechart"),
    ("integration", "sequence"),
    ("api", "api"),
    ("command", "terminal"),
    ("tests", "terminal"),
];
pub const DEMONSTRATION_KINDS: [&str; 9] = ["screenshot", "recording", "flowchart", "sequence", "statechart", "data", "examples", "terminal", "api"];
pub const DEFAULT_GUIDES_FOLDER: &str = "docs/demonstrations";
pub const SURFACE_KINDS: [&str; 4] = ["screen", "route", "command", "api"];
pub const BEYOND_PROOF_REASONS: [&str; 5] = ["external-code", "world-facts", "termination-timing", "human-judgment", "unstated"];

pub fn kind_names() -> Vec<&'static str> {
    INTENT_KINDS.iter().map(|k| k.0).collect()
}

pub fn is_intent_kind(k: &str) -> bool {
    INTENT_KINDS.iter().any(|x| x.0 == k)
}

/// The kinds named, in the list's order.
pub fn ordered_kinds(named: &[String]) -> Vec<&'static str> {
    kind_names().into_iter().filter(|k| named.iter().any(|n| n == k)).collect()
}

/// The demonstrations an intent requires: the union of what its kinds do.
pub fn required_demonstrations(kinds: &[String]) -> Vec<&'static str> {
    DEMONSTRATION_KINDS.into_iter().filter(|d| INTENT_KINDS.iter().any(|(k, w)| w == d && kinds.iter().any(|x| x == k))).collect()
}

// Features and what they need ---------------------------------------------------------------------------------------

pub fn surface_problems(f: &J) -> Vec<String> {
    let id = f.s("slug");
    let mut errs = vec![];
    for (i, s) in f.list("surfaces").iter().enumerate() {
        let at = format!("{id}.surfaces[{i}]");
        if !SURFACE_KINDS.contains(&s.s("kind")) {
            errs.push(format!("{at}: kind must be one of {}", SURFACE_KINDS.join(", ")));
        }
        for k in ["name", "locator"] {
            if trim(s.s(k)).is_empty() {
                errs.push(format!("{at}: {k} is required"));
            }
        }
    }
    if f.get("dependsOn").is_some_and(|d| !d.as_array().is_some_and(|l| l.iter().all(J::is_string))) {
        errs.push(format!("{id}.dependsOn: must be a list of feature slugs"));
    }
    errs
}

/// Every feature with its surfaces, what it needs and what needs it: `{features: [...]}`. The features in `removed` are
/// left out.
pub fn feature_map(features: &[J], removed: &[String]) -> Fail<J> {
    let mut problems: Vec<String> = features.iter().flat_map(surface_problems).collect();
    if !problems.is_empty() {
        return Err(problems.join("; "));
    }
    let mut live: Vec<&J> = features.iter().filter(|f| !removed.iter().any(|r| r == f.s("slug"))).collect();
    live.sort_by_key(|f| f.s("slug"));
    let ids: Vec<&str> = live.iter().map(|f| f.s("slug")).collect();
    let mut deps: Vec<Vec<String>> = vec![];
    for f in &live {
        let mut own = f.strs("dependsOn");
        own.sort();
        for d in &own {
            if removed.contains(d) {
                problems.push(format!("{} depends on {d}, which is removed", f.s("slug")));
            } else if !ids.contains(&d.as_str()) {
                problems.push(format!("{} depends on {d}, which does not exist", f.s("slug")));
            }
        }
        own.dedup();
        own.retain(|d| ids.contains(&d.as_str()));
        deps.push(own);
    }
    if let Some(mut cycle) = find_cycle(&ids, &deps) {
        cycle.push(cycle[0]);
        problems.push(format!("dependency cycle: {}", cycle.join(" -> ")));
    }
    if !problems.is_empty() {
        return Err(problems.join("; "));
    }
    let list: Vec<J> = live
        .iter()
        .zip(&deps)
        .map(|(f, own)| {
            let mut surfaces = f.list("surfaces").to_vec();
            surfaces.sort_by_key(|s| format!("{}\0{}", s.s("kind"), s.s("locator")));
            let dependents: Vec<&str> = ids.iter().zip(&deps).filter(|(_, d)| d.iter().any(|x| x == f.s("slug"))).map(|(i, _)| *i).collect();
            json!({ "slug": f.s("slug"), "name": f.s("name"), "surfaces": surfaces, "reachable": f.filled("surfaces"), "dependsOn": own, "dependents": dependents }).with_if(f.filled("id"), "id", f.at("id").clone())
        })
        .collect();
    Ok(json!({ "features": list }))
}

fn find_cycle<'a>(ids: &[&'a str], deps: &[Vec<String>]) -> Option<Vec<&'a str>> {
    fn visit(k: usize, ids: &[&str], deps: &[Vec<String>], done: &mut [bool], stack: &mut Vec<usize>) -> Option<Vec<usize>> {
        stack.push(k);
        for d in &deps[k] {
            let n = ids.iter().position(|i| i == d).expect("a feature that exists");
            if let Some(at) = stack.iter().position(|x| *x == n) {
                let mut cycle = stack[at..].to_vec();
                // The ids are sorted: the cycle starts at its lowest one.
                let low = (0..cycle.len()).min_by_key(|i| cycle[*i]).unwrap_or(0);
                cycle.rotate_left(low);
                return Some(cycle);
            }
            if !done[n] {
                if let Some(c) = visit(n, ids, deps, done, stack) {
                    return Some(c);
                }
            }
        }
        stack.pop();
        done[k] = true;
        None
    }
    let mut done = vec![false; ids.len()];
    (0..ids.len()).find_map(|k| if done[k] { None } else { visit(k, ids, deps, &mut done, &mut vec![]) }).map(|c| c.into_iter().map(|k| ids[k]).collect())
}

/// The features that need, directly or through others, the ones that changed.
pub fn affected_by(map: &J, changed: &[String]) -> Vec<String> {
    let mut queue = changed.to_vec();
    queue.sort();
    let (mut seen, mut at): (Vec<String>, usize) = (vec![], 0);
    while at < queue.len() {
        for d in map.list("features").iter().find(|f| f.s("slug") == queue[at]).map(|f| f.strs("dependents")).unwrap_or_default() {
            if !seen.contains(&d) {
                seen.push(d.clone());
                queue.push(d);
            }
        }
        at += 1;
    }
    seen.retain(|s| !changed.contains(s));
    seen.sort();
    seen
}

pub fn render_map(map: &J, affected: &[String]) -> String {
    let mut lines = vec![];
    for f in map.list("features") {
        lines.push(format!("{} {}{}", f.s("slug"), f.s("name"), if affected.iter().any(|a| a == f.s("slug")) { "  (affected)" } else { "" }));
        if f.list("surfaces").is_empty() {
            lines.push("  not reachable by the driver: no surface".into());
        }
        lines.extend(f.list("surfaces").iter().map(|s| format!("  {} {}: {}", s.s("kind"), s.s("locator"), s.s("name"))));
        for (k, words) in [("dependsOn", "depends on"), ("dependents", "needed by")] {
            if f.filled(k) {
                lines.push(format!("  {words} {}", f.strs(k).join(", ")));
            }
        }
    }
    lines.join("\n") + "\n"
}

/// A feature's surfaces and dependencies after a change adds and removes some.
pub fn merge_links(existing: &J, add_surfaces: &[J], remove_surfaces: &[String], add_deps: &[String], remove_deps: &[String]) -> Fail<(Vec<J>, Vec<String>)> {
    let mut surfaces = existing.list("surfaces").to_vec();
    for loc in remove_surfaces {
        let k = surfaces.iter().position(|s| s.s("locator") == loc).ok_or(format!("cannot remove surface {loc}: the feature does not have it"))?;
        surfaces.remove(k);
    }
    for s in add_surfaces {
        if !surfaces.iter().any(|x| x.s("locator") == s.s("locator")) {
            surfaces.push(s.clone());
        }
    }
    let mut deps = existing.strs("dependsOn");
    for d in remove_deps {
        let k = deps.iter().position(|x| x == d).ok_or(format!("cannot remove dependency on {d}: the feature does not have it"))?;
        deps.remove(k);
    }
    deps.extend(add_deps.iter().cloned());
    Ok((surfaces, unique(deps)))
}

/// Only the surfaces and dependencies that are not empty, as a feature and a change keep them.
pub fn put_links(to: &mut J, surfaces: &[J], deps: &[String]) {
    if !surfaces.is_empty() {
        to.put("surfaces", surfaces.to_vec());
    }
    if !deps.is_empty() {
        to.put("dependsOn", deps.to_vec());
    }
}

// Views: pictures extracted with an intent, never code -------------------------------------------------------------

pub const VIEW_KINDS: [&str; 8] = ["layout", "table", "heatmap", "line", "bar", "statechart", "flow", "graph"];
pub const LAYOUT_BLOCKS: [&str; 10] = ["page", "sidebar", "header", "card", "table", "form", "button", "chart", "graph", "text"];
pub const BLOCK_MARKS: [&str; 4] = ["add", "change", "remove", "same"];

/// The JSON schema of one view in the extraction's answer.
pub fn view_schema() -> J {
    let s = json!({ "type": "string" });
    let texts = json!({ "type": "array", "items": s });
    let object = |keys: &[&str], props: J| json!({ "type": "object", "additionalProperties": false, "required": keys, "properties": props });
    object(
        &["kind", "title", "model", "fields", "rows", "blocks", "nodes", "edges"],
        json!({
            "kind": { "type": "string", "enum": VIEW_KINDS },
            "title": s,
            "model": s,
            "fields": texts,
            "rows": { "type": "array", "items": texts },
            "blocks": { "type": "array", "items": object(&["id", "block", "label", "mark", "parent"], json!({ "id": s, "block": { "type": "string", "enum": LAYOUT_BLOCKS }, "label": s, "mark": { "type": "string", "enum": BLOCK_MARKS }, "parent": s })) },
            "nodes": { "type": "array", "items": object(&["id", "label"], json!({ "id": s, "label": s })) },
            "edges": { "type": "array", "items": object(&["from", "to", "label"], json!({ "from": s, "to": s, "label": s })) },
        }),
    )
}

fn unique_id(before: &[J], x: &J, what: &str, problems: &mut Vec<String>) {
    let id = x.s("id");
    if id.is_empty() {
        problems.push(format!("a {what} needs an id"));
    } else if before.iter().any(|b| b.s("id") == id) {
        problems.push(format!("duplicate {what} id \"{id}\""));
    }
}

/// One extracted view against the catalog and the input-to-output models: as stored, or what is wrong with it.
pub fn check_view(v: &J, models: &J) -> Result<J, Vec<String>> {
    let mut problems = vec![];
    let kind = v.s("kind");
    if !VIEW_KINDS.contains(&kind) {
        return Err(vec![format!("unknown kind \"{kind}\"")]);
    }
    let title = trim(v.s("title"));
    if title.is_empty() {
        problems.push("a view needs a title".into());
    }
    let mut view = json!({ "kind": kind, "title": title });
    let name = trim(v.s("model"));
    let model = models.at(name);
    let known = model.is_object();
    if !name.is_empty() && !known {
        problems.push(format!("unknown model \"{name}\""));
    }
    match kind {
        "layout" => {
            let blocks = v.list("blocks");
            if blocks.is_empty() {
                problems.push("a layout needs blocks".into());
            }
            for (k, b) in blocks.iter().enumerate() {
                unique_id(&blocks[..k], b, "block", &mut problems);
                if !LAYOUT_BLOCKS.contains(&b.s("block")) {
                    problems.push(format!("unknown block \"{}\"", b.s("block")));
                }
                if !BLOCK_MARKS.contains(&b.s("mark")) {
                    problems.push(format!("unknown mark \"{}\"", b.s("mark")));
                }
            }
            for b in blocks {
                let parent = b.s("parent");
                if !parent.is_empty() && (parent == b.s("id") || !blocks.iter().any(|x| x.s("id") == parent)) {
                    problems.push(format!("block \"{}\" names unknown parent \"{parent}\"", b.s("id")));
                }
            }
            view.put("blocks", blocks.iter().map(|b| json!({ "id": b.s("id"), "block": b.s("block"), "label": b.s("label"), "mark": b.s("mark"), "parent": b.s("parent") })).collect::<Vec<_>>());
        }
        "table" | "heatmap" | "line" | "bar" => {
            let fields = v.strs("fields");
            let need = match kind {
                "table" => 1,
                "heatmap" => 3,
                _ => 2,
            };
            if if kind == "heatmap" { fields.len() != 3 } else { fields.len() < need } {
                problems.push(format!("a {kind} needs {} {need} field{}", if kind == "heatmap" { "exactly" } else { "at least" }, if need > 1 { "s" } else { "" }));
            }
            if unique(fields.clone()).len() != fields.len() {
                problems.push("duplicate field".into());
            }
            for f in &fields {
                if trim(f).is_empty() {
                    problems.push("a field needs a name".into());
                } else if known && !model.at("inputs").has(f) && !model.at("outputs").has(f) {
                    problems.push(format!("unknown field \"{f}\" in model \"{name}\""));
                }
            }
            for (k, r) in v.list("rows").iter().enumerate() {
                let n = r.as_array().map_or(0, Vec::len);
                if n != fields.len() {
                    problems.push(format!("row {} has {n} values for {} fields", k + 1, fields.len()));
                }
            }
            view = view.with_if(known, "model", name).with("fields", fields).with("rows", v.list("rows").to_vec());
        }
        _ => {
            let nodes = v.list("nodes");
            if nodes.is_empty() {
                problems.push(format!("a {kind} needs nodes"));
            }
            for (k, n) in nodes.iter().enumerate() {
                unique_id(&nodes[..k], n, "node", &mut problems);
            }
            for e in v.list("edges") {
                for end in [e.s("from"), e.s("to")] {
                    if !nodes.iter().any(|n| n.s("id") == end) {
                        problems.push(format!("edge {} -> {} names unknown node \"{end}\"", e.s("from"), e.s("to")));
                    }
                }
            }
            view = view
                .with_if(known, "model", name)
                .with("nodes", nodes.iter().map(|n| json!({ "id": n.s("id"), "label": n.s("label") })).collect::<Vec<_>>())
                .with("edges", v.list("edges").iter().map(|e| json!({ "from": e.s("from"), "to": e.s("to"), "label": e.s("label") })).collect::<Vec<_>>());
        }
    }
    if problems.is_empty() { Ok(view) } else { Err(problems) }
}

/// The valid views of an intent, with one warning per view dropped.
pub fn check_views(at: &str, views: &[J], models: &J, warnings: &mut Vec<String>) -> Vec<J> {
    let mut out = vec![];
    for (k, v) in views.iter().enumerate() {
        match check_view(v, models) {
            Ok(v) => out.push(v),
            Err(why) => {
                let title = if v.s("title").is_empty() { String::new() } else { format!(" (\"{}\")", v.s("title")) };
                warnings.push(format!("{at}: dropped view {}{title}: {}", k + 1, why.join("; ")));
            }
        }
    }
    out
}

/// The input-to-output models: the ones a view may name.
pub fn io_models(models: &J) -> J {
    models.as_object().into_iter().flatten().filter(|(_, m)| m.s("kind") != "machine").map(|(k, m)| (k.clone(), m.clone())).collect()
}

// Descriptions, one sentence per line -------------------------------------------------------------------------------

/// A sentence ends at `.`, `!` or `?` followed by a space and a capital, a digit, a quote or a parenthesis.
pub fn sentences(text: &str) -> Vec<String> {
    let text = flat(text);
    let (mut out, mut from) = (vec![], 0);
    for (i, _) in text.match_indices(' ') {
        let ends = text[..i].ends_with(['.', '!', '?']);
        let starts = text[i + 1..].starts_with(|c: char| matches!(c, '"' | '“' | '(') || c.is_ascii_uppercase() || c.is_ascii_digit());
        if ends && starts {
            out.push(text[from..i].to_string());
            from = i + 1;
        }
    }
    out.push(text[from..].to_string());
    out.retain(|s| !s.trim_matches(js_space).is_empty());
    out
}

pub fn line_diff(before: &[String], after: &[String]) -> Vec<J> {
    let (n, m) = (before.len(), after.len());
    let mut l = vec![vec![0usize; m + 1]; n + 1];
    for i in (0..n).rev() {
        for j in (0..m).rev() {
            l[i][j] = if before[i] == after[j] { l[i + 1][j + 1] + 1 } else { l[i + 1][j].max(l[i][j + 1]) };
        }
    }
    let (mut out, mut i, mut j) = (vec![], 0, 0);
    while i < n || j < m {
        let (kind, text) = if i < n && j < m && before[i] == after[j] {
            i += 1;
            j += 1;
            ("same", &before[i - 1])
        } else if i < n && (j >= m || l[i + 1][j] >= l[i][j + 1]) {
            i += 1;
            ("removed", &before[i - 1])
        } else {
            j += 1;
            ("added", &after[j - 1])
        };
        out.push(json!({ "kind": kind, "text": text }));
    }
    out
}

/// The lines a change removes, adds and keeps, each changed one given to the intent that changed it. An intent is
/// `{id, text, sentence?}`.
pub fn feature_diff(before: &str, after: &str, intents: &[J]) -> Vec<J> {
    let bag = |s: &str| unique(words(s).into_iter().filter(|w| w.chars().count() >= 3));
    let bags: Vec<(&str, Vec<String>)> = intents.iter().map(|i| (i.s("id"), bag(i.s("text")))).collect();
    let mut lines = line_diff(&sentences(before), &sentences(after));
    for l in &mut lines {
        if bags.is_empty() || l.s("kind") == "same" {
            continue;
        }
        let text = flat(l.s("text"));
        let side = if l.s("kind") == "removed" { "before" } else { "after" };
        let named = intents.iter().filter(|_| bags.len() > 1).find(|i| {
            let s = flat(i.at("sentence").s(side));
            !s.is_empty() && (s.contains(&text) || text.contains(&s))
        });
        let own = bag(&text);
        let mut best = (bags[0].0, -1.0);
        for (id, b) in &bags {
            let score = if own.is_empty() { 0.0 } else { own.iter().filter(|w| b.contains(w)).count() as f64 / own.len() as f64 };
            if score > best.1 {
                best = (id, score);
            }
        }
        l.put("intent", named.map_or(best.0, |i| i.s("id")));
    }
    lines
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_cycle_is_named_from_its_lowest_feature() {
        let f = |slug: &str, d: &str| json!({ "slug": slug, "dependsOn": [d] });
        assert_eq!(feature_map(&[f("c", "b"), f("b", "a"), f("a", "c")], &[]).unwrap_err(), "dependency cycle: a -> c -> b -> a");
    }

    #[test]
    fn a_sentence_belongs_to_its_intent() {
        let d = feature_diff("One. Two is here.", "One. Three came v1.2 later. (Four)", &[json!({ "id": "a", "text": "four" }), json!({ "id": "b", "text": "x", "sentence": { "before": "Two is here.", "after": "Three came v1.2 later." } })]);
        let got: Vec<String> = d.iter().map(|l| format!("{} {} {}", l.s("kind"), l.s("intent"), l.s("text"))).collect();
        assert_eq!(got, ["same  One.", "removed b Two is here.", "added b Three came v1.2 later.", "added a (Four)"]);
    }
}
