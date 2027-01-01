//! A proposal's bundle: everything local to one open proposal in one file, so that a proposal reviewed on one machine
//! can be proved and applied on another. It checks its own integrity, not who approved.

use super::proposal::{baseline_of, is_approved};
use super::{ids, refuse, Fail};
use crate::js::{canonical, compact, json, pretty, sha256_hex, Get, Set, J};

pub const FORMAT: &str = "bundle/1";

/// A file of the workspace folder: its path inside it, with `/`, and its bytes.
pub struct File {
    pub path: String,
    pub bytes: Vec<u8>,
}

/// Whether a file of the workspace folder is the proposal's: its record and logs, and its snapshots (in a folder with the
/// old prefix when they were taken before ids had numbers).
pub fn is_file_of(slug: &str, path: &str) -> bool {
    [".json", ".runs.jsonl", ".stages.jsonl", ".summary.md"].iter().any(|ext| path == format!("proposals/{slug}{ext}")) || [format!("docs/{slug}/"), format!("docs/P-{slug}/")].iter().any(|dir| path.starts_with(dir))
}

/// The receipt that bundles from before the summary carry: accepted, and not written.
fn is_old_receipt(id: &str, path: &str) -> bool {
    path == format!("proposals/{id}.receipt.md")
}

pub fn hash(b: &J) -> String {
    sha256_hex(canonical(&json!({ "lastro": b["lastro"], "proposal": b["proposal"], "baseline": b["baseline"], "files": b["files"] })))
}

/// Refuses when a snapshot the proposal records is missing or is not what it recorded.
pub fn build(p: &J, mut files: Vec<File>) -> Fail<J> {
    let mut problems = vec![];
    for s in p.list("snapshots") {
        match files.iter().find(|f| f.path == s.s("path")) {
            None => problems.push(format!("snapshot {} is missing", s.s("path"))),
            Some(f) if sha256_hex(&f.bytes) != s.s("sha256") => problems.push(format!("snapshot {} does not match its recorded sha256", s.s("path"))),
            _ => {}
        }
    }
    if !problems.is_empty() {
        return refuse(&problems);
    }
    files.sort_by(|a, b| a.path.cmp(&b.path));
    let files: Vec<J> = files.iter().map(|f| json!({ "path": f.path, "sha256": sha256_hex(&f.bytes), "base64": encode(&f.bytes) })).collect();
    let mut b = json!({ "lastro": FORMAT, "proposal": p["slug"], "baseline": p["baseline"], "files": files });
    b["sha256"] = hash(&b).into();
    Ok(b)
}

/// The bundle as it is written: canonical JSON, so the same content gives the same bytes.
pub fn text(b: &J) -> String {
    canonical(b) + "\n"
}

/// Why a path may not be written: it leaves the workspace, or is not one of the proposal's files.
fn path_problem(id: &str, path: &str) -> Option<String> {
    let drive = path.as_bytes().first().is_some_and(u8::is_ascii_alphabetic) && path.as_bytes().get(1) == Some(&b':');
    if path.contains('\\') {
        Some(format!("{path}: a bundle path uses / only"))
    } else if path.starts_with('/') || drive {
        Some(format!("{path}: a bundle path is relative to the workspace"))
    } else if path.split('/').any(|s| ["..", ".", ""].contains(&s)) {
        Some(format!("{path}: a bundle path cannot leave the workspace"))
    } else if !is_file_of(id, path) && !is_old_receipt(id, path) {
        Some(format!("{path} is not one of {id}'s files"))
    } else {
        None
    }
}

/// Check a bundle before anything is written: its hashes, its paths, the proposal's approval, the features it was read
/// against, and another local copy of the same proposal (unless `force`).
pub fn check(b: &J, features: &[J], local: &J, force: bool) -> Fail<(J, Vec<File>)> {
    if b.s("lastro") != FORMAT {
        return refuse(&[format!("not a Lastro bundle ({})", b.at("lastro").as_str().unwrap_or("undefined"))]);
    }
    let id = b.s("proposal");
    let mut problems = vec![];
    if hash(b) != b.s("sha256") {
        problems.push("the bundle's sha256 does not match its content".into());
    }
    let mut files = vec![];
    for f in b.list("files") {
        let path = f.s("path");
        let bad = path_problem(id, path);
        let bytes = decode(f.s("base64")).unwrap_or_default();
        if sha256_hex(&bytes) != f.s("sha256") {
            problems.extend(bad);
            problems.push(format!("{path} does not match its sha256"));
        } else if let Some(bad) = bad {
            problems.push(bad);
        } else if !is_old_receipt(id, path) {
            files.push(File { path: path.into(), bytes });
        }
    }
    let record = format!("proposals/{id}.json");
    let proposal: J = match files.iter().find(|f| f.path == record).map(|f| serde_json::from_slice(&f.bytes)) {
        None => {
            problems.push(format!("the bundle has no {record}"));
            J::Null
        }
        Some(Err(_)) => {
            problems.push(format!("{record} is not JSON"));
            J::Null
        }
        Some(Ok(p)) => p,
    };
    if !proposal.is_null() {
        let named = if ids::is_old(&proposal) { proposal.s("id") } else { proposal.s("slug") };
        if named != id {
            problems.push(format!("the bundle names {id} but holds {named}"));
        }
        if proposal.filled("hash") && !is_approved(&ids::modern(proposal.clone())) {
            problems.push(format!("{id}'s approval does not match its review"));
        }
        if proposal["baseline"] != b["baseline"] || baseline_of(features) != b.s("baseline") {
            problems.push(format!("the features changed since {id} was extracted: check out the commit it was reviewed on"));
        }
        if !local.is_null() && !force && unnumbered(local) != unnumbered(&ids::modern(proposal.clone())) {
            problems.push(format!("{id} already exists here with other content: import with --force to replace it"));
        }
    }
    if !problems.is_empty() {
        return refuse(&problems);
    }
    if !ids::is_old(&proposal) {
        return Ok((proposal, files));
    }
    let proposal = ids::modern(proposal);
    let (old, new) = (format!("proposals/{id}."), format!("proposals/{}.", proposal.s("slug")));
    for f in files.iter_mut().filter(|f| f.path.starts_with(&old)) {
        f.path = f.path.replacen(&old, &new, 1);
        f.bytes = modern_file(&f.path, std::mem::take(&mut f.bytes));
    }
    Ok((proposal, files))
}

fn unnumbered(p: &J) -> J {
    let mut p = p.clone();
    p.drop_key("id");
    p
}

/// A proposal's record or log from before ids had numbers, as it is written now; any other file as it is.
pub fn modern_file(path: &str, bytes: Vec<u8>) -> Vec<u8> {
    let text = String::from_utf8_lossy(&bytes).into_owned();
    let read = |s: &str| serde_json::from_str::<J>(s).ok();
    let renamed = |mut v: J| {
        ids::renamed(&mut v);
        v
    };
    if path.ends_with(".jsonl") {
        return text.lines().map(|l| read(l).map_or(l.into(), |v| compact(&renamed(v))) + "\n").collect::<String>().into_bytes();
    }
    let whole = read(&text).filter(|_| path.ends_with(".json")).map(|v| if v.has("lastro") { ids::modern(v) } else { renamed(v) });
    whole.map_or(bytes, |v| (pretty(&v) + "\n").into_bytes())
}

const B64: &[u8; 64] = b"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";

pub fn encode(bytes: &[u8]) -> String {
    let mut out = String::with_capacity(bytes.len().div_ceil(3) * 4);
    for c in bytes.chunks(3) {
        let n = (u32::from(c[0]) << 16) | (u32::from(*c.get(1).unwrap_or(&0)) << 8) | u32::from(*c.get(2).unwrap_or(&0));
        for k in 0..4 {
            out.push(if k <= c.len() { B64[(n >> (18 - 6 * k)) as usize & 63] as char } else { '=' });
        }
    }
    out
}

pub fn decode(text: &str) -> Option<Vec<u8>> {
    let (mut out, mut acc, mut bits) = (vec![], 0u32, 0);
    for c in text.trim_end_matches('=').bytes() {
        acc = (acc << 6) | B64.iter().position(|b| *b == c)? as u32;
        bits += 6;
        if bits >= 8 {
            bits -= 8;
            out.push((acc >> bits) as u8);
            acc &= (1 << bits) - 1;
        }
    }
    Some(out)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn base64_goes_and_comes_back() {
        for (raw, text) in [("", ""), ("f", "Zg=="), ("fo", "Zm8="), ("foo", "Zm9v"), ("foob", "Zm9vYg==")] {
            assert_eq!(encode(raw.as_bytes()), text);
            assert_eq!(decode(text).unwrap(), raw.as_bytes());
        }
        assert!(decode("a!").is_none());
    }

    #[test]
    fn a_bundle_never_writes_outside_the_workspace() {
        for bad in ["../x", "/etc/x", "C:/x", "a\\b", "docs/x/../y", "proposals/y.json"] {
            assert!(path_problem("x", bad).is_some(), "{bad}");
        }
        assert!(path_problem("x", "docs/x/a/I1/before/a.png").is_none() && path_problem("x", "docs/P-x/F-a/I-01/before/a.png").is_none());
    }
}
