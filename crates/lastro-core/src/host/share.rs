//! A proposal as one document to publish: `lastro share` writes it as Markdown, with the images it uses, for whoever
//! publishes it. The images are drawn by the review app itself, on the width of a phone, with a browser already
//! installed (see `ui::capture`). Lastro publishes nothing and opens no network.

use super::workspace::Workspace;
use super::{relative, write};
use crate::js::{compact, json, Get, Set, J};
use crate::pipeline::catalog::feature_diff;
use crate::pipeline::proposal::{affects_of, stage};
use crate::pipeline::{refuse, Fail};
use std::path::Path;

/// The address the links start from, and whether they open only on this computer.
#[derive(Clone)]
pub struct Base {
    pub url: String,
    pub only_here: bool,
}

/// Draws demonstration `n` of the proposal's set (one side of it, for a recording) to a file; false when it could not.
pub type Draw<'a> = dyn FnMut(usize, &Path, Option<&str>) -> bool + 'a;

/// An http(s) address cut into its origin and the rest, as a browser writes them.
pub fn address(url: &str) -> Option<(String, String)> {
    let (scheme, rest) = url.trim().split_once("://")?;
    let scheme = scheme.to_lowercase();
    let port = match scheme.as_str() {
        "http" => ":80",
        "https" => ":443",
        _ => return None,
    };
    let at = rest.find(['/', '?', '#']).unwrap_or(rest.len());
    let host = rest[..at].to_lowercase();
    if host.is_empty() || host.contains(|c: char| c.is_whitespace() || "<>^|%\\".contains(c)) {
        return None;
    }
    let rest = escape(&rest[at..], "!#$%&'()*+,-./:;=?@[]_~");
    Some((format!("{scheme}://{}", host.strip_suffix(port).unwrap_or(&host)), if rest.starts_with('/') { rest } else { format!("/{rest}") }))
}

/// Percent-encodes what is not a letter, a digit or one of `keep`.
pub fn escape(s: &str, keep: &str) -> String {
    s.bytes().map(|b| if b.is_ascii_alphanumeric() || keep.as_bytes().contains(&b) { (b as char).to_string() } else { format!("%{b:02X}") }).collect()
}

/// JavaScript's `encodeURIComponent`.
pub fn component(s: &str) -> String {
    escape(s, "-_.!~*'()")
}

/// `local` is the review app's own address on this computer; `outside`, when this machine has one (`LASTRO_REVIEW_URL`),
/// is where that same server is reached from other devices.
pub fn base(local: &str, outside: Option<&str>) -> Fail<Base> {
    let Some(outside) = outside.filter(|o| !o.trim().is_empty()) else { return Ok(Base { url: local.into(), only_here: true }) };
    let Some((origin, path)) = address(outside) else {
        let other = outside.trim().split_once(':').is_some_and(|(s, r)| !s.is_empty() && !r.is_empty() && s.bytes().all(|b| b.is_ascii_alphanumeric()) && !["http", "https"].contains(&s.to_lowercase().as_str()));
        return Err(format!("LASTRO_REVIEW_URL is not an {}address: {outside}", if other { "http(s) " } else { "" }));
    };
    let bare = |p: &str| p.split(['?', '#']).next().unwrap_or("").to_string();
    let local_path = address(local).map(|l| bare(&l.1)).unwrap_or_default();
    Ok(Base { url: format!("{origin}{}{local_path}", bare(&path).trim_end_matches('/')), only_here: false })
}

/// The link that opens a proposal, or one of its intents, in the review app.
pub fn link(b: &Base, p: &J, it: Option<&J>) -> String {
    let intent = it.map(|i| format!("/features/{}/{}", component(i.s("feature")), component(short(i.s("id"))))).unwrap_or_default();
    format!("{}#/proposals/{}{intent}", b.url, component(p.s("id")))
}

fn short(id: &str) -> &str {
    id.rsplit('.').next().unwrap_or(id)
}

// Its words ---------------------------------------------------------------------------------------------------------

/// (English, Portuguese)
#[rustfmt::skip]
const WORDS: [(&str, &str); 36] = [
    ("Before", "Antes"), ("After", "Depois"), ("did not exist", "não existia"), ("no longer exists", "deixa de existir"),
    ("Replaces these proofs", "Substitui estas provas"), ("Open in the review app", "Abrir no app de revisão"),
    ("opens only on this computer", "só abre neste computador"), ("Unexpected change", "Mudança inesperada"), ("input", "entrada"),
    ("waiting for review", "esperando revisão"), ("approved", "aprovada"), ("amended", "emendada"), ("rejected", "rejeitada"), ("applied", "aplicada"),
    ("The links in this document open only on this computer.", "Os links deste documento só abrem neste computador."), ("Where it is", "Situação"),
    ("draft", "rascunho"), ("proposed", "proposta"), ("in review", "em revisão"), ("implementing", "em implementação"), ("testing", "em teste"), ("done", "concluída"), ("closed", "fechada"),
    ("{n} of {of} intents approved", "{n} de {of} intents aprovadas"), ("proofs not derived yet", "provas ainda não derivadas"), ("{n} of {of} proofs passed", "{n} de {of} provas passaram"),
    ("Open decisions", "Decisões abertas"), ("recommended", "recomendada"), ("Intents", "Intents"), ("Proofs", "Provas"), ("waiting for a run", "esperando uma rodada"),
    ("did not run on this machine", "não rodou nesta máquina"), ("video", "vídeo"), ("Images missing", "Faltam imagens"),
    ("no Chrome, Edge or Chromium was found on this machine", "nenhum Chrome, Edge ou Chromium foi encontrado nesta máquina"),
    ("the browser could not draw {n} of them", "o navegador não conseguiu desenhar {n} delas"),
];

struct Words(bool);

impl Words {
    fn say<'a>(&self, en: &'a str) -> &'a str {
        if !self.0 {
            return en;
        }
        WORDS.iter().find(|w| w.0 == en).map_or(en, |w| w.1)
    }

    fn count(&self, en: &str, n: usize, of: usize) -> String {
        self.say(en).replace("{n}", &n.to_string()).replace("{of}", &of.to_string())
    }

    fn status(&self, p: &J, it: &J) -> &str {
        self.say(match it.s("status") {
            "rejected" => "rejected",
            _ if p.s("status") == "applied" => "applied",
            "proposed" => "waiting for review",
            "amended" => "amended",
            _ => "approved",
        })
    }
}

/// What an intent changes in one feature: the sentence recorded for it, else its lines of the feature's diff.
fn sentence(p: &J, c: &J, it: &J) -> (String, String) {
    let own = affects_of(it).into_iter().find(|a| a["feature"] == c["feature"]).map_or(&J::Null, |a| a.at("sentence"));
    if own.filled("before") || own.filled("after") {
        return (own.s("before").into(), own.s("after").into());
    }
    let mine = c.strs("intents");
    let its: Vec<J> = p.list("intents").iter().filter(|i| mine.iter().any(|m| m == i.s("id"))).map(|i| json!({ "id": i["id"], "text": format!("{} {}", i.s("description"), i.at("source").s("quote")) })).collect();
    let text = |k: &str, not: &str| if c.s("change") == not { "" } else { c.s(k) };
    let lines = feature_diff(text("before", "add"), text("after", "remove"), &its);
    let side = |kind: &str| lines.iter().filter(|l| l.at("intent") == &it["id"] && l.s("kind") == kind).map(|l| l.s("text")).collect::<Vec<_>>().join(" ");
    (side("removed"), side("added"))
}

/// What an intent changes: its description, each sentence before and after, the proofs it replaces and what is due.
fn body(p: &J, it: &J, w: &Words) -> Vec<String> {
    let or = |s: String, none: &str| if s.is_empty() { w.say(none).to_string() } else { s };
    let (before, after) = (w.say("Before"), w.say("After"));
    let mut l = vec![it.s("description").to_string()];
    for a in affects_of(it) {
        let Some(c) = p.list("features").iter().find(|c| c["feature"] == a["feature"]) else { continue };
        let (b, x) = sentence(p, c, it);
        l.extend([String::new(), format!("*{}*", c.s("name")), String::new(), format!("- {before}: {}", or(b, "did not exist")), format!("- {after}: {}", or(x, "no longer exists"))]);
    }
    let replaced: Vec<&str> = affects_of(it).into_iter().flat_map(|a| a.list("replaces").iter().map(|r| r.s("proof"))).collect();
    if !replaced.is_empty() {
        l.extend([String::new(), format!("{}: {}", w.say("Replaces these proofs"), replaced.join(", "))]);
    }
    let needed = p.at("policy").at("approvals").as_u64().unwrap_or(1).max(1) as usize;
    for u in p.list("unexpected").iter().filter(|u| u["intent"] == it["id"] && u.list("acceptedBy").len() < needed) {
        l.extend([String::new(), format!("{} {}", w.say("Unexpected change"), u.s("id")), String::new()]);
        l.extend([format!("- {}: {}", w.say("input"), compact(&u["input"])), format!("- {before}: {}", compact(u.at("before"))), format!("- {after}: {}", compact(u.at("after")))]);
    }
    l
}

/// The summary of the intents named (short ids, ids or slugs), in any state, each one once.
pub fn summaries(p: &J, refs: &[String], b: &Base, language: &str) -> Fail<Vec<J>> {
    let w = Words(language == "pt-BR");
    let mut its: Vec<&J> = vec![];
    for r in refs {
        let it = p.list("intents").iter().find(|i| i.s("id") == r || short(i.s("id")) == r || i.s("slug") == r).ok_or_else(|| format!("Unknown intent {r}"))?;
        if !its.iter().any(|x| x["id"] == it["id"]) {
            its.push(it);
        }
    }
    let one = |it: &&J| {
        let url = link(b, p, Some(it));
        let mut l = vec![format!("**{} · {}** ({})", short(it.s("id")), it.s("name"), w.status(p, it)), String::new()];
        l.extend(body(p, it, &w));
        l.extend([String::new(), format!("[{}]({url}){}", w.say("Open in the review app"), if b.only_here { format!(" ({})", w.say("opens only on this computer")) } else { String::new() })]);
        json!({ "id": it["id"], "name": it["name"], "status": it["status"], "text": l.join("\n"), "link": { "url": url, "onlyThisComputer": b.only_here } })
    };
    Ok(its.iter().map(one).collect())
}

/// Text of the proposal as Markdown: a `<P>` in it is text, not a tag; inside a code span it already is.
fn plain(s: &str) -> String {
    let (mut out, mut rest) = (String::new(), s);
    while let Some(i) = rest.find(['`', '<']) {
        out += &rest[..i];
        let end = if rest[i..].starts_with('`') { rest[i + 1..].find('`').map(|n| i + n + 2) } else { None };
        match end {
            Some(end) => out += &rest[i..end],
            None => out += if rest[i..].starts_with('<') { "&lt;" } else { "`" },
        }
        rest = &rest[end.unwrap_or(i + 1)..];
    }
    out + rest
}

fn label(s: &str) -> String {
    plain(s).chars().flat_map(|c| "\\[]".contains(c).then_some('\\').into_iter().chain([c])).collect()
}

/// A proof with its result as a mark, and why when nothing is known.
fn result(x: &J, w: &Words) -> String {
    let name = plain(x.s("name"));
    match (x.s("status"), x.s("verdict")) {
        ("passed", _) => format!("✅ {name}"),
        ("pending", _) => format!("⚠️ {name} ({})", w.say("waiting for a run")),
        (_, "not-run") => format!("⚠️ {name} ({})", w.say("did not run on this machine")),
        _ => format!("❌ {name}"),
    }
}

/// The files of one built demonstration, with the side each shows: what was drawn, then its originals.
fn files_of(root: &Path, dir: &Path, d: &J, n: usize, draw: &mut Option<&mut Draw>) -> Vec<(String, Option<&'static str>)> {
    const BOTH: [&str; 2] = ["before", "after"];
    let mut out = vec![];
    if let Some(draw) = draw.as_mut().filter(|_| d.s("kind") != "screenshot") {
        // A recording gives one frame of each side it has; any other kind one image with both sides.
        let sides: Vec<Option<&'static str>> = if d.s("kind") == "recording" { BOTH.into_iter().filter(|s| d.filled(s)).map(Some).collect() } else { vec![None] };
        for side in sides {
            let file = dir.join(format!("{}-{}-{}{}.png", short(d.s("intent")), n + 1, d.s("kind"), side.map(|s| format!("-{s}")).unwrap_or_default()));
            if draw(n, &file, side) {
                out.push((relative(root, &file), side));
            }
        }
    }
    if ["screenshot", "recording"].contains(&d.s("kind")) {
        out.extend(BOTH.into_iter().flat_map(|s| d.strs(s).into_iter().map(move |f| (f, Some(s)))));
    }
    out
}

/// Writes the proposal's one document into `.lastro/share/<P>/`, over the previous one: `{document, files, note?}`.
/// Without `draw` no image is drawn, and `why` says so.
pub fn document(ws: &Workspace, p: &J, b: &Base, mut draw: Option<&mut Draw>, why: Option<String>) -> Fail<J> {
    let w = Words(ws.language().s("texts") == "pt-BR");
    let dir = ws.file(&format!("share/{}", p.s("id")));
    let _ = std::fs::remove_dir_all(&dir);
    std::fs::create_dir_all(&dir).map_err(|e| format!("{}: {e}", dir.display()))?;
    let mut missed = 0;
    let mut counted = |n: usize, out: &Path, side: Option<&str>| {
        let ok = draw.as_mut().is_some_and(|d| d(n, out, side));
        missed += usize::from(!ok);
        ok
    };
    let mut pen: Option<&mut Draw> = if why.is_none() { Some(&mut counted) } else { None };
    let set = ws.demonstrations(p)?;
    let (mut files, mut intents) = (vec![], vec![]);
    let mut say = |l: &[String]| intents.extend(l.iter().cloned());
    let blank = String::new;
    for it in p.list("intents") {
        say(&[blank(), format!("### [{}]({})", label(&format!("{} · {}", short(it.s("id")), it.s("name"))), link(b, p, Some(it))), blank(), format!("**{}**", w.status(p, it)), blank()]);
        say(&body(p, it, &w).iter().map(|l| plain(l)).collect::<Vec<_>>());
        for (n, d) in set.list("demonstrations").iter().enumerate().filter(|(_, d)| d["intent"] == it["id"] && d.s("status") == "built") {
            let title = d.s("title").replace('&', "&amp;").replace('<', "&lt;").replace('>', "&gt;");
            say(&[blank(), "<details>".into(), format!("<summary>{title}</summary>")]);
            let shown = files_of(&ws.root, &dir, d, n, &mut pen);
            if shown.is_empty() {
                say(&[blank(), format!("{}.", w.say("Images missing"))]);
            }
            for (file, side) in shown {
                let mut name = side.map(|s| format!("{}: ", w.say(if s == "before" { "Before" } else { "After" }))).unwrap_or_default() + d.s("title");
                let video = d.s("kind") == "recording" && !file.ends_with(".png");
                if video {
                    name += &format!(" ({})", w.say("video"));
                }
                let to = escape(&relative(&dir, &super::resolve(&ws.root, &file)), "-_.!~*'();/?:@&=+$,#");
                say(&[blank(), format!("{}[{}]({to})", if video { "" } else { "!" }, label(&name))]);
                files.push(file);
            }
            say(&[blank(), "</details>".into()]);
        }
        let proofs: Vec<String> = p.list("proofs").iter().filter(|x| x.at("intent") == &it["id"]).map(|x| format!("- {}", result(x, &w))).collect();
        if !proofs.is_empty() {
            say(&[blank(), format!("**{}**", w.say("Proofs")), blank()]);
            say(&proofs);
        }
    }
    let note = why.map(|y| w.say(&y).to_string()).or((missed > 0).then(|| w.count("the browser could not draw {n} of them", missed, 0)));
    let at = stage(p);
    let kept: Vec<&J> = p.list("intents").iter().filter(|i| i.s("status") != "rejected").collect();
    let stage = if at.s("stage") == "in-review" { "in review" } else { at.s("stage") };
    let proofs = p.list("proofs");
    let mut state = vec![w.say(stage).to_string()];
    if at.filled("closed") {
        state.push(w.say("closed").into());
    }
    state.push(w.count("{n} of {of} intents approved", kept.iter().filter(|i| i.s("status") != "proposed").count(), kept.len()));
    state.push(if proofs.is_empty() { w.say("proofs not derived yet").into() } else { w.count("{n} of {of} proofs passed", proofs.iter().filter(|x| x.s("status") == "passed").count(), proofs.len()) });
    let mut l = vec![format!("# {}", plain(p.s("name"))), blank(), format!("[{}]({})", w.say("Open in the review app"), link(b, p, None))];
    if b.only_here {
        l.extend([blank(), format!("> {}", w.say("The links in this document open only on this computer."))]);
    }
    l.extend([blank(), format!("**{}:** {}", w.say("Where it is"), state.join(" · "))]);
    if p.filled("description") {
        l.extend([blank(), plain(p.s("description"))]);
    }
    if let Some(n) = &note {
        l.extend([blank(), format!("> {}: {}", w.say("Images missing"), plain(n))]);
    }
    let open: Vec<&J> = p.list("decisions").iter().filter(|d| !d.has("chosen")).collect();
    if !open.is_empty() {
        l.extend([blank(), format!("## {}", w.say("Open decisions"))]);
    }
    for d in open {
        l.extend([blank(), format!("### {} · {}", d.s("id"), plain(d.s("name"))), blank(), plain(d.s("question")), blank()]);
        for (k, o) in d.list("options").iter().enumerate() {
            let best = if d.at("recommended").as_u64() == Some(k as u64) { format!(" ({})", w.say("recommended")) } else { blank() };
            let then = if o.filled("consequence") { format!(": {}", plain(o.s("consequence"))) } else { blank() };
            l.push(format!("- {}{best}{then}", plain(o.s("label"))));
        }
    }
    l.extend([blank(), format!("## {}", w.say("Intents"))]);
    l.extend(intents);
    let path = dir.join("proposal.md");
    write(&path, l.join("\n") + "\n")?;
    Ok(json!({ "document": relative(&ws.root, &path), "files": files }).with_if(note.is_some(), "note", note.map(|n| format!("{}: {n}", w.say("Images missing")))))
}

/// Why no image is drawn when no browser is found.
pub const NO_BROWSER: &str = "no Chrome, Edge or Chromium was found on this machine";

/// The proposal with the address its document was published at: the next versions go there.
pub fn record(p: &J, url: &str) -> Fail<J> {
    match address(url) {
        Some((origin, rest)) => Ok(p.clone().with("document", json!({ "url": origin + &rest }))),
        None => refuse(&[format!("not an http(s) address: {url}")]),
    }
}


#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn links_open_where_the_server_is_reached() {
        let local = "http://localhost:5170/w/app/";
        let of = |o: &str| base(local, Some(o)).map(|b| b.url);
        assert_eq!(of("https://X.example:443/lastro/"), Ok("https://x.example/lastro/w/app/".into()));
        assert_eq!(base(local, None).unwrap().url, local);
        assert!(of("nope").unwrap_err().contains("is not an address") && of("ftp://a").unwrap_err().contains("http(s)"));
        assert_eq!(record(&json!({}), "https://a.b").unwrap()["document"]["url"], "https://a.b/");
        assert_eq!(plain("a <P> `<P>` ` <"), "a &lt;P> `<P>` ` &lt;");
    }
}
