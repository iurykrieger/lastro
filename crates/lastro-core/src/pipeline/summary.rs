//! What people read about a proposal: its summary (the problem, what changed and whether it was proved), its versioned
//! text (`docs/proposals/<slug>.md`) and the brief for whoever fixes the code.

use super::{ids, language};
use super::proposal::{affects_of, forward_intents};
use crate::js::{canonical, compact, json, trim, unique, Get, Set, J};
use crate::lsl;

/// How many proofs of an intent a list shows before "and n more".
const SHOWN: usize = 3;
/// The longest note or counterexample the text carries, in characters.
const LONGEST: usize = 160;
/// Every mark a proof or an intent can have, from worst to best. sampled: passed on examples or samples.
const MARKS: [(&str, &str); 5] = [("failed", "❌"), ("not-run", "⏳"), ("sampled", "🟡"), ("beyond", "⚪"), ("proved", "✅")];

fn mark_of(o: &J) -> &'static str {
    match o.s("verdict") {
        "" | "not-run" => "not-run",
        "proved" => "proved",
        "evidenced" => "sampled",
        _ => "failed",
    }
}

fn proof_line_of(slug: &str, name: &str, o: &J, p: &J) -> J {
    let mark = mark_of(o);
    let waiver = p.list("waivers").iter().find(|w| mark == "not-run" && w.s("proof") == slug);
    let broken = o.has("counterexample");
    let reason = match waiver {
        Some(w) => w.s("reason"),
        None if mark == "not-run" || (mark == "failed" && !broken) => o.s("note"),
        None => "",
    };
    json!({ "slug": slug, "name": name, "mark": mark })
        .with_if(mark == "failed" && broken, "counterexample", o.at("counterexample").clone())
        .with_if(!reason.is_empty(), "reason", reason)
        .with_if(waiver.is_some(), "waivedBy", waiver.map(|w| w["by"].clone()))
}

/// The summary as data: `{name, problem?, ran, status, intents, regressions}`. The features give other changes' proofs
/// their names.
pub fn summarize(p: &J, features: &[J]) -> J {
    let run = p.at("lastRun");
    let ran = !run.is_null();
    let outcome = |id: &str| run.list("outcomes").iter().rev().find(|o| o.s("proof") == id).unwrap_or(&J::Null);
    let mut marks: Vec<String> = vec![];
    let mut intents = vec![];
    for i in p.list("intents").iter().filter(|i| i.s("status") != "rejected") {
        let line = |mark: Option<&str>, proofs: &[J], shown: Vec<J>| {
            let more = proofs.len() - shown.len();
            json!({ "id": i["id"], "name": i["name"] }).with_if(mark.is_some(), "mark", mark).with("proofs", proofs.to_vec()).with("shown", shown).with("more", more)
        };
        if !ran {
            intents.push(line(None, &[], vec![]));
            continue;
        }
        let proofs: Vec<J> = p.list("proofs").iter().filter(|x| x["intent"] == i["id"]).map(|x| proof_line_of(x.s("slug"), x.s("name"), outcome(x.s("slug")), p)).collect();
        if proofs.is_empty() {
            marks.push("beyond".into());
            let signed: Vec<&str> = p.list("signoffs").iter().filter(|s| s["intent"] == i["id"] && s.s("verdict") == "signed-off").map(|s| s.s("by")).collect();
            let reason = if i.has("beyondProofReason") { i.s("beyondProofReason") } else if i.s("provability") == "beyond-proof" { "unstated" } else { "no-proof" };
            intents.push(line(Some("beyond"), &[], vec![]).with("beyond", json!({ "reason": reason, "signedBy": signed })));
            continue;
        }
        marks.extend(proofs.iter().map(|x| x.s("mark").into()));
        let worst = MARKS.iter().map(|m| m.0).find(|m| proofs.iter().any(|x| x.s("mark") == *m));
        let shown = proofs.iter().enumerate().filter(|(k, x)| *k < SHOWN || x.s("mark") != "proved").map(|(_, x)| x.clone()).collect();
        intents.push(line(worst, &proofs, shown));
    }
    let name = |id: &str| features.iter().flat_map(|f| f.list("proofs")).find(|x| x.s("slug") == id).map_or(id.to_string(), |x| x.s("name").into());
    let others: Vec<J> = run.list("outcomes").iter().filter(|o| o.s("role") == "regression" && !o.filled("passed")).map(|o| proof_line_of(o.s("proof"), &name(o.s("proof")), o, p)).collect();
    let any = |m: &str| marks.iter().any(|x| x == m);
    let status = if !ran {
        "unproved"
    } else if any("failed") || others.iter().any(|x| x.s("mark") == "failed") {
        "failed"
    } else if !marks.is_empty() && marks.iter().all(|m| m == "proved") && others.is_empty() {
        "proved"
    } else if any("proved") || any("sampled") {
        "partial"
    } else {
        "unproved"
    };
    json!({ "name": p["name"] }).with_if(p.has("problem"), "problem", p.at("problem").at("text").clone()).with("ran", ran).with("status", status).with("intents", intents).with("regressions", others)
}

/// The summary's fixed texts: English, then Portuguese.
fn word(pt: bool, key: &str) -> &'static str {
    let (en, br) = match key {
        "problem" => ("Problem", "Problema"),
        "changed" => ("What changed", "O que mudou"),
        "changes" => ("What changes", "O que muda"),
        "others" => ("Other changes' proofs", "Provas de outras mudanças"),
        "more" => ("and {n} more", "e mais {n}"),
        "waived" => ("waived by {who}", "dispensada por {who}"),
        "signed" => ("signed off by {who}", "aceito por {who}"),
        "proved" => ("✅ Proved", "✅ Provado"),
        "partial" => ("🟡 Partly proved", "🟡 Provado em parte"),
        "failed" => ("❌ Failed", "❌ Falhou"),
        "unproved" => ("⏳ Not proved", "⏳ Não provado"),
        "external-code" => ("cannot be proved: it depends on external code", "não dá para provar: depende de código externo"),
        "world-facts" => ("cannot be proved: it depends on facts outside the program", "não dá para provar: depende de fatos fora do programa"),
        "termination-timing" => ("cannot be proved: it is about termination or timing", "não dá para provar: trata de término ou de tempo"),
        "human-judgment" => ("cannot be proved: it needs a person's judgment", "não dá para provar: depende do julgamento de uma pessoa"),
        "no-proof" => ("has no proof yet", "ainda não tem prova"),
        _ => ("cannot be proved", "não dá para provar"),
    };
    if pt { br } else { en }
}

/// The summary's own words, for a page that draws it.
pub fn texts(tag: &str) -> J {
    let pt = language::resolve(tag).s("texts") == "pt-BR";
    let some = |keys: &[&str]| keys.iter().map(|k| (k.to_string(), J::from(word(pt, k)))).collect::<crate::js::Map<String, J>>();
    J::Object(some(&["problem", "changed", "changes", "others", "more", "waived"]))
        .with("signedOff", word(pt, "signed"))
        .with("status", some(&["proved", "partial", "failed", "unproved"]))
        .with("beyond", some(&["external-code", "world-facts", "termination-timing", "human-judgment", "unstated", "no-proof"]))
}

/// One line of Markdown: spaces joined, and `*` and `<` escaped outside code spans.
fn line(s: &str) -> String {
    let text = s.split([' ', '\t', '\r', '\n']).filter(|w| !w.is_empty()).collect::<Vec<_>>().join(" ");
    let (mut out, mut code) = (String::new(), false);
    for (k, c) in text.char_indices() {
        if c == '`' && (code || text[k + 1..].contains('`')) {
            code = !code;
        }
        if !code && (c == '*' || c == '<') {
            out.push('\\');
        }
        out.push(c);
    }
    out
}

fn cut(s: &str) -> String {
    match s.char_indices().nth(LONGEST) {
        Some((at, _)) => format!("{}…", &s[..at]),
        None => s.into(),
    }
}

/// A code span that holds any text: its fence is longer than every run of backticks inside.
fn code(s: &str) -> String {
    let longest = s.split(|c| c != '`').map(str::len).max().unwrap_or(0);
    let fence = "`".repeat(longest + 1);
    if longest > 0 { format!("{fence} {s} {fence}") } else { format!("`{s}`") }
}

fn emoji(mark: &str) -> &'static str {
    MARKS.iter().find(|m| m.0 == mark).map_or("", |m| m.1)
}

fn proof_line(x: &J, pt: bool) -> String {
    let mut parts = vec![line(x.s("name"))];
    if x.has("counterexample") {
        let c = x.at("counterexample");
        let out = if c.has("error") { c.at("error") } else { c.at("output") };
        parts.push(format!("{} → {}", code(&cut(&compact(c.at("input")))), code(&cut(&compact(out)))));
    }
    if x.filled("waivedBy") {
        parts.push(word(pt, "waived").replace("{who}", &line(x.s("waivedBy"))));
    }
    if x.filled("reason") {
        parts.push(line(&cut(x.s("reason"))));
    }
    format!("- {} {}", emoji(x.s("mark")), parts.join(": "))
}

/// The summary as Markdown, in the project's language.
pub fn markdown(p: &J, features: &[J], tag: &str) -> String {
    let s = summarize(p, features);
    let pt = language::resolve(tag).s("texts") == "pt-BR";
    let mut l = vec![format!("# {}", line(s.s("name"))), word(pt, s.s("status")).into(), String::new()];
    if s.filled("problem") {
        l.extend([format!("## {}", word(pt, "problem")), line(s.s("problem")), String::new()]);
    }
    l.push(format!("## {}", word(pt, if s.filled("ran") { "changed" } else { "changes" })));
    for i in s.list("intents") {
        l.push(format!("**{}**", line(i.s("name"))));
        if i.has("beyond") {
            let b = i.at("beyond");
            let signed: Vec<String> = b.strs("signedBy").iter().map(|x| line(x)).collect();
            let by = if signed.is_empty() { String::new() } else { format!("; {}", word(pt, "signed").replace("{who}", &signed.join(", "))) };
            l.push(format!("- {} {}{by}", emoji("beyond"), word(pt, b.s("reason"))));
        }
        l.extend(i.list("shown").iter().map(|x| proof_line(x, pt)));
        if i.filled("more") {
            l.push(format!("- {}", word(pt, "more").replace("{n}", &i["more"].to_string())));
        }
        l.push(String::new());
    }
    if s.filled("regressions") {
        l.push(format!("**{}**", word(pt, "others")));
        l.extend(s.list("regressions").iter().map(|x| proof_line(x, pt)));
        l.push(String::new());
    }
    l.join("\n")
}

// The proposal's versioned text -------------------------------------------------------------------------------------

/// The line that starts the generated part. Everything above it is the prose.
pub const GENERATED_MARK: &str = "<!-- lastro: generated below from the proposal; edit the prose above -->";

/// What the line with the proposal's id starts with, in the generated part.
pub const ID_MARK: &str = "Id: ";

/// The prose of a proposal's Markdown.
pub fn prose_of(md: &str) -> &str {
    trim(md.split(GENERATED_MARK).next().unwrap_or(""))
}

/// The id in a proposal's Markdown, or "".
pub fn id_of(md: &str) -> &str {
    md.split(GENERATED_MARK).nth(1).and_then(|own| own.lines().find_map(|l| l.strip_prefix(ID_MARK))).unwrap_or("")
}

/// The Markdown of a proposal written before ids had numbers, with its id and its references by slug. The prose and the
/// texts of the intents stay as they are.
pub fn modern_document(md: &str, id: &str) -> String {
    let own = md.split_once(GENERATED_MARK).map_or("", |s| s.1);
    // What is between backticks and is a whole reference.
    let named = |l: &str| l.split('`').enumerate().map(|(i, x)| if i % 2 == 1 { ids::reference(x).unwrap_or(x.into()) } else { x.into() }).collect::<Vec<_>>().join("`");
    let mut applied = false;
    let line = |l: &str| {
        applied = applied || l == "## Applied";
        match l.strip_prefix("- **I-").and_then(|r| r.split_once("** ")) {
            _ if applied => named(l),
            Some((n, rest)) => {
                let (on, said) = rest.split_once(" (").unwrap_or((rest, ""));
                format!("- **I{}** {} ({said}", n.trim_start_matches('0'), named(on))
            }
            None => l.into(),
        }
    };
    let lines: Vec<String> = own.trim_start().lines().map(line).collect();
    format!("{}\n\n{GENERATED_MARK}\n\n{ID_MARK}{id}\n", prose_of(md)) + &if lines.is_empty() { String::new() } else { format!("\n{}\n", lines.join("\n")) }
}

/// The lines that record an apply with proofs that had not passed.
pub fn applied_with(a: &J) -> Vec<String> {
    let mut l = vec![format!("Applied under enforcement `{}` with proofs that had not passed:", a.s("enforcement")), String::new()];
    l.extend(a.strs("unpassed").iter().map(|id| format!("- `{id}`")));
    l
}

/// The Markdown kept for a proposal: its prose, its id, its intents and, once applied, what it changed, by slug. The
/// features and their proofs live only in their own folders.
pub fn document(p: &J) -> String {
    let mut l: Vec<String> = vec![trim(p.s("prose")).into(), String::new(), GENERATED_MARK.into(), String::new()];
    if p.filled("id") {
        l.extend([format!("{ID_MARK}{}", p.s("id")), String::new()]);
    }
    l.extend(["## Intents".into(), String::new()]);
    for i in p.list("intents") {
        let on: Vec<String> = affects_of(i).iter().map(|a| format!("{} `{}`", a.s("change"), a.s("feature"))).collect();
        l.push(format!("- **{}** {} ({}): {}", ids::short(i.s("id")), on.join(", "), i.s("status"), i.s("description")));
    }
    if p.s("status") == "applied" {
        l.extend(["", "## Applied", ""].map(String::from));
        l.extend(p.list("features").iter().map(|c| format!("- {} `{}`", c.s("change"), c.s("feature"))));
        let passed: Vec<&str> = p.list("proofs").iter().filter(|x| x.s("status") == "passed").map(|x| x.s("slug")).collect();
        let gone = p.strs("supersedes");
        for (title, ids) in [("Proofs:", passed), ("Replaced:", gone.iter().map(String::as_str).collect())] {
            if !ids.is_empty() {
                l.extend(["", title, ""].map(String::from));
                l.extend(ids.iter().map(|id| format!("- `{id}`")));
            }
        }
        if p.has("appliedWith") {
            l.push(String::new());
            l.extend(applied_with(p.at("appliedWith")));
        }
    }
    l.join("\n") + "\n"
}

// For whoever writes the code ---------------------------------------------------------------------------------------

/// What a proof checks, on one line.
pub fn formal_of(proof: &J) -> String {
    let c = proof.at("check");
    let show = |k: &str| super::notation::parse(c.at(k)).map(|e| lsl::show(&e)).unwrap_or_default();
    let requires = if c.has("requires") { format!("requires {}; ", show("requires")) } else { String::new() };
    let surface = format!("{} {}", c.at("surface").s("kind"), c.at("surface").s("locator"));
    match c.s("kind") {
        "clause" => format!("{requires}ensures {}", show("ensures")),
        "scenario" => format!("input {}; expect {}", compact(c.at("input")), show("expect")),
        "machine" => format!("{} {requires}{} {}", c.s("clause"), if c.s("clause") == "reach" { "reaches" } else { "ensures" }, show("ensures")),
        "driven" => {
            let step = |s: &J| format!("{} -> {}{}", canonical(s.at("input")), canonical(s.at("expect")), if s.filled("reference") { format!(" ~ {}", s.s("reference")) } else { String::new() });
            let tolerance = if c.filled("tolerance") { format!(" (tolerance {})", compact(c.at("tolerance"))) } else { String::new() };
            format!("{surface}: {}{tolerance}", c.list("steps").iter().map(step).collect::<Vec<_>>().join("; "))
        }
        _ => {
            let machine = if c.filled("machine") { format!(" (model {})", c.s("machine")) } else { String::new() };
            format!("{surface}: after every action of {}, {}{machine}", c.list("actions").iter().map(canonical).collect::<Vec<_>>().join(" | "), show("invariant"))
        }
    }
}

/// What the code did with a counterexample's input.
pub fn answered(x: &J) -> String {
    if x.has("error") { format!("threw {}", compact(x.at("error"))) } else { format!("returned {}", compact(x.at("output"))) }
}

/// The last run's failures as a brief for whoever writes the code.
pub fn feedback(p: &J, features: &[J]) -> String {
    let run = p.at("lastRun");
    if run.is_null() {
        return format!("{} has not been proved yet.", p.s("slug"));
    }
    let of = |not_run: bool| run.list("outcomes").iter().filter(|x| x.s("role") != "superseded" && !x.filled("passed") && (x.s("verdict") == "not-run") == not_run).collect::<Vec<_>>();
    let (failing, not_run) = (of(false), of(true));
    let mut l = vec![];
    if failing.is_empty() {
        let unproved = if run.filled("unproved") { format!(" Features with no proofs yet: {}.", run.strs("unproved").join(", ")) } else { String::new() };
        l.push(format!("{}{unproved}", if not_run.is_empty() { "Every proof passes." } else { "No proof is violated." }));
    } else {
        l.push("The implementation breaks these proofs. Fix the code so each holds, without breaking the others:".into());
    }
    for f in failing {
        let proof = p.list("proofs").iter().chain(features.iter().flat_map(|u| u.list("proofs"))).find(|x| x["slug"] == f["proof"]);
        let what = if f.s("role") == "regression" { format!("regression in {}", f.s("feature")) } else if f.has("intent") { f.s("intent").into() } else { "undefined".into() };
        let why = if f.has("counterexample") {
            let c = f.at("counterexample");
            format!("\n  counterexample: {} {}", compact(c.at("input")), answered(c))
        } else if f.filled("note") {
            format!("\n  {}", f.s("note"))
        } else {
            String::new()
        };
        l.push(format!("- {} ({what}): {}\n  {}{why}", f.s("proof"), proof.map_or("", |x| x.s("description")), proof.map(formal_of).unwrap_or_default()));
    }
    if !not_run.is_empty() {
        l.extend([String::new(), "These proofs did not run on this machine (not a failure of the code; a reviewer can waive a regression with lastro waive):".into()]);
        l.extend(not_run.iter().map(|x| format!("- {}{}", x.s("proof"), if x.filled("note") { format!(": {}", x.s("note")) } else { String::new() })));
    }
    l.join("\n")
}

/// How each approved intent is covered: `{formal, evidenced, beyond}`, with the reason when it is not formal.
pub fn coverage(p: &J, run: &J) -> J {
    let (mut formal, mut evidenced, mut beyond) = (vec![], vec![], vec![]);
    for it in forward_intents(p) {
        let id = it.s("id");
        let proofs: Vec<&J> = p.list("proofs").iter().filter(|x| x.s("intent") == id).collect();
        let outcomes: Vec<&J> = run.list("outcomes").iter().filter(|x| x.s("role") == "proposal" && x.s("intent") == id).collect();
        if proofs.is_empty() {
            let reason = if it.has("beyondProofReason") { it.s("beyondProofReason") } else if it.s("provability") == "beyond-proof" { "unstated" } else { "no proof derived" };
            beyond.push(json!({ "intent": id, "reason": reason }));
            continue;
        }
        let informal: Vec<String> = outcomes
            .iter()
            .filter(|x| x.s("verdict") != "proved")
            .map(|x| {
                let kind = proofs.iter().find(|p| p["slug"] == x["proof"]).map_or("", |p| p.at("check").s("kind"));
                let why = match (x.at("note").as_str(), x.s("verdict"), kind) {
                    (Some(note), ..) => note,
                    (_, v, _) if v != "evidenced" => v,
                    (.., "scenario" | "driven") => "a scenario: empirical evidence",
                    (.., "property") => "a property with no model: action sequences only",
                    _ => "sampled: the domain is too large to enumerate",
                };
                format!("{}: {why}", x.s("proof"))
            })
            .collect();
        if informal.is_empty() && outcomes.len() == proofs.len() {
            formal.push(id);
        } else {
            let reason = if informal.is_empty() { "not every proof ran".into() } else { informal.join("; ") };
            evidenced.push(json!({ "intent": id, "reason": reason }));
        }
    }
    json!({ "formal": unique(formal), "evidenced": evidenced, "beyond": beyond })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn an_old_document_keeps_its_prose_and_names_things_by_slug() {
        let old = format!("The P-old rule of `F-checkout`.\n\n{GENERATED_MARK}\n\n## Intents\n\n- **I-01** add `F-checkout` (approved): What the P-old rule does.\n\n## Applied\n\n- add `F-checkout`\n- `P-same-total.F-checkout`\n");
        let new = format!("The P-old rule of `F-checkout`.\n\n{GENERATED_MARK}\n\n{ID_MARK}P7\n\n## Intents\n\n- **I1** add `checkout` (approved): What the P-old rule does.\n\n## Applied\n\n- add `checkout`\n- `same-total`\n");
        assert_eq!(modern_document(&old, "P7"), new);
        assert_eq!((id_of(&new), id_of(&old)), ("P7", ""));
    }
}
