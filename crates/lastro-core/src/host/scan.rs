//! The repository digest: what `lastro bootstrap` reads before the survey step, with no AI.
//!
//! Every tracked file with its role, language, line count and exported names; every test found by name; the newest
//! commits; the manifests; and the areas a large repository can be bootstrapped one at a time. It is the same for a given
//! checkout and options, and its hash binds the survey's answer to it.

use super::{git, names};
use crate::js::{locale_cmp, slice16, trim, unique, utf16_len, Get, J};
use crate::js::{json, Set};
use crate::pipeline::{survey::digest_hash, Fail};
use regex::Regex;
use std::path::Path;
use std::sync::OnceLock;

#[derive(Default)]
pub struct Options {
    /// Only these folders or files.
    pub scope: Vec<String>,
    /// Newest commits to read; 0 skips the history.
    pub max_commits: Option<usize>,
    /// Only commits after this date.
    pub since: Option<String>,
    pub max_files: Option<usize>,
}

const MAX_READ: usize = 512 * 1024;
const SKIP: [&str; 15] = [".git", ".lastro", "node_modules", "dist", "build", "out", "target", "bin", "obj", "vendor", ".venv", "venv", "__pycache__", ".next", "coverage"];

#[rustfmt::skip]
fn language(ext: &str) -> Option<&'static str> {
    Some(match ext {
        "ts" | "tsx" | "mts" | "cts" => "typescript", "js" | "jsx" | "mjs" | "cjs" => "javascript",
        "go" => "go", "rs" => "rust", "cs" => "csharp", "fs" => "fsharp", "py" => "python", "java" => "java", "kt" => "kotlin",
        "rb" => "ruby", "php" => "php", "swift" => "swift", "c" | "h" => "c", "cc" | "cpp" | "hpp" => "cpp", "scala" => "scala",
        "ex" | "exs" => "elixir", "sql" => "sql", "sh" => "shell", "vue" => "vue", "svelte" => "svelte",
        _ => return None,
    })
}

struct Patterns {
    test_path: Regex,
    test_name: Regex,
    doc: Regex,
    config: Regex,
    readme: Regex,
    trailer: Regex,
    /// (language, exported names, tests).
    code: Vec<(&'static str, Vec<Regex>, Vec<Regex>)>,
}

fn re(s: &str) -> Regex {
    // JavaScript's \w and \b are ASCII.
    Regex::new(&s.replace(r"\w", "[A-Za-z0-9_]").replace(r"\b", r"(?-u:\b)").replace("[[A-Za-z0-9_]", "[A-Za-z0-9_")).expect("a pattern")
}

fn patterns() -> &'static Patterns {
    static ALL: OnceLock<Patterns> = OnceLock::new();
    ALL.get_or_init(|| {
        let of = |l: &[&str]| l.iter().map(|s| re(s)).collect::<Vec<_>>();
        let js_tests = [r#"\b(?:it|test)(?:\.only|\.skip)?\s*\(\s*(?:"([^"\n\r]{1,200})"|'([^'\n\r]{1,200})'|`([^`\n\r]{1,200})`)"#];
        Patterns {
            test_path: re(r"(?i)(^|/)(test|tests|__tests__|spec|specs|e2e|testdata)/"),
            test_name: re(r"\.(test|spec)\.[cm]?[jt]sx?$|_test\.(go|py)$|^test_.*\.py$|Tests?\.cs$"),
            doc: re(r"(?i)^(readme|changelog|contributing|license)"),
            config: re(r"(?i)^(dockerfile|makefile|\.[a-z]+rc)$"),
            readme: re(r"(?i)(^|/)readme(\.\w+)?$"),
            trailer: re(r"(?i)^(co-authored-by|signed-off-by|claude-session):"),
            code: vec![
                ("typescript", of(&[r"(?m)^export\s+(?:default\s+)?(?:declare\s+)?(?:async\s+)?(?:function\*?|class|const|let|var|interface|type|enum|abstract\s+class)\s+([A-Za-z_$][\w$]*)"]), of(&js_tests)),
                ("javascript", of(&[r"(?m)^export\s+(?:default\s+)?(?:async\s+)?(?:function\*?|class|const|let|var)\s+([A-Za-z_$][\w$]*)", r"(?m)^module\.exports\.([A-Za-z_$][\w$]*)\s*="]), of(&js_tests)),
                ("go", of(&[r"(?m)^func\s+(?:\([^)]*\)\s*)?([A-Z]\w*)", r"(?m)^type\s+([A-Z]\w*)"]), of(&[r"(?m)^func\s+(Test\w+)\s*\("])),
                ("rust", of(&[r"(?m)^\s*pub\s+(?:async\s+)?(?:fn|struct|enum|trait|type)\s+(\w+)"]), of(&[r"#\[(?:tokio::)?test\]\s*(?:#\[[^\]]*\]\s*)*(?:async\s+)?fn\s+(\w+)"])),
                (
                    "csharp",
                    of(&[r"(?m)^\s*public\s+(?:static\s+|sealed\s+|abstract\s+|partial\s+|readonly\s+)*(?:class|record|interface|enum|struct)\s+(\w+)", r"(?m)^\s*public\s+(?:static\s+|async\s+|override\s+|virtual\s+)*[\w<>\[\],.? ]+\s+(\w+)\s*\("]),
                    of(&[r"\[(?:Fact|Theory|Test|TestMethod|TestCase)[^\]]*\]\s*(?:\[[^\]]*\]\s*)*public\s+(?:async\s+)?[\w<>]+\s+(\w+)\s*\("]),
                ),
                ("python", of(&[r"(?m)^def\s+([A-Za-z]\w*)", r"(?m)^class\s+([A-Za-z]\w*)"]), of(&[r"(?m)^\s*(?:async\s+)?def\s+(test_\w+)"])),
                ("java", of(&[r"(?m)^\s*public\s+(?:final\s+|abstract\s+)*(?:class|interface|enum|record)\s+(\w+)"]), of(&[r"@Test\s*(?:@\w+(?:\([^)]*\))?\s*)*(?:public\s+)?void\s+(\w+)\s*\("])),
                ("kotlin", of(&[r"(?m)^\s*(?:data\s+|sealed\s+|open\s+)?(?:class|interface|object|fun)\s+(\w+)"]), of(&[r"@Test\s*fun\s+`?([^`(]+)`?\s*\("])),
            ],
        }
    })
}

fn base(path: &str) -> &str {
    path.rsplit('/').next().unwrap_or(path)
}

fn ext(path: &str) -> String {
    path.rsplit_once('.').map(|x| x.1.to_lowercase()).unwrap_or_default()
}

fn role(path: &str) -> &'static str {
    let (p, e, b) = (patterns(), ext(path), base(path));
    let code = language(&e).is_some();
    if p.test_path.is_match(path) || p.test_name.is_match(b) {
        return if code { "test" } else { "other" };
    }
    if code {
        "source"
    } else if ["md", "mdx", "rst", "txt", "adoc"].contains(&e.as_str()) || p.doc.is_match(b) {
        "doc"
    } else if ["json", "yaml", "yml", "toml", "ini", "lock", "xml", "csproj", "sln", "props", "mod", "sum", "cfg", "env"].contains(&e.as_str()) || p.config.is_match(b) {
        "config"
    } else {
        "other"
    }
}

/// What each pattern names in a text: its last group.
fn found(text: &str, patterns: &[Regex]) -> Vec<String> {
    let name = |c: regex::Captures| c.iter().skip(1).flatten().last().map(|m| trim(m.as_str()).to_string());
    unique(patterns.iter().flat_map(|r| r.captures_iter(text).filter_map(name).collect::<Vec<_>>()))
}

fn walk(root: &Path, dir: &str, out: &mut Vec<String>) {
    for name in names(&root.join(dir)) {
        let rel = if dir.is_empty() { name.clone() } else { format!("{dir}/{name}") };
        let p = root.join(&rel);
        if p.is_file() {
            out.push(rel);
        } else if p.is_dir() && !SKIP.contains(&name.as_str()) && !name.starts_with('.') {
            walk(root, &rel, out);
        }
    }
}

fn in_scope(scope: &[String], path: &str) -> bool {
    scope.is_empty() || scope.iter().any(|s| path == s || path.strip_prefix(s.as_str()).is_some_and(|r| r.starts_with('/')))
}

fn one(text: &str, pattern: &str) -> Option<String> {
    re(pattern).captures(text).map(|c| c[1].to_string())
}

fn manifest(path: &str, text: &str) -> Option<J> {
    let b = base(path);
    let make = |kind: &str, name: Option<String>, entries: Vec<String>, scripts: Vec<String>| json!({ "path": path, "kind": kind }).with_if(name.is_some(), "name", name).with("entries", entries).with("scripts", scripts);
    let bins = |pattern: &str, text: &str| re(pattern).captures_iter(text).map(|c| format!("bin:{}", &c[1])).collect::<Vec<_>>();
    Some(match b {
        "package.json" => {
            let Ok(j) = serde_json::from_str::<J>(text) else { return Some(make("unknown", None, vec![], vec![])) };
            let name = j.filled("name").then(|| j.s("name").to_string());
            let bin = match j.at("bin").as_str() {
                Some(s) => vec![name.clone().unwrap_or(s.into())],
                None => j.at("bin").keys(),
            };
            let main = j.filled("main").then(|| j.s("main").to_string());
            make("npm", name, main.into_iter().chain(bin.iter().map(|b| format!("bin:{b}"))).collect(), j.at("scripts").sorted_keys())
        }
        "go.mod" => make("go", Some(one(text, r"(?m)^module\s+(\S+)").unwrap_or_default()), vec![], vec![]),
        "Cargo.toml" => make("cargo", one(text, r#"\[package\][^\[]*?name\s*=\s*"([^"]+)""#), bins(r#"\[\[bin\]\][^\[]*?name\s*=\s*"([^"]+)""#, text), vec![]),
        "pyproject.toml" => {
            let scripts = one(text, r"\[project\.scripts\]([^\[]*)").unwrap_or_default();
            make("python", Some(one(text, r#"(?m)^name\s*=\s*"([^"]+)""#).unwrap_or_default()), bins(r"(?m)^\s*([\w.-]+)\s*=", &scripts), vec![])
        }
        _ if b.ends_with(".csproj") => {
            let exe = re(r"(?i)<OutputType>\s*Exe\s*</OutputType>").is_match(text).then(|| "exe".to_string());
            let tool = one(text, r"(?i)<ToolCommandName>\s*([^<]+)<").map(|t| format!("bin:{}", trim(&t)));
            let name = one(text, r"(?i)<AssemblyName>\s*([^<]+)<").unwrap_or_else(|| b.trim_end_matches(".csproj").into());
            make("dotnet", Some(name), exe.into_iter().chain(tool).collect(), vec![])
        }
        _ => return None,
    })
}

/// The folder a file is bootstrapped with: its nearest manifest's, else its first folder.
fn area_of<'a>(path: &'a str, manifests: &'a [String]) -> &'a str {
    let near = manifests.iter().filter(|d| !d.is_empty() && path.strip_prefix(d.as_str()).is_some_and(|r| r.starts_with('/'))).max_by_key(|d| d.len());
    near.map_or_else(|| path.split_once('/').map_or(".", |x| x.0), String::as_str)
}

fn commits(root: &Path, scope: &[String], since: &[String], max: usize) -> Vec<J> {
    let n = max.to_string();
    let mut args = vec!["log", "-n", &n, "--no-renames", "--name-only", "--format=%x1e%H%x1f%aI%x1f%s%x1f%b%x1f"];
    args.extend(since.iter().map(String::as_str));
    if !scope.is_empty() {
        args.push("--");
        args.extend(scope.iter().map(String::as_str));
    }
    let log = git(root, &args).unwrap_or_default();
    let one = |rec: &str| {
        let part: Vec<&str> = rec.split('\u{1f}').collect();
        let get = |i: usize| part.get(i).copied().unwrap_or("");
        let touched: Vec<&str> = get(4).split('\n').map(trim).filter(|x| !x.is_empty() && in_scope(scope, x)).collect();
        let body = get(3).split('\n').map(trim).filter(|x| !x.is_empty() && !patterns().trailer.is_match(x)).take(3).collect::<Vec<_>>().join(" ");
        json!({ "sha": trim(get(0)), "date": trim(get(1)), "subject": trim(get(2)) })
            .with_if(!body.is_empty(), "body", slice16(&body, 300))
            .with("files", touched.iter().copied().take(25).collect::<Vec<_>>())
            .with_if(touched.len() > 25, "moreFiles", touched.len().saturating_sub(25))
    };
    log.split('\u{1e}').skip(1).map(one).collect()
}

/// The digest of the repository at `root`.
pub fn scan(root: &Path, o: &Options) -> Fail<J> {
    let clean = |s: &String| {
        let s = s.replace('\\', "/");
        s.strip_prefix("./").unwrap_or(&s).trim_end_matches('/').to_string()
    };
    let mut scope: Vec<String> = unique(o.scope.iter().map(clean).filter(|s| !s.is_empty() && s != "."));
    scope.sort();
    let (max_files, max_commits) = (o.max_files.unwrap_or(5000), o.max_commits.unwrap_or(400));
    let tracked = git(root, &["ls-files", "-z"]);
    let is_git = tracked.is_some();
    let mut all: Vec<String> = match tracked {
        Some(t) => t.split('\0').filter(|p| !p.is_empty()).map(String::from).collect(),
        None => {
            let mut out = vec![];
            walk(root, "", &mut out);
            out
        }
    };
    all.retain(|p| !p.starts_with(".lastro/") && root.join(p).exists());
    all.sort();
    if let Some(s) = scope.iter().find(|s| !all.iter().any(|p| in_scope(std::slice::from_ref(s), p))) {
        return Err(format!("scope \"{s}\" matches no file"));
    }
    let scoped: Vec<String> = all.into_iter().filter(|p| in_scope(&scope, p)).collect();

    let (mut files, mut tests, mut manifests) = (vec![], vec![], vec![]);
    for path in scoped.iter().take(max_files) {
        let (role, lang) = (role(path), language(&ext(path)));
        let bytes = std::fs::metadata(root.join(path)).ok().filter(|m| m.len() as usize <= MAX_READ).and_then(|_| std::fs::read(root.join(path)).ok()).unwrap_or_default();
        let text = if bytes.iter().take(8000).any(|b| *b == 0) { String::new() } else { String::from_utf8_lossy(&bytes).into_owned() };
        let code = patterns().code.iter().find(|c| Some(c.0) == lang);
        let symbols: Vec<String> = if role == "source" { code.map(|c| found(&text, &c.1)).unwrap_or_default().into_iter().take(30).collect() } else { vec![] };
        let lines = if text.is_empty() { 0 } else { text.split('\n').count() };
        files.push(json!({ "path": path, "role": role }).with_if(lang.is_some(), "language", lang).with("lines", lines).with("symbols", symbols));
        if role == "test" {
            tests.extend(code.map(|c| found(&text, &c.2)).unwrap_or_default().iter().map(|n| json!({ "id": format!("{path}::{n}"), "file": path, "name": n })));
        }
        if !text.is_empty() {
            manifests.extend(manifest(path, &text));
        }
    }

    let since: Vec<String> = o.since.iter().map(|s| format!("--since={s}")).collect();
    let head = git(root, &["rev-parse", "HEAD"]).map(|h| h.trim().to_string()).filter(|h| is_git && !h.is_empty());
    let mut count = vec!["rev-list", "--count", "HEAD"];
    count.extend(since.iter().map(String::as_str));
    if !scope.is_empty() {
        count.push("--");
        count.extend(scope.iter().map(String::as_str));
    }
    let total: usize = git(root, &count).filter(|_| is_git).and_then(|n| n.trim().parse().ok()).unwrap_or(0);
    let commits = if head.is_some() && max_commits > 0 { commits(root, &scope, &since, max_commits) } else { vec![] };

    let dirs: Vec<String> = manifests.iter().map(|m: &J| m.s("path").rsplit_once('/').map_or("", |x| x.0).to_string()).collect();
    // (path, files, lines, tests, commits)
    let mut areas: Vec<(String, [u64; 4])> = vec![];
    let mut add = |path: &str, n: usize, by: u64, create: bool| {
        let a = area_of(path, &dirs);
        match areas.iter_mut().find(|x| x.0 == a) {
            Some(x) => x.1[n] += by,
            None if create => {
                let mut x = (a.to_string(), [0; 4]);
                x.1[n] = by;
                areas.push(x);
            }
            None => {}
        }
    };
    for f in &files {
        add(f.s("path"), 0, 1, true);
        add(f.s("path"), 1, f.at("lines").as_u64().unwrap_or(0), true);
    }
    tests.iter().for_each(|t| add(t.s("file"), 2, 1, true));
    for c in &commits {
        let mut seen: Vec<&str> = vec![];
        for f in c.list("files").iter().filter_map(J::as_str) {
            if !seen.contains(&area_of(f, &dirs)) {
                seen.push(area_of(f, &dirs));
                add(f, 3, 1, false);
            }
        }
    }
    areas.sort_by(|a, b| locale_cmp(&a.0, &b.0));
    let area = |(path, [files, lines, tests, commits]): &(String, [u64; 4])| json!({ "path": path, "files": files, "lines": lines, "tests": tests, "commits": commits });
    let core = json!({
        "lastro": "repo-digest/v1", "head": head, "scope": scope, "totals": { "files": scoped.len(), "commits": total },
        "truncated": { "files": scoped.len() > max_files, "commits": total > commits.len() },
    })
    .with_if(o.since.is_some(), "since", o.since.clone())
    .with("manifests", manifests)
    .with("areas", areas.iter().map(area).collect::<J>())
    .with("files", files)
    .with("tests", tests)
    .with("commits", commits);
    let hash = digest_hash(&core);
    Ok(core.with("hash", hash))
}

/// Source text for the survey, within a budget: manifests and READMEs first, then tests, then the source files with the
/// most exported names.
pub fn excerpts(root: &Path, digest: &J, budget: Option<usize>) -> Vec<J> {
    let rank = |f: &J| match f.s("role") {
        _ if digest.list("manifests").iter().any(|m| m["path"] == f["path"]) => 0,
        _ if patterns().readme.is_match(f.s("path")) => 1,
        "test" => 2,
        "source" => 3,
        _ => 9,
    };
    let symbols = |f: &J| f.list("symbols").len();
    let mut order: Vec<(u8, &J)> = digest.list("files").iter().map(|f| (rank(f), f)).filter(|(r, f)| *r < 9 && f["lines"] != 0).collect();
    order.sort_by(|(r, a), (s, b)| r.cmp(s).then_with(|| if *r == 3 { symbols(b).cmp(&symbols(a)) } else { std::cmp::Ordering::Equal }).then_with(|| locale_cmp(a.s("path"), b.s("path"))));
    let (mut out, mut left) = (vec![], budget.unwrap_or(120_000));
    for (_, f) in order {
        if left == 0 {
            break;
        }
        let Ok(text) = super::read_text(&root.join(f.s("path"))) else { continue };
        let (cap, n) = (left.min(8000), utf16_len(&text));
        out.push(json!({ "path": f["path"], "text": slice16(&text, cap), "truncated": n > cap }));
        left -= n.min(cap);
    }
    out
}
