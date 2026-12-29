//! `.lastro.yaml`: only what a person decides; every key is optional and an empty file means the defaults.
//!
//! Lastro reads plain YAML: block mappings and sequences, scalars, comments and empty or one-line `[a, b]` lists.
//! Anchors, aliases, tags, block scalars and multi-document files stop the command like invalid YAML does. Writing a key
//! edits only its line, so comments and the rest of the file stay as they are.

use crate::js::{js_space, json, number, quote, trim, Get, Map, J};
use crate::pipeline::{language, Fail};

pub const FILE: &str = ".lastro.yaml";
pub const ENFORCEMENT: [&str; 3] = ["required", "warn", "none"];
pub const JOBS_ACCEPTS: &str = "a whole number of 1 or more";

struct Line {
    n: usize,
    indent: usize,
    text: String,
}

fn bad<T>(n: usize, why: &str) -> Fail<T> {
    Err(format!("{FILE} is not valid YAML (line {n}): {why}"))
}

/// The places of a text outside quotes, with the byte there.
fn plain_bytes(s: &str) -> impl Iterator<Item = (usize, u8)> + '_ {
    let (b, mut i, mut q) = (s.as_bytes(), 0, 0u8);
    std::iter::from_fn(move || {
        while i < b.len() {
            let (at, c) = (i, b[i]);
            i += 1;
            if q != 0 {
                if c == b'\\' && q == b'"' {
                    i += 1;
                } else if c == q {
                    q = 0;
                }
            } else if c == b'"' || c == b'\'' {
                q = c;
            } else {
                return Some((at, c));
            }
        }
        None
    })
}

/// The text before a comment: `#` at the start or after a space, outside quotes.
fn uncommented(s: &str) -> &str {
    let at = plain_bytes(s).find(|&(i, c)| c == b'#' && (i == 0 || matches!(s.as_bytes()[i - 1], b' ' | b'\t')));
    at.map_or(s, |(i, _)| &s[..i])
}

fn digits(s: &str) -> bool {
    !s.is_empty() && s.bytes().all(|b| b.is_ascii_digit())
}

fn scalar(raw: &str, n: usize) -> Fail<J> {
    let s = trim(raw);
    let closed = |q: char| s.len() >= 2 && s.ends_with(q);
    Ok(match s {
        "" | "~" | "null" => J::Null,
        "{}" => json!({}),
        "true" => true.into(),
        "false" => false.into(),
        _ if s.starts_with('"') => {
            if !closed('"') {
                return bad(n, "unterminated string");
            }
            match serde_json::from_str::<String>(s) {
                Ok(t) => t.into(),
                Err(_) => return bad(n, "bad escape in a double-quoted string"),
            }
        }
        _ if s.starts_with('\'') => {
            if !closed('\'') {
                return bad(n, "unterminated string");
            }
            s[1..s.len() - 1].replace("''", "'").into()
        }
        _ if s.starts_with('[') => {
            if !s.ends_with(']') {
                return bad(n, "unterminated list");
            }
            let inner = trim(&s[1..s.len() - 1]);
            if inner.is_empty() { json!([]) } else { items(inner, n)?.into_iter().map(|x| scalar(x, n)).collect::<Fail<Vec<J>>>()?.into() }
        }
        _ if s.starts_with(['&', '*', '!', '|', '>', '{']) || s == "---" || s == "..." => {
            return bad(n, "Lastro reads plain YAML, without anchors, aliases, tags, block scalars or flow mappings")
        }
        _ => {
            let t = s.strip_prefix('-').unwrap_or(s);
            let decimal = t.split_once('.').is_some_and(|(a, b)| digits(a) && digits(b));
            match s.parse::<i64>() {
                Ok(i) if digits(t) => i.into(),
                _ if digits(t) || decimal => s.parse::<f64>().map_or(J::Null, J::from),
                _ => s.into(),
            }
        }
    })
}

/// `a, "b, c", d` cut at its commas.
fn items(s: &str, n: usize) -> Fail<Vec<&str>> {
    let (mut out, mut start) = (vec![], 0);
    for (i, c) in plain_bytes(s) {
        match c {
            b'[' | b'{' => return bad(n, "nested lists are not supported"),
            b',' => {
                out.push(&s[start..i]);
                start = i + 1;
            }
            _ => {}
        }
    }
    out.push(&s[start..]);
    Ok(out)
}

/// `key: rest`, or None when the line is not an entry of a mapping.
fn entry(text: &str, n: usize) -> Fail<Option<(String, String)>> {
    let (key, rest) = match text.chars().next() {
        Some(q @ ('"' | '\'')) => {
            let Some(end) = text[1..].find(q) else { return bad(n, "unterminated key") };
            let Some(rest) = text[end + 2..].strip_prefix(':') else { return Ok(None) };
            (&text[1..=end], rest)
        }
        _ => match text.split_once(':') {
            Some((k, rest)) if !k.is_empty() && !k.contains('#') => (trim(k), rest),
            _ => return Ok(None),
        },
    };
    if !rest.is_empty() && !rest.starts_with(js_space) {
        return Ok(None);
    }
    Ok(Some((key.into(), trim(rest).into())))
}

fn is_item(l: &Line) -> bool {
    l.text == "-" || l.text.starts_with("- ")
}

struct Reader {
    lines: Vec<Line>,
    i: usize,
}

impl Reader {
    fn deeper(&self, indent: usize) -> Option<usize> {
        self.lines.get(self.i).map(|l| l.indent).filter(|&x| x > indent)
    }

    fn no_deeper(&self, indent: usize) -> Fail<()> {
        if self.deeper(indent).is_some() { bad(self.lines[self.i].n, "bad indentation") } else { Ok(()) }
    }

    fn block(&mut self, indent: usize) -> Fail<J> {
        if is_item(&self.lines[self.i]) {
            let mut list = vec![];
            while self.lines.get(self.i).is_some_and(|l| l.indent == indent && is_item(l)) {
                let l = &self.lines[self.i];
                let (n, item) = (l.n, trim(&l.text[1..]).to_string());
                self.i += 1;
                list.push(if item.is_empty() {
                    match self.deeper(indent) {
                        Some(d) => self.block(d)?,
                        None => J::Null,
                    }
                } else if entry(&item, n)?.is_some() {
                    // `- key: value` starts a mapping whose other keys line up after the dash.
                    self.i -= 1;
                    self.lines[self.i] = Line { n, indent: indent + 2, text: item };
                    self.block(indent + 2)?
                } else {
                    scalar(&item, n)?
                });
            }
            self.no_deeper(indent)?;
            return Ok(list.into());
        }
        let mut map = Map::new();
        while self.lines.get(self.i).is_some_and(|l| l.indent == indent) {
            let l = &self.lines[self.i];
            let n = l.n;
            let Some((key, rest)) = entry(&l.text, n)? else { return bad(n, if l.text.starts_with("- ") { "a list item where a key was expected" } else { "expected `key: value`" }) };
            if map.contains_key(&key) {
                return bad(n, &format!("duplicate key {key}"));
            }
            self.i += 1;
            let v = if !rest.is_empty() {
                scalar(&rest, n)?
            } else if let Some(d) = self.deeper(indent) {
                self.block(d)?
            } else if self.lines.get(self.i).is_some_and(|l| l.indent == indent && is_item(l)) {
                self.block(indent)?
            } else {
                J::Null
            };
            map.insert(key, v);
        }
        self.no_deeper(indent)?;
        Ok(map.into())
    }
}

/// The YAML Lastro reads. An empty file, or only comments, is an empty mapping.
pub fn parse(text: &str) -> Fail<J> {
    let mut lines: Vec<Line> = vec![];
    for (i, raw) in text.strip_prefix('\u{feff}').unwrap_or(text).split('\n').enumerate() {
        let body = uncommented(raw).trim_end_matches(js_space);
        let inside = trim(body);
        if inside.is_empty() || (inside == "---" && lines.is_empty()) {
            continue;
        }
        let rest = body.trim_start_matches([' ', '\t']);
        let indent = body.len() - rest.len();
        if body[..indent].contains('\t') {
            return bad(i + 1, "tabs are not allowed in indentation");
        }
        lines.push(Line { n: i + 1, indent, text: rest.into() });
    }
    if lines.is_empty() {
        return Ok(json!({}));
    }
    let first = lines[0].indent;
    let mut r = Reader { lines, i: 0 };
    let root = r.block(first)?;
    if r.i < r.lines.len() { bad(r.lines[r.i].n, "bad indentation") } else { Ok(root) }
}

// Validating --------------------------------------------------------------------------------------------------------

fn kind(v: &J) -> String {
    match v {
        J::Null => "nothing".into(),
        J::Array(_) => "a list".into(),
        J::Object(_) => "a mapping".into(),
        J::String(s) => format!("\"{s}\""),
        J::Number(n) => n.as_f64().map_or_else(|| n.to_string(), number),
        J::Bool(b) => b.to_string(),
    }
}

fn invalid<T>(key: &str, accepts: &str, v: &J) -> Fail<T> {
    Err(format!("{FILE}: {key} accepts {accepts}, not {}", kind(v)))
}

/// A section's known keys that are set, with each other key noted.
fn section<'a>(key: &str, v: &'a J, known: &[&str], unknown: &mut Vec<String>) -> Fail<Vec<(&'a str, &'a J)>> {
    let Some(map) = v.as_object() else { return invalid(key, &format!("a mapping of {}", known.join(", ")), v) };
    unknown.extend(map.keys().filter(|k| !known.contains(&k.as_str())).map(|k| format!("{key}.{k}")));
    Ok(map.iter().filter(|(k, v)| known.contains(&k.as_str()) && !v.is_null()).map(|(k, v)| (k.as_str(), v)).collect())
}

fn check(key: &str, v: &J) -> Fail<J> {
    let ok = |yes: bool, accepts: &str| if yes { Ok(v.clone()) } else { invalid(key, accepts, v) };
    match key {
        "docs" | "demonstrations.guides" | "plugin.cli" | "plugin.dir" | "plugin.build" | "plugin.prove" | "plugin.browser" => ok(v.as_str().is_some_and(|s| !s.is_empty()), "a text"),
        "review.submitterCanApprove" | "plugin.enabled" | "plugin.ui" => ok(v.is_boolean(), "true or false"),
        "review.approvals" | "plugin.maxIterations" => ok(v.as_f64().is_some_and(|n| n.fract() == 0.0), "a whole number"),
        "proofs.enforcement" => ok(v.as_str().is_some_and(|s| ENFORCEMENT.contains(&s)), &ENFORCEMENT.join(", ")),
        "proofs.jobs" => ok(v.as_i64().is_some_and(|n| (1..1 << 53).contains(&n)), JOBS_ACCEPTS),
        "plugin.allow" => ok(v.as_array().is_some_and(|l| l.iter().all(J::is_string)), "a list of paths"),
        _ => unreachable!("{key} is not a key of a section"),
    }
}

/// The configuration as read and validated, without defaults, and one warning for each unknown key. A value that a known
/// key does not accept is an error naming the key and what it accepts, never replaced by the default.
pub fn read(text: &str) -> Fail<(J, Vec<String>)> {
    let doc = parse(text)?;
    let doc = match &doc {
        J::Null => return Ok((json!({}), vec![])),
        J::Object(o) => o,
        v => return Err(format!("{FILE}: the file must be a mapping of keys, not {}", kind(v))),
    };
    let (mut c, mut unknown) = (Map::new(), vec![]);
    for (key, v) in doc {
        let sections: &[&str] = match key.as_str() {
            "review" => &["approvals", "submitterCanApprove"],
            "proofs" => &["enforcement", "jobs"],
            "demonstrations" => &["guides"],
            "plugin" => &["enabled", "cli", "dir", "build", "prove", "allow", "maxIterations", "ui", "browser"],
            "language" | "docs" | "drivers" => &[],
            _ => {
                unknown.push(key.clone());
                continue;
            }
        };
        let v = match key.as_str() {
            _ if v.is_null() => continue,
            "language" => match v.as_str() {
                Some(tag) if language::is_tag(tag) => language::normalize(tag).into(),
                _ => return invalid("language", "a BCP 47 tag, such as en-US or pt-BR", v),
            },
            "docs" => check("docs", v)?,
            "drivers" if v.is_object() => v.clone(),
            "drivers" => return invalid("drivers", "a mapping of surface kinds", v),
            _ => {
                let mut out = Map::new();
                for (k, v) in section(key, v, sections, &mut unknown)? {
                    out.insert(k.into(), check(&format!("{key}.{k}"), v)?);
                }
                if key == "demonstrations" && out.is_empty() {
                    continue;
                }
                out.into()
            }
        };
        c.insert(key.clone(), v);
    }
    Ok((c.into(), unknown.iter().map(|k| format!("unknown key {k} in {FILE}: ignored")).collect()))
}

// Writing -----------------------------------------------------------------------------------------------------------

/// A value as YAML writes it: plain when it reads back the same, else in double quotes.
fn written(v: &J) -> String {
    let Some(s) = v.as_str() else { return kind(v) };
    let odd = s.starts_with(|c: char| js_space(c) || "\"'[]{}&*!|>%@`#,?:-".contains(c)) || s.ends_with(|c: char| js_space(c) || c == ':') || s.chars().zip(s.chars().skip(1)).any(|(a, b)| (a == ':' || a == '#') && js_space(b));
    if !s.is_empty() && !odd && scalar(s, 0).is_ok_and(|x| x == *v) { s.into() } else { quote(s) }
}

/// The file with one key (`language`, `review.approvals`) set and everything else kept: other lines, comments, blank
/// lines and the comment after the value. A missing key goes to the end of its section, or of the file.
pub fn set(text: &str, path: &str, value: &J) -> Fail<String> {
    let eol = if text.contains("\r\n") { "\r\n" } else { "\n" };
    let mut lines: Vec<String> = text.split('\n').map(|l| l.strip_suffix('\r').unwrap_or(l).into()).collect();
    if lines.last().is_some_and(String::is_empty) {
        lines.pop();
    }
    let v = written(value);
    // (indentation, key and the rest of the entry); None for a blank line.
    type At = Option<(usize, Option<(String, String)>)>;
    let at = |i: usize, l: &str| -> Fail<At> {
        let body = uncommented(l);
        if trim(body).is_empty() { Ok(None) } else { Ok(Some((body.len() - body.trim_start_matches(' ').len(), entry(trim(body), i + 1)?))) }
    };
    let put = |l: &mut String, indent: usize, key: &str| {
        let comment = l[uncommented(l).trim_end_matches(js_space).len()..].to_string();
        *l = format!("{}{key}: {v}{comment}", " ".repeat(indent));
    };
    let done = |lines: Vec<String>| Ok(lines.join(eol) + eol);
    let (top, sub) = path.split_once('.').map_or((path, None), |(a, b)| (a, Some(b)));
    for i in 0..lines.len() {
        let Some((0, Some((key, rest)))) = at(i, &lines[i])? else { continue };
        if key != top {
            continue;
        }
        let Some(sub) = sub else {
            put(&mut lines[i], 0, top);
            return done(lines);
        };
        let (mut last, mut child) = (i, 2);
        for j in i + 1..lines.len() {
            let Some((indent, e)) = at(j, &lines[j])? else { continue };
            if indent == 0 {
                break;
            }
            (last, child) = (j, indent);
            if e.is_some_and(|e| e.0 == sub) {
                put(&mut lines[j], indent, sub);
                return done(lines);
            }
        }
        if !rest.is_empty() {
            lines[i] = format!("{top}:"); // `review: {}` or a scalar becomes a section
        }
        lines.insert(last + 1, format!("{}{sub}: {v}", " ".repeat(child)));
        return done(lines);
    }
    match sub {
        Some(sub) => lines.extend([format!("{top}:"), format!("  {sub}: {v}")]),
        None => lines.push(format!("{top}: {v}")),
    }
    done(lines)
}

/// What `lastro init` writes in a new project.
pub fn initial(language: &str, approvals: u64, submitter_can_approve: bool) -> String {
    format!(
        "# Lastro's configuration for this project: only what people decide. Every key is optional.\n\
         # https://github.com/iurykrieger/lastro: language, review, proofs, docs, demonstrations, drivers, plugin\n\
         language: {}\n\nreview:\n  approvals: {approvals}\n  submitterCanApprove: {submitter_can_approve}\n\n\
         proofs:\n  enforcement: required # required | warn | none\n",
        written(&language.into())
    )
}

/// A key of the configuration, or null.
pub fn at<'a>(c: &'a J, path: &str) -> &'a J {
    path.split('.').fold(c, |v, k| v.at(k))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn reads_plain_yaml_and_names_what_it_does_not_take() {
        let (c, w) = read("# c\nlanguage: pt-br # x\nreview: {}\nodd: 1\nplugin:\n  allow: [a, \"b, c\"]\n  what: 1\ndrivers:\n  api:\n    baseUrl: 'http://x'\n    l:\n    - a: 1\n      b: 2.5\n    -\n").unwrap();
        assert_eq!(c, json!({ "language": "pt-BR", "review": {}, "plugin": { "allow": ["a", "b, c"] }, "drivers": { "api": { "baseUrl": "http://x", "l": [{ "a": 1, "b": 2.5 }, null] } } }));
        assert_eq!(w, ["unknown key odd in .lastro.yaml: ignored", "unknown key plugin.what in .lastro.yaml: ignored"]);
        for (t, e) in [
            ("a: &x 1", ".lastro.yaml is not valid YAML (line 1): Lastro reads plain YAML, without anchors, aliases, tags, block scalars or flow mappings"),
            ("proofs:\n  jobs: 0", ".lastro.yaml: proofs.jobs accepts a whole number of 1 or more, not 0"),
            ("a: 1\n  b: 2", ".lastro.yaml is not valid YAML (line 2): bad indentation"),
            ("- 1", ".lastro.yaml: the file must be a mapping of keys, not a list"),
        ] {
            assert_eq!(read(t).unwrap_err(), e);
        }
    }

    #[test]
    fn setting_a_key_keeps_the_rest_of_the_file() {
        let text = "# top\r\nlanguage: en-US # ours\r\n\r\nreview:\r\n  approvals: 1\r\n# end\r\n";
        let text = set(text, "language", &"pt-BR".into()).unwrap();
        let text = set(&text, "review.submitterCanApprove", &false.into()).unwrap();
        assert_eq!(set(&text, "proofs.enforcement", &"warn".into()).unwrap(), "# top\r\nlanguage: pt-BR # ours\r\n\r\nreview:\r\n  approvals: 1\r\n  submitterCanApprove: false\r\n# end\r\nproofs:\r\n  enforcement: warn\r\n");
        assert_eq!(set("", "docs", &"a: b".into()).unwrap(), "docs: \"a: b\"\n");
        assert_eq!(read(&initial("en-US", 2, false)).unwrap().0, json!({ "language": "en-US", "review": { "approvals": 2, "submitterCanApprove": false }, "proofs": { "enforcement": "required" } }));
    }
}
