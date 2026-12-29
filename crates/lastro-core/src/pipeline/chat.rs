//! Reviews given in the chat: an answer counts only when the person's own words cite the intent or the decision, or say
//! that they approve everything.

use super::{refuse, Fail};
use crate::js::{json, words, Get, Set, J};

const ALL: [&str; 5] = ["tudo", "todas", "todos", "all", "everything"];
const LIMITS: [&str; 15] = ["não", "nao", "not", "don", "dont", "nem", "sem", "menos", "exceto", "salvo", "mas", "except", "but", "unless", "without"];
const LABELS: [(&str, &[&str]); 4] = [("I", &["i", "intent", "intents"]), ("D", &["d", "decision", "decisão", "decisao"]), ("T", &["t", "thread"]), ("U", &["u"])];

fn number(w: &str) -> Option<u64> {
    w.bytes().all(|b| b.is_ascii_digit()).then(|| w.parse().ok()).flatten()
}

fn approves(w: &str) -> bool {
    w.starts_with("aprov") || w.starts_with("approv")
}

/// The words of a phrase. "aprovo a 3" means the intent 3.
fn phrase_words(s: &str) -> Vec<String> {
    let mut w = words(s);
    for k in 2..w.len() {
        let verb = |v: &str| approves(v) || v.starts_with("rejeit") || v.starts_with("reject");
        if w[k - 1] == "a" && number(&w[k]).is_some() && verb(&w[k - 2]) {
            w[k - 1] = "i".into();
        }
    }
    w
}

fn cites(w: &[String], labels: &[(&str, &[&str])], n: Option<u64>) -> bool {
    let fits = |x: Option<u64>| x.is_some() && (n.is_none() || x == n);
    w.iter().enumerate().any(|(k, x)| {
        labels.iter().any(|(letter, names)| {
            let joined = x.strip_prefix(letter.to_lowercase().as_str()).filter(|r| !r.is_empty()).and_then(number);
            (names.contains(&x.as_str()) && fits(w.get(k + 1).and_then(|y| number(y)))) || fits(joined)
        })
    })
}

/// Whether the phrase, in the person's words, approves every intent.
pub fn approves_everything(phrase: &str) -> bool {
    let w = phrase_words(phrase);
    if cites(&w, &LABELS, None) || w.iter().any(|x| LIMITS.contains(&x.as_str())) || !w.iter().any(|x| approves(x)) {
        return false;
    }
    // "all intents approved", "aprovo tudo", or the plural alone: "intents aprovados".
    let near = |k: usize| [k.checked_add(1), k.checked_sub(1), k.checked_sub(2)].into_iter().flatten().any(|i| w.get(i).is_some_and(|x| approves(x)));
    w.iter().any(|x| ALL.contains(&x.as_str())) || w.iter().enumerate().any(|(k, x)| x == "intents" && near(k))
}

fn named<'a>(p: &'a J, list: &str, r: &str) -> Option<&'a J> {
    let full = format!("{}.{r}", p.s("id"));
    p.list(list).iter().find(|x| x.s("id") == r || x.s("id") == full || x.s("slug") == r)
}

/// Whether the phrase cites an item of the proposal, by its number or its name.
pub fn cites_item(p: &J, phrase: &str, r: &str) -> bool {
    let w = phrase_words(phrase);
    let item = named(p, "intents", r).or_else(|| named(p, "decisions", r));
    let feature = p.list("features").iter().find(|c| c.s("feature") == r || c.s("slug") == r);
    let id = item.map_or(r, |x| x.s("id"));
    let last = id.rsplit('.').next().unwrap_or("");
    let label = LABELS.iter().find(|(l, _)| last.starts_with(l));
    if let (Some(label), Some(n)) = (label, last.get(1..).map(|x| x.strip_prefix('-').unwrap_or(x)).filter(|x| !x.is_empty()).and_then(number)) {
        if cites(&w, &[*label], Some(n)) {
            return true;
        }
    }
    let name = words(item.or(feature).map_or("", |x| x.s("name")));
    name.len() > 1 && w.windows(name.len()).any(|x| x == name.as_slice())
}

/// Keep a review given in the chat with the person's exact phrase, or refuse it when the phrase does not say it.
pub fn record(p: &J, by: &str, action: &str, targets: &[String], phrase: &str, at: &str) -> Fail<J> {
    let all = approves_everything(phrase);
    let every = action == "approve-all";
    let on: Vec<String> = if every {
        p.list("intents").iter().filter(|i| i.s("status") != "rejected").map(|i| i.s("id").into()).collect()
    } else {
        targets.iter().map(|r| named(p, "intents", r).or_else(|| named(p, "decisions", r)).map_or(r.clone(), |x| x.s("id").into())).collect()
    };
    let uncited: Vec<String> = match (every, all) {
        (true, true) => vec![],
        (true, false) => vec!["every intent".into()],
        (false, true) if action == "approve" => vec![],
        _ => on.iter().filter(|x| !cites_item(p, phrase, x)).cloned().collect(),
    };
    if on.is_empty() || !uncited.is_empty() {
        let what = if uncited.is_empty() { "anything".into() } else { uncited.join(", ") };
        return refuse(&[format!("the phrase does not cite {what}: an answer in the chat counts only when it cites the intent or the decision, or says that it approves everything")]);
    }
    let mut next = p.clone();
    next.list_mut("chatAnswers").push(json!({ "by": by, "action": action, "on": on, "phrase": phrase, "at": at }));
    Ok(next)
}

/// The answers whose items are still in the proposal, under their new ids.
pub fn carry(answers: &[J], moved: &[(String, String)]) -> Vec<J> {
    let to = |x: String| if x.strip_prefix('T').is_some_and(|n| !n.is_empty() && number(n).is_some()) { Some(x) } else { moved.iter().rev().find(|m| m.0 == x).map(|m| m.1.clone()) };
    answers
        .iter()
        .filter_map(|a| {
            let on: Vec<String> = a.strs("on").into_iter().filter_map(to).collect();
            (!on.is_empty()).then(|| a.clone().with("on", on))
        })
        .collect()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn only_the_persons_words_count() {
        let p = json!({ "id": "P-x", "intents": [{ "id": "P-x.I-03", "slug": "c", "name": "One Rust engine" }], "decisions": [{ "id": "D1", "slug": "d", "name": "How" }] });
        for (phrase, item, want) in [("aprovo a 3", "I-03", true), ("I-3 ok", "c", true), ("aprovo a i03", "c", true), ("fine, the one rust engine", "c", true), ("aprovo a 13", "c", false), ("decisão 1: a primeira", "D1", true), ("D2", "D1", false)] {
            assert_eq!(cites_item(&p, phrase, item), want, "{phrase}");
        }
        for (phrase, want) in [("Aprovo tudo", true), ("aprovo tudo menos a última", false), ("intents aprovados", true), ("tudo certo", false), ("approve all, D1 first", false)] {
            assert_eq!(approves_everything(phrase), want, "{phrase}");
        }
    }
}
