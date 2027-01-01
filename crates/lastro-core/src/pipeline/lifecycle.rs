//! A proposal's life around its review: a draft that is iterated without review, the pull requests that carry its work
//! and the seal they put on it once merged, the revisions every extraction adds, and taking back an apply so that an
//! applied proposal can still be amended. None of it is covered by the approval.

use super::proposal::baseline_of;
use super::{refuse, Fail};
use crate::js::{flat, is_slug, json, locale_cmp, trim, Get, Set, J};

fn heading(prose: &str) -> &str {
    let title = prose.lines().find_map(|l| l.starts_with('#').then(|| trim(l.trim_start_matches('#'))).filter(|t| !t.is_empty()));
    title.unwrap_or_else(|| trim(trim(prose).lines().next().unwrap_or("")))
}

/// The letter without its accent.
fn plain(c: char) -> char {
    const FROM: &str = "àáâãäåāăąçćĉċčďèéêëēĕėęěĝğġģĥìíîïĩīĭįĵķĺļľñńņňòóôõöōŏőŕŗřśŝşšţťùúûüũūŭůűųŵýÿŷźżž";
    const TO: &str = "aaaaaaaaacccccdeeeeeeeeegggghiiiiiiiijklllnnnnoooooooorrrssssttuuuuuuuuuuwyyyzzz";
    FROM.chars().position(|x| x == c).and_then(|i| TO.chars().nth(i)).unwrap_or(c)
}

/// The slug of a draft: the file's own name (`<slug>.md`, or `P-<slug>.md` as it was), else its heading.
pub fn draft_slug(prose: &str, file: &str) -> String {
    if let Some(slug) = file.strip_suffix(".md").map(|f| f.strip_prefix("P-").unwrap_or(f)).filter(|s| is_slug(s)) {
        return slug.into();
    }
    let title: String = heading(prose).to_lowercase().chars().filter(|c| !('\u{300}'..='\u{36f}').contains(c)).map(plain).collect();
    let words: Vec<&str> = title.split(|c: char| !c.is_ascii_lowercase() && !c.is_ascii_digit()).filter(|w| !w.is_empty()).collect();
    let slug: String = words.join("-").chars().take(60).collect();
    let slug = slug.trim_end_matches('-');
    if slug.is_empty() { "draft".into() } else { slug.into() }
}

/// The prose as a proposal with status draft and nothing else. Again on the same draft, only its prose and name change.
pub fn draft(prose: &str, slug: &str, submitted_by: &str, features: &[J], policy: &J, previous: &J) -> Fail<J> {
    let title = heading(prose);
    if !previous.is_null() {
        let (id, status) = (previous.s("slug"), previous.s("status"));
        if status != "draft" {
            return refuse(&[format!("{id} is {status}, not a draft: amend it with `lastro propose`")]);
        }
        let name = if title.is_empty() { previous.s("name") } else { title };
        return Ok(previous.clone().with("prose", prose).with("name", name));
    }
    Ok(json!({
        "lastro": "proposal/v1", "slug": slug, "name": if title.is_empty() { slug } else { title }, "description": "",
        "status": "draft", "submittedBy": submitted_by, "prose": prose, "baseline": baseline_of(features), "intents": [], "features": [],
        "decisions": [], "threads": [], "notPromised": [], "policy": policy, "proofs": [], "supersedes": [],
    }))
}

/// Adds the pull requests not linked yet, in the order given. The state, open by default for a new one, is set on every
/// one named.
pub fn link(p: &J, urls: &[String], state: Option<&str>) -> Fail<J> {
    if urls.is_empty() {
        return refuse(&["link needs at least one pull request url".into()]);
    }
    if let Some(s) = state.filter(|s| !["open", "merged", "closed"].contains(s)) {
        return refuse(&[format!("unknown state {s}: open, merged or closed")]);
    }
    let mut next = p.clone();
    let prs = next.list_mut("pullRequests");
    for url in urls {
        match (prs.iter_mut().find(|x| x.s("url") == url), state) {
            (Some(have), Some(s)) => have.put("state", s),
            (Some(_), None) => {}
            (None, s) => prs.push(json!({ "url": url, "state": s.unwrap_or("open") })),
        }
    }
    Ok(next)
}

/// Sealed: at least one linked pull request was merged and none is open. A sealed proposal is never amended.
pub fn is_sealed(p: &J) -> bool {
    let prs = p.list("pullRequests");
    prs.iter().any(|x| x.s("state") == "merged") && !prs.iter().any(|x| x.s("state") == "open")
}

/// Whether a further change amends this proposal instead of starting another.
pub fn is_mutable(p: &J) -> bool {
    p.s("status") != "closed" && !is_sealed(p)
}

/// The current revision's number, 0 for a draft or a proposal from before revisions.
pub fn revision(p: &J) -> u64 {
    p.list("revisions").last().map_or(0, |r| r.at("n").as_u64().unwrap_or(0))
}

/// The proposal with the revision this extraction adds, compared with the last one of `previous`.
pub fn with_revision(previous: &J, next: &J, at: &str) -> J {
    let mut revisions = previous.list("revisions").to_vec();
    let n = revision(previous) + 1;
    let before = revisions.last().map(|r| r.list("intents").to_vec()).unwrap_or_default();
    let intents: Vec<J> = next.list("intents").iter().map(|i| json!({ "id": i["id"], "slug": i["slug"], "name": i["name"], "description": i["description"] })).collect();
    let was = |i: &J| before.iter().rev().find(|b| b["slug"] == i["slug"]);
    let norm = |i: &J| flat(i.s("description")).to_lowercase();
    let ids = |l: Vec<&J>| l.iter().map(|i| i["id"].clone()).collect::<Vec<_>>();
    let added = ids(intents.iter().filter(|i| was(i).is_none()).collect());
    let changed = ids(intents.iter().filter(|i| was(i).is_some_and(|b| norm(b) != norm(i))).collect());
    let removed = ids(before.iter().filter(|b| !intents.iter().any(|i| i["slug"] == b["slug"])).collect());
    revisions.push(json!({ "n": n, "at": at, "by": next["submittedBy"], "prose": next["prose"], "intents": intents, "added": added, "changed": changed, "removed": removed }));
    next.clone().with("revisions", revisions)
}

pub struct Unapplied {
    pub proposal: J,
    pub features: Vec<J>,
    pub written: Vec<String>,
    pub removed: Vec<String>,
}

/// Takes back the apply of a proposal: the features it changed or removed return to what they were and the ones it added
/// go. The proposal is open again, to be extracted again.
pub fn unapply(p: &J, features: &[J]) -> Fail<Unapplied> {
    let id = p.s("slug");
    if p.s("status") != "applied" {
        return refuse(&[format!("{id} is {}, not applied", p.s("status"))]);
    }
    let mut out = features.to_vec();
    let (mut written, mut removed): (Vec<String>, Vec<String>) = (vec![], vec![]);
    let from = p.at("appliedFrom");
    if from.is_null() {
        // Applied before apply recorded what it replaced: the descriptions come back from each change's "before".
        for c in p.list("features") {
            let feature = c.s("feature");
            match c.s("change") {
                "add" => {
                    out.retain(|f| f.s("slug") != feature);
                    removed.push(feature.into());
                }
                "remove" => return refuse(&[format!("{id} removed {feature} before apply kept what it replaced: restore it from git before amending")]),
                _ => {
                    if let Some(f) = out.iter_mut().find(|f| f.s("slug") == feature) {
                        if c.has("before") {
                            f.put("description", c["before"].clone());
                        }
                        f.list_mut("history").retain(|h| h != id);
                        written.push(feature.into());
                    }
                }
            }
        }
    } else {
        removed = from.strs("added");
        out.retain(|f| !removed.iter().any(|r| r == f.s("slug")));
        for f in from.list("features") {
            out.retain(|x| x["slug"] != f["slug"]);
            out.push(f.clone());
            written.push(f.s("slug").into());
        }
    }
    out.sort_by(|a, b| locale_cmp(a.s("slug"), b.s("slug")));
    let mut proposal = p.clone().with("status", "open");
    proposal.drop_key("appliedFrom");
    Ok(Unapplied { proposal, features: out, written, removed })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_draft_is_named_by_its_file_or_its_heading() {
        assert_eq!((draft_slug("x", "one-engine.md"), draft_slug("x", "P-one-engine.md")), ("one-engine".into(), "one-engine".into()));
        assert_eq!(draft_slug("intro\n\n## Avisar quando a revisão terminar!\n", "My prose.md"), "avisar-quando-a-revisao-terminar");
        assert_eq!(plain('ž'), 'z');
        assert_eq!(plain('ý'), 'y');
    }
}
