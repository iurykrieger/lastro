//! What proposals, features and proofs are called. The slug is the name: files, references and hashes use it alone. The
//! id is a letter and a number (`P12`, `F81`, `PRF412`), only to cite and to sort: no hash and no reference has it.
//!
//! Ids used to be the slug with a letter in front (`P-<slug>`, `F-<slug>`, `P-<slug>.F-<slug>`). They still find what
//! they named, and [`modern`] reads what was written with them.

use super::proposal::{old_review_hash, review_hash};
use crate::js::{is_slug, Get, Set, J};

/// Each kind with the letters of its ids.
pub const KINDS: [(&str, &str); 3] = [("proposal", "P"), ("feature", "F"), ("proof", "PRF")];

/// The letters of a kind's ids.
pub fn acronym(kind: &str) -> &'static str {
    KINDS.iter().find(|k| k.0 == kind).map_or("", |k| k.1)
}

pub fn render(kind: &str, n: u64) -> String {
    format!("{}{n}", acronym(kind))
}

/// The number of an id of this kind, in any case; None for any other text.
pub fn number(kind: &str, text: &str) -> Option<u64> {
    let (letters, digits) = text.split_at_checked(acronym(kind).len())?;
    let plain = !digits.is_empty() && !digits.starts_with('0') && digits.bytes().all(|b| b.is_ascii_digit());
    (letters.eq_ignore_ascii_case(acronym(kind)) && plain).then(|| digits.parse().ok()).flatten()
}

/// Whether the text is an id as Lastro writes it.
pub fn is_id(text: &str) -> bool {
    KINDS.iter().any(|(kind, _)| number(kind, text).is_some_and(|n| render(kind, n) == text))
}

/// The slug an old prefixed id of this kind holds.
fn old_slug<'a>(kind: &str, text: &'a str) -> Option<&'a str> {
    match kind {
        "feature" => text.strip_prefix("F-"),
        "proposal" => text.strip_prefix("P-"),
        _ => text.strip_prefix("P-")?.split_once(".F-").filter(|(_, f)| is_slug(f)).map(|(slug, _)| slug),
    }
    .filter(|s| is_slug(s))
}

/// The item a person names by its slug, its id in any case, or its old prefixed id.
pub fn find<'a>(items: impl IntoIterator<Item = &'a J>, kind: &str, text: &str) -> Option<&'a J> {
    let items: Vec<&J> = items.into_iter().collect();
    let n = number(kind, text);
    let by = |slug: &str| items.iter().copied().find(|x| x.s("slug") == slug);
    by(text).or_else(|| items.iter().copied().find(|x| n.is_some() && number(kind, x.s("id")) == n)).or_else(|| by(old_slug(kind, text)?))
}

/// The slug of what the text names, or the text itself when nothing has that name.
pub fn slug_in<'a>(items: impl IntoIterator<Item = &'a J>, kind: &str, text: &str) -> String {
    find(items, kind, text).map_or(text, |x| x.s("slug")).into()
}

// Intents ------------------------------------------------------------------------------------------------------------

/// An intent's id: its place in the proposal, after the proposal's slug.
pub fn intent_id(proposal: &str, n: usize) -> String {
    format!("{proposal}.I{n}")
}

/// The part of an intent's id that people read inside its proposal: `I3`.
pub fn short(id: &str) -> &str {
    id.rsplit('.').next().unwrap_or(id)
}

/// `I3`, `i3` and the old `I-03` as `I3`.
fn place(text: &str) -> Option<String> {
    let rest = text.strip_prefix(['I', 'i'])?;
    let digits = rest.strip_prefix('-').unwrap_or(rest);
    digits.bytes().all(|b| b.is_ascii_digit()).then(|| digits.parse::<u64>().ok()).flatten().map(|n| format!("I{n}"))
}

/// The full id of what the text says is an intent of the proposal: `I3`, `P12.I3`, `<slug>.I3` or the old forms.
pub fn whole(p: &J, text: &str) -> Option<String> {
    let (on, own) = text.rsplit_once('.').unwrap_or(("", text));
    (on.is_empty() || find([p], "proposal", on).is_some()).then(|| place(own)).flatten().map(|own| format!("{}.{own}", p.s("slug")))
}

/// An intent of the proposal, by its id in any form or by its slug.
pub fn intent<'a>(p: &'a J, text: &str) -> Option<&'a J> {
    let id = whole(p, text);
    p.list("intents").iter().find(|i| i.s("id") == text || i.s("slug") == text || Some(i.s("id")) == id.as_deref())
}

// What was written before ids had numbers ----------------------------------------------------------------------------

/// Keys whose values are somebody's words or the code's data, never a reference.
const WORDS: [&str; 27] = [
    "prose", "text", "description", "originalDescription", "original", "name", "renamedFrom", "quote", "question", "label", "consequence", "note", "reviewNote", "reason", "title", "phrase", "before", "after",
    "input", "output", "counterexample", "check", "because", "lean", "rows", "views", "notPromised",
];

/// An old reference as it is written now: a whole text that is one, and nothing else.
pub fn reference(s: &str) -> Option<String> {
    if let Some((p, own)) = s.rsplit_once('.').filter(|(_, own)| own.starts_with("I-")) {
        return Some(format!("{}.{}", old_slug("proposal", p)?, place(own)?));
    }
    ["proof", "feature", "proposal"].iter().find_map(|k| old_slug(k, s)).map(String::from)
}

/// References by slug, and no old id on what has a slug: its number comes when it is written.
pub fn renamed(v: &mut J) {
    match v {
        J::String(s) => {
            if let Some(new) = reference(s) {
                *s = new;
            }
        }
        J::Array(l) => l.iter_mut().for_each(renamed),
        J::Object(o) => {
            let own = |id: &str, slug: &str| KINDS.iter().any(|(k, _)| old_slug(k, id) == Some(slug));
            if o.get("id").and_then(J::as_str).zip(o.get("slug").and_then(J::as_str)).is_some_and(|(id, slug)| own(id, slug)) {
                o.remove("id");
            }
            o.iter_mut().filter(|(k, _)| !WORDS.contains(&k.as_str())).for_each(|(_, v)| renamed(v));
        }
        _ => {}
    }
}

/// Whether a record was written when ids were prefixed slugs.
pub fn is_old(p: &J) -> bool {
    old_slug("proposal", p.s("id")).is_some()
}

/// A proposal written with prefixed ids as it is written now; any other as it is. An approval that was valid is signed
/// again over the same content, and one that was not stays invalid.
pub fn modern(p: J) -> J {
    modern_with(p, &J::Null)
}

/// The same, where `moved` has the slugs of the proofs that could not keep theirs, by their old ids.
pub fn modern_with(p: J, moved: &J) -> J {
    fn put(v: &mut J, moved: &J) {
        match v {
            J::String(s) if moved.has(s) => *s = moved.s(s).into(),
            J::Array(l) => l.iter_mut().for_each(|x| put(x, moved)),
            J::Object(o) => o.iter_mut().filter(|(k, _)| !WORDS.contains(&k.as_str())).for_each(|(_, x)| put(x, moved)),
            _ => {}
        }
    }
    if !is_old(&p) {
        return p;
    }
    let valid = p.filled("hash") && old_review_hash(&p) == p.s("hash");
    let mut out = p;
    put(&mut out, moved);
    renamed(&mut out);
    if valid {
        let hash = review_hash(&out);
        out.put("hash", hash);
    }
    out
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::js::json;
    use crate::pipeline::proposal::is_approved;

    #[test]
    fn an_id_is_letters_and_a_number() {
        for (text, want) in [("P12", true), ("F81", true), ("PRF412", true), ("P-12", false), ("P012", false), ("P0", false), ("PRFX1", false), ("12", false), ("P", false), ("P12.I1", false), ("p12", false), ("review", false)] {
            assert_eq!(is_id(text), want, "{text}");
        }
        assert_eq!((number("proposal", "p12"), number("proof", "P12"), number("proposal", "PRF1"), number("proposal", "é1")), (Some(12), None, None, None));
    }

    #[test]
    fn every_form_finds_the_item() {
        let l = [json!({ "id": "F2", "slug": "a" }), json!({ "id": "F12", "slug": "f2" })];
        let slug = |t: &str| find(&l, "feature", t).map(|x| x.s("slug").to_string());
        assert_eq!((slug("F12"), slug("f12"), slug("a"), slug("F-a"), slug("f2"), slug("P-a"), slug("b")), (Some("f2".into()), Some("f2".into()), Some("a".into()), Some("a".into()), Some("f2".into()), None, None));
        let proofs = [json!({ "slug": "x" })];
        assert!(find(&proofs, "proof", "P-x.F-a").is_some() && find(&proofs, "proof", "P-x").is_none());
        let p = json!({ "id": "P7", "slug": "a", "intents": [{ "id": "a.I3", "slug": "c" }] });
        for t in ["I3", "i3", "I-03", "P7.I3", "a.I3", "P-a.I-03", "c"] {
            assert!(intent(&p, t).is_some(), "{t}");
        }
        assert!(intent(&p, "P8.I3").is_none() && intent(&p, "I4").is_none());
    }

    #[test]
    fn an_old_approval_stays_as_valid_as_it_was() {
        let old = json!({
            "id": "P-a", "slug": "a", "prose": "P-a", "intents": [{ "id": "P-a.I-01", "slug": "i", "feature": "F-b", "replaces": [{ "proof": "P-c.F-b", "reason": "F-b" }] }],
            "features": [{ "feature": "F-b", "slug": "b", "intents": ["P-a.I-01"] }], "snapshots": [{ "path": "docs/P-a/F-b/I-01/before/x.json" }],
        });
        let signed = old.clone().with("hash", old_review_hash(&old));
        let now = modern(signed.clone());
        assert!(is_approved(&now) && !is_approved(&modern(signed.with("prose", "other"))));
        assert_eq!(now["intents"][0], json!({ "id": "a.I1", "slug": "i", "feature": "b", "replaces": [{ "proof": "c", "reason": "F-b" }] }));
        assert_eq!((&now["prose"], now.get("id"), &now["snapshots"][0]["path"]), (&json!("P-a"), None, &json!("docs/P-a/F-b/I-01/before/x.json")));
        assert_eq!(modern(now.clone()), now);
    }
}
