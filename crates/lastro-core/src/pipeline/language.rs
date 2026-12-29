//! The project's language: the words people read, and the language the AI steps write in. It never reaches ids, slugs,
//! statuses, verdicts, JSON keys, commands, LSL or hashes.

use crate::js::{json, Get, Set, J};
use std::sync::OnceLock;

pub const DEFAULT: &str = "en-US";
/// The languages Lastro's own texts are written in, each with its name in that language.
pub const SHIPPED: [(&str, &str); 2] = [("en-US", "English (US)"), ("pt-BR", "Português (Brasil)")];

/// Appended to every AI step's instructions, which are in English, when the language is another.
pub const RULE: &str = "Language: write every human-readable text of your answer (names, descriptions, questions, options, consequences, notes, reasons and the features' \"after\") in {language}. Keep ids, slugs, JSON keys, enum values, quotes copied from the prose and LSL expressions exactly as they are.";

/// A BCP 47 tag as Lastro takes it: a language of 2 or 3 letters, then parts of 2 to 8 letters or digits.
pub fn is_tag(tag: &str) -> bool {
    let mut parts = tag.split('-');
    let lang = parts.next().unwrap_or("");
    (2..=3).contains(&lang.len()) && lang.bytes().all(|b| b.is_ascii_alphabetic()) && parts.all(|p| (2..=8).contains(&p.len()) && p.bytes().all(|b| b.is_ascii_alphanumeric()))
}

/// The usual casing (`pt-br` -> `pt-BR`); en-US without a tag.
pub fn normalize(tag: &str) -> String {
    if tag.is_empty() {
        return DEFAULT.into();
    }
    let case = |(i, p): (usize, &str)| {
        let letters = p.bytes().all(|b| b.is_ascii_alphabetic());
        match p.len() {
            2 if i > 0 && letters => p.to_uppercase(),
            4 if i > 0 && letters => p[..1].to_uppercase() + &p[1..].to_lowercase(),
            _ => p.to_lowercase(),
        }
    };
    tag.split('-').enumerate().map(case).collect::<Vec<_>>().join("-")
}

/// What a configured tag gives: `{language, texts, ai, warning?}`.
pub fn resolve(tag: &str) -> J {
    let language = normalize(tag);
    let shipped = SHIPPED.iter().any(|s| s.0 == language);
    json!({ "language": language, "texts": if shipped { &language } else { DEFAULT }, "ai": language })
        .with_if(!shipped, "warning", format!("Lastro does not ship {language}: its own texts are in {DEFAULT}, and the AI steps still write in {language}."))
}

/// What a proposal, feature or proof was written in.
pub fn of(x: &J) -> String {
    normalize(x.s("language"))
}

/// Records the language a text was written in: no field for en-US, so what was written before stays the same bytes.
pub fn put(x: &mut J, tag: &str) {
    let language = normalize(tag);
    if language == DEFAULT {
        x.drop_key("language");
    } else {
        x.put("language", language);
    }
}

/// Notes that someone reviewed the proposal in translation, once for each reviewer and pair. Outside the hash.
pub fn record_read(p: &J, by: &str, from: &str, to: &str) -> J {
    let read = json!({ "by": by, "from": normalize(from), "to": normalize(to) });
    let mut next = p.clone();
    if !p.list("readInTranslation").contains(&read) {
        next.list_mut("readInTranslation").push(read);
    }
    next
}

/// An AI step's instructions, for a language.
pub fn instructions(system: &str, tag: &str) -> String {
    let language = normalize(tag);
    if language == DEFAULT { system.into() } else { format!("{system}\n\n{}", RULE.replace("{language}", &language)) }
}

/// The messages in a shipped language, by the English one, with the same `{name}` holes.
fn messages(language: &str) -> &'static J {
    static PT: OnceLock<J> = OnceLock::new();
    match language {
        "pt-BR" => PT.get_or_init(|| serde_json::from_str(include_str!("../text/messages.pt-BR.json")).expect("the messages are JSON")),
        _ => &J::Null,
    }
}

/// A pattern as its literals and the names of the holes between them.
fn split(pattern: &str) -> (Vec<&str>, Vec<&str>) {
    let (mut literals, mut names, mut rest) = (vec![], vec![], pattern);
    while let Some((before, name, after)) = rest.split_once('{').and_then(|(b, x)| x.split_once('}').map(|(n, a)| (b, n, a))) {
        literals.push(before);
        names.push(name);
        rest = after;
    }
    literals.push(rest);
    (literals, names)
}

/// What fills the holes between the literals, each with as little as possible.
fn holes<'a>(text: &'a str, literals: &[&str]) -> Option<Vec<&'a str>> {
    let rest = text.strip_prefix(literals[0])?;
    let [_, next, ..] = literals else { return rest.is_empty().then(Vec::new) };
    let last = literals.len() == 2;
    rest.match_indices(next).filter(|(at, _)| *at > 0 && (!last || at + next.len() == rest.len())).chain((last && next.is_empty() && !rest.is_empty()).then_some((rest.len(), ""))).find_map(|(at, _)| {
        let mut all = vec![&rest[..at]];
        all.extend(holes(&rest[at..], &literals[1..])?);
        Some(all)
    })
}

/// One message in a language; one the table does not know stays as it is.
pub fn message(language: &str, text: &str) -> String {
    let table = messages(language);
    if table.has(text) {
        return table.s(text).into();
    }
    for (en, out) in table.as_object().into_iter().flatten().filter(|(en, _)| en.contains('{')) {
        let (literals, names) = split(en);
        if let Some(found) = holes(text, &literals) {
            return names.iter().zip(found).fold(out.as_str().unwrap_or("").to_string(), |acc, (n, x)| acc.replace(&format!("{{{n}}}"), x));
        }
    }
    text.into()
}

/// The texts of an answer of the CLI (error, note, warnings, pending) in the project's language.
pub fn body(language: &str, answer: J) -> J {
    let mut out = answer;
    let say = |x: &J| x.as_str().map_or_else(|| x.clone(), |s| message(language, s).into());
    for k in ["error", "note"] {
        if out.has(k) {
            out[k] = say(&out[k]);
        }
    }
    for k in ["warnings", "pending"] {
        if out.filled(k) {
            out[k] = out.list(k).iter().map(say).collect();
        }
    }
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_message_keeps_what_fills_its_holes() {
        assert_eq!(message("pt-BR", "no proposal P-x"), "a proposta P-x não existe");
        assert_eq!(message("pt-BR", "P-x.I-01 needs 1 more approval(s)"), "P-x.I-01 precisa de mais 1 aprovação(ões)");
        assert_eq!(message("pt-BR", "something else"), "something else");
        assert_eq!((normalize("PT-br"), normalize("zh-hans-cn")), ("pt-BR".into(), "zh-Hans-CN".into()));
    }
}
