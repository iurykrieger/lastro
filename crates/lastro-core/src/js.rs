//! JSON as the workspace's files and hashes have it. Everything Lastro keeps was first written by JavaScript, so
//! numbers, order and comparisons follow it: a file written here and one written before are the same bytes.

pub use serde_json::{json, Map, Value as J};
use sha2::{Digest, Sha256};
use std::cmp::Ordering;

static NULL: J = J::Null;

/// Reads fields the way the pipeline needs them: what is absent, null or of another type reads as empty.
pub trait Get {
    /// The field, or null.
    fn at(&self, k: &str) -> &J;
    fn s(&self, k: &str) -> &str;
    fn list(&self, k: &str) -> &[J];
    /// Present and not null.
    fn has(&self, k: &str) -> bool;
    /// Present, not null, not empty and not false.
    fn filled(&self, k: &str) -> bool;
    /// The texts of a list.
    fn strs(&self, k: &str) -> Vec<String>;
    fn keys(&self) -> Vec<String>;
    fn sorted_keys(&self) -> Vec<String>;
}

impl Get for J {
    fn at(&self, k: &str) -> &J {
        self.get(k).unwrap_or(&NULL)
    }
    fn s(&self, k: &str) -> &str {
        self.at(k).as_str().unwrap_or("")
    }
    fn list(&self, k: &str) -> &[J] {
        self.at(k).as_array().map(Vec::as_slice).unwrap_or(&[])
    }
    fn has(&self, k: &str) -> bool {
        !self.at(k).is_null()
    }
    fn filled(&self, k: &str) -> bool {
        match self.at(k) {
            J::Null | J::Bool(false) => false,
            J::String(s) => !s.is_empty(),
            J::Array(l) => !l.is_empty(),
            J::Object(o) => !o.is_empty(),
            J::Number(n) => n.as_f64() != Some(0.0),
            J::Bool(true) => true,
        }
    }
    fn strs(&self, k: &str) -> Vec<String> {
        self.list(k).iter().filter_map(|x| x.as_str().map(String::from)).collect()
    }
    fn keys(&self) -> Vec<String> {
        self.as_object().map(|o| o.keys().cloned().collect()).unwrap_or_default()
    }
    fn sorted_keys(&self) -> Vec<String> {
        let mut k = self.keys();
        k.sort();
        k
    }
}

/// Writes fields in place, keeping the order the object has.
pub trait Set {
    fn put(&mut self, k: &str, v: impl Into<J>);
    fn drop_key(&mut self, k: &str);
    /// The field as a list, created empty when it is not one.
    fn list_mut(&mut self, k: &str) -> &mut Vec<J>;
    fn with(self, k: &str, v: impl Into<J>) -> J;
    fn with_if(self, cond: bool, k: &str, v: impl Into<J>) -> J;
}

impl Set for J {
    fn put(&mut self, k: &str, v: impl Into<J>) {
        self[k] = v.into();
    }
    fn drop_key(&mut self, k: &str) {
        if let Some(o) = self.as_object_mut() {
            o.shift_remove(k);
        }
    }
    fn list_mut(&mut self, k: &str) -> &mut Vec<J> {
        if !self[k].is_array() {
            self[k] = J::Array(vec![]);
        }
        self[k].as_array_mut().expect("a list")
    }
    fn with(mut self, k: &str, v: impl Into<J>) -> J {
        self.put(k, v);
        self
    }
    fn with_if(self, cond: bool, k: &str, v: impl Into<J>) -> J {
        if cond { self.with(k, v) } else { self }
    }
}

/// A number as JavaScript prints it.
pub fn number(n: f64) -> String {
    if n == 0.0 {
        return "0".into();
    }
    if n.abs() < 1e21 && n.abs() >= 1e-6 {
        return n.to_string();
    }
    let text = format!("{n:e}");
    match text.split_once("e-") {
        Some(_) => text,
        None => text.replace('e', "e+"),
    }
}

fn write(v: &J, out: &mut String, indent: Option<usize>, sorted: bool) {
    let line = |out: &mut String, n: usize| {
        out.push('\n');
        out.extend(std::iter::repeat_n("  ", n));
    };
    match v {
        J::Number(n) if n.is_f64() => out.push_str(&number(n.as_f64().unwrap_or(0.0))),
        J::Array(l) if !l.is_empty() => {
            out.push('[');
            for (i, x) in l.iter().enumerate() {
                if i > 0 {
                    out.push(',');
                }
                if let Some(n) = indent {
                    line(out, n + 1);
                }
                write(x, out, indent.map(|n| n + 1), sorted);
            }
            if let Some(n) = indent {
                line(out, n);
            }
            out.push(']');
        }
        J::Object(o) if !o.is_empty() => {
            let mut fields: Vec<(&String, &J)> = o.iter().collect();
            if sorted {
                fields.sort_by(|a, b| a.0.cmp(b.0));
            }
            out.push('{');
            for (i, (k, x)) in fields.into_iter().enumerate() {
                if i > 0 {
                    out.push(',');
                }
                if let Some(n) = indent {
                    line(out, n + 1);
                }
                out.push_str(&quote(k));
                out.push_str(if indent.is_some() { ": " } else { ":" });
                write(x, out, indent.map(|n| n + 1), sorted);
            }
            if let Some(n) = indent {
                line(out, n);
            }
            out.push('}');
        }
        v => out.push_str(&v.to_string()),
    }
}

pub fn quote(s: &str) -> String {
    J::from(s).to_string()
}

/// Canonical JSON: sorted keys, no spaces. What every hash is taken over.
pub fn canonical(v: &J) -> String {
    let mut out = String::new();
    write(v, &mut out, None, true);
    out
}

/// One line, keys in the order they have.
pub fn compact(v: &J) -> String {
    let mut out = String::new();
    write(v, &mut out, None, false);
    out
}

/// Two spaces, keys in the order they have: how every file is written (without its last line break).
pub fn pretty(v: &J) -> String {
    let mut out = String::new();
    write(v, &mut out, Some(0), false);
    out
}

pub fn sha256_hex(bytes: impl AsRef<[u8]>) -> String {
    Sha256::digest(bytes).iter().map(|b| format!("{b:02x}")).collect()
}

/// `sha256:` and the hash of the canonical JSON.
pub fn hash_of(v: &J) -> String {
    format!("sha256:{}", sha256_hex(canonical(v)))
}

/// The order `localeCompare` gives to names and paths: punctuation, digits, letters whatever their case, and lower case
/// first between two names that differ only in it.
pub fn locale_cmp(a: &str, b: &str) -> Ordering {
    const MARKS: &str = "_-,;:!?.'\"()[]{}@*/\\&#%`^+<=>|~$";
    let key = |s: &str| -> Vec<(u8, u32)> {
        s.chars()
            .flat_map(char::to_lowercase)
            .map(|c| match MARKS.find(c) {
                Some(i) => (1, i as u32),
                None if c.is_whitespace() => (0, c as u32),
                None if c.is_numeric() => (2, c as u32),
                None => (3, c as u32),
            })
            .collect()
    };
    key(a).cmp(&key(b)).then_with(|| b.cmp(a))
}

/// The words of a text in lower case: runs of letters and digits.
pub fn words(s: &str) -> Vec<String> {
    s.to_lowercase().split(|c: char| !c.is_alphanumeric()).filter(|w| !w.is_empty()).map(String::from).collect()
}

/// The text with every run of spaces as one, and none at the ends.
pub fn flat(s: &str) -> String {
    s.split(js_space).filter(|w| !w.is_empty()).collect::<Vec<_>>().join(" ")
}

/// What JavaScript's `\s` and `trim` take for a space.
pub fn js_space(c: char) -> bool {
    c == '\u{feff}' || (c.is_whitespace() && c != '\u{85}')
}

pub fn trim(s: &str) -> &str {
    s.trim_matches(js_space)
}

/// A length or a position as JavaScript counts them.
pub fn utf16_len(s: &str) -> usize {
    s.encode_utf16().count()
}

/// The first `n` UTF-16 units, without cutting a character in half.
pub fn slice16(s: &str, n: usize) -> &str {
    let mut seen = 0;
    for (i, c) in s.char_indices() {
        seen += c.len_utf16();
        if seen > n {
            return &s[..i];
        }
    }
    s
}

/// `a-z0-9` words joined by single hyphens.
pub fn is_slug(s: &str) -> bool {
    !s.is_empty() && s.split('-').all(|w| !w.is_empty() && w.bytes().all(|b| b.is_ascii_lowercase() || b.is_ascii_digit()))
}

/// The list without repeats, in its order.
pub fn unique<T: PartialEq + Clone>(l: impl IntoIterator<Item = T>) -> Vec<T> {
    let mut out: Vec<T> = vec![];
    for x in l {
        if !out.contains(&x) {
            out.push(x);
        }
    }
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn writes_what_javascript_writes() {
        let v: J = serde_json::from_str(r#"{"b":[1.0,2.50,1e21,1e-7,-0.0],"a":{"z":"é\u0001\"","y":[]},"c":{}}"#).unwrap();
        assert_eq!(canonical(&v), r#"{"a":{"y":[],"z":"é\u0001\""},"b":[1,2.5,1e+21,1e-7,0],"c":{}}"#);
        assert_eq!(pretty(&v), "{\n  \"b\": [\n    1,\n    2.5,\n    1e+21,\n    1e-7,\n    0\n  ],\n  \"a\": {\n    \"z\": \"é\\u0001\\\"\",\n    \"y\": []\n  },\n  \"c\": {}\n}");
        assert_eq!(hash_of(&json!({})), "sha256:44136fa355b3678a1146ad16f7e8649e94fb4fc21fe77e8310c060f61caaff8a");
    }

    #[test]
    fn orders_paths_as_javascript_does() {
        let mut l = vec!["src/b.ts", "README.md", "src/B.ts", "src-x/a", "src/a_b", "src/a-b", "src/ab", "src/a1", "package.json"];
        l.sort_by(|a, b| locale_cmp(a, b));
        assert_eq!(l, ["package.json", "README.md", "src-x/a", "src/a_b", "src/a-b", "src/a1", "src/ab", "src/b.ts", "src/B.ts"]);
    }
}
