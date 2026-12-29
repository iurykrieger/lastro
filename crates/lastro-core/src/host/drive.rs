//! Driving the application through its surfaces, over the protocols the market already uses.
//!
//! ```text
//! screen, route   W3C WebDriver with any WebDriver server, or Appium for Android and iOS (the same protocol)
//! api             HTTP, called directly
//! command         a process
//! any kind        Lastro's own JSON lines protocol, only when no standard protocol fits
//! ```
//!
//! `.lastro.yaml` names them under `drivers`; Lastro ships no browser, device or Appium server. A driver that fails to
//! start or times out (30 s for each action by default) fails the scenario with the driver's error, never passes it.

use super::png::pixel_share;
use super::program;
use super::runner::system_shell;
use super::workspace::Workspace;
use crate::domain::Rng;
use crate::js::{canonical, json, number, Get, Set, J};
use crate::lsl::{holds, Ctx, Defs, Env, Expr};
use crate::pipeline::Fail;
use std::io::{BufRead, BufReader, Read, Write};
use std::path::{Path, PathBuf};
use std::process::{Child, ChildStdin, Command, Stdio};
use std::sync::mpsc::{channel, Receiver, RecvTimeoutError};
use std::time::{Duration, Instant};

/// Lastro's JSON lines: one object per line each way. An answer with `error` fails the step with it.
///
/// ```text
/// -> {"open": {"kind": "screen", "locator": "/chats"}}    <- {"ok": true}
/// -> {"act": {...action}}                                 <- {"observed": {...}, "screenshot"?: "<base64 PNG>"}
/// -> {"screenshot": true}                                 <- {"screenshot": "<base64 PNG>"}
/// -> {"close": true}                                      <- {"ok": true}
/// ```
struct Lines {
    child: Child,
    input: ChildStdin,
    output: Receiver<String>,
    last: Option<Vec<u8>>,
}

enum Session {
    WebDriver { server: String, path: String, base: String },
    Http { base: String, headers: J },
    Process { cwd: PathBuf, locator: String },
    Lines(Lines),
}

struct Driver {
    session: Session,
    wait: Duration,
}

fn late(what: &str, wait: Duration) -> String {
    format!("{what} timed out after {} ms", wait.as_millis())
}

/// Starts a command in a group of its own, so that stopping it also stops what it started.
fn start(line: &str, cwd: &Path) -> Fail<Child> {
    let mut c: Command = system_shell(line);
    #[cfg(unix)]
    std::os::unix::process::CommandExt::process_group(&mut c, 0);
    c.current_dir(cwd).stdin(Stdio::piped()).stdout(Stdio::piped()).stderr(Stdio::piped()).spawn().map_err(|e| format!("could not run {line}: {e}"))
}

/// Stops a process and everything it started.
pub fn stop(child: &mut Child) {
    if matches!(child.try_wait(), Ok(None)) {
        let id = child.id();
        let mut c = if cfg!(windows) { program("taskkill") } else { program("kill") };
        if cfg!(windows) {
            c.args(["/T", "/F", "/PID", &id.to_string()]);
        } else {
            c.args(["-9", "--", &format!("-{id}")]);
        }
        let _ = c.stdin(Stdio::null()).stdout(Stdio::null()).stderr(Stdio::null()).status();
        let _ = child.kill();
    }
    let _ = child.wait();
}

fn drain(mut from: impl Read + Send + 'static) -> std::thread::JoinHandle<Vec<u8>> {
    std::thread::spawn(move || {
        let mut b = vec![];
        let _ = from.read_to_end(&mut b);
        b
    })
}

/// One HTTP request over a connection kept open between requests: `None` when it takes TLS, which curl brings.
fn plain(method: &str, url: &str, headers: &J, body: Option<&str>, wait: Duration) -> Option<Fail<(u16, String)>> {
    static AGENT: std::sync::LazyLock<ureq::Agent> = std::sync::LazyLock::new(|| ureq::Agent::config_builder().http_status_as_error(false).proxy(None).build().into());
    if !url.starts_with("http://") {
        return None;
    }
    let mut r = ureq::http::Request::builder().method(method).uri(url);
    for k in headers.keys() {
        r = r.header(k.as_str(), headers.s(&k));
    }
    let said = |e: ureq::Error| match e {
        ureq::Error::Timeout(_) => late(&format!("{method} {url}"), wait),
        e => format!("{method} {url}: {e}"),
    };
    let sent = match r.body(body.unwrap_or("").to_string()) {
        Ok(r) => AGENT.run(AGENT.configure_request(r).timeout_global(Some(wait)).allow_non_standard_methods(true).build()),
        Err(e) => return Some(Err(format!("{method} {url}: {e}"))),
    };
    Some(match sent {
        Err(ureq::Error::TlsRequired) => return None,
        Err(e) => Err(said(e)),
        Ok(mut a) => a.body_mut().with_config().limit(u64::MAX).lossy_utf8(true).read_to_string().map_err(said).map(|text| (a.status().as_u16(), text)),
    })
}

/// One HTTP request: `(status, body)`. What takes TLS goes through curl, all of it in its stdin, so no header or body shows
/// in the list of processes.
pub fn request(method: &str, url: &str, headers: &J, body: Option<&str>, wait: Duration) -> Fail<(u16, String)> {
    if let Some(answer) = plain(method, url, headers, body, wait) {
        return answer;
    }
    let q = |s: &str| format!("\"{}\"", s.replace('\\', "\\\\").replace('"', "\\\"").replace('\n', "\\n").replace('\r', "\\r").replace('\t', "\\t"));
    let mut config = vec![format!("url = {}", q(url)), format!("request = {}", q(method)), format!("max-time = {}", wait.as_secs_f64()), "write-out = \"\\n%{http_code}\"".into()];
    config.extend(["silent", "show-error", "location", "globoff"].map(String::from));
    config.extend(headers.keys().iter().map(|k| format!("header = {}", q(&format!("{k}: {}", headers.s(k))))));
    config.extend(body.map(|b| format!("data-raw = {}", q(b))));
    let mut child = program("curl").args(["-q", "-K", "-"]).stdin(Stdio::piped()).stdout(Stdio::piped()).stderr(Stdio::piped()).spawn().map_err(|e| format!("cannot run curl: {e}"))?;
    let mut input = child.stdin.take().expect("piped");
    let config = config.join("\n");
    std::thread::spawn(move || drop(input.write_all(config.as_bytes())));
    let out = child.wait_with_output().map_err(|e| e.to_string())?;
    if out.status.code() == Some(28) {
        return Err(late(&format!("{method} {url}"), wait));
    }
    if !out.status.success() {
        return Err(format!("{method} {url}: {}", String::from_utf8_lossy(&out.stderr).trim()));
    }
    let text = String::from_utf8_lossy(&out.stdout).into_owned();
    let (body, status) = text.rsplit_once('\n').unwrap_or(("", &text));
    Ok((status.trim().parse().unwrap_or(0), body.into()))
}

fn image(b64: &J) -> Fail<Vec<u8>> {
    crate::pipeline::bundle::decode(b64.as_str().unwrap_or("")).ok_or_else(|| "the screenshot is not base64".into())
}

impl Driver {
    /// Opens a session on a surface.
    fn open(kind: &str, locator: &str, drivers: &J, root: &Path) -> Fail<Driver> {
        let d = if drivers.has(kind) || kind != "route" { drivers.at(kind) } else { drivers.at("screen") };
        let wait = Duration::from_millis(drivers.at("timeoutMs").as_u64().unwrap_or(30_000));
        let cwd = if d.filled("cwd") { super::resolve(root, d.s("cwd")) } else { root.to_path_buf() };
        let screen = ["screen", "route"].contains(&kind);
        let bare = |s: &str| s.strip_suffix('/').unwrap_or(s).to_string();
        let session = if d.has("jsonlines") {
            let mut child = start(d.s("jsonlines"), &cwd)?;
            let (send, output) = channel();
            let lines = BufReader::new(child.stdout.take().expect("piped"));
            std::thread::spawn(move || lines.lines().map_while(Result::ok).try_for_each(|l| send.send(l)));
            drain(child.stderr.take().expect("piped"));
            let input = child.stdin.take().expect("piped");
            Session::Lines(Lines { child, input, output, last: None })
        } else if screen && (d.has("appium") || d.has("webdriver")) {
            Session::WebDriver { server: bare(d.s(if d.has("appium") { "appium" } else { "webdriver" })), path: String::new(), base: if d.has("appium") { String::new() } else { bare(d.s("baseUrl")) } }
        } else if kind == "api" && d.has("baseUrl") {
            Session::Http { base: bare(d.s("baseUrl")), headers: d.at("headers").clone() }
        } else if !screen && kind != "api" && d.filled("process") {
            Session::Process { cwd, locator: locator.into() }
        } else {
            return Err(format!("no driver configured for {kind} surfaces: add one under \"drivers\" in .lastro.yaml"));
        };
        let mut driver = Driver { session, wait };
        match &driver.session {
            Session::Lines(_) => drop(driver.ask(json!({ "open": { "kind": kind, "locator": locator } }), "starting the JSON lines driver")?),
            Session::WebDriver { .. } => {
                let caps = if d.has("capabilities") { d.at("capabilities").clone() } else { json!({}) };
                let made = driver.wd("POST", "/session", Some(json!({ "capabilities": { "alwaysMatch": caps } })))?;
                if let Session::WebDriver { path, .. } = &mut driver.session {
                    *path = format!("/session/{}", made.s("sessionId"));
                }
                if d.filled("baseUrl") && d.has("webdriver") || locator.starts_with("http:") || locator.starts_with("https:") {
                    driver.navigate(locator)?;
                }
            }
            _ => {}
        }
        Ok(driver)
    }

    fn ask(&mut self, message: J, what: &str) -> Fail<J> {
        let wait = self.wait;
        let Session::Lines(l) = &mut self.session else { return Ok(J::Null) };
        let _ = writeln!(l.input, "{message}").and_then(|()| l.input.flush());
        let line = l.output.recv_timeout(wait).map_err(|e| match e {
            RecvTimeoutError::Timeout => late(what, wait),
            RecvTimeoutError::Disconnected => format!("the driver exited with code {}", l.child.wait().ok().and_then(|s| s.code()).map_or("null".into(), |c| c.to_string())),
        })?;
        let out: J = serde_json::from_str(&line).map_err(|e| format!("the driver answered {line}: {e}"))?;
        if out.filled("error") { Err(out.at("error").as_str().map_or_else(|| canonical(out.at("error")), String::from)) } else { Ok(out) }
    }

    fn wd(&self, method: &str, at: &str, body: Option<J>) -> Fail<J> {
        let Session::WebDriver { server, path, .. } = &self.session else { return Ok(J::Null) };
        let (status, text) = request(method, &format!("{server}{path}{at}"), &json!({ "content-type": "application/json" }), body.map(|b| b.to_string()).as_deref(), self.wait)?;
        let value = serde_json::from_str::<J>(&text).unwrap_or_default().at("value").clone();
        if !(200..300).contains(&status) || value.get("error").is_some() {
            let why = value.at("message").as_str().map_or_else(|| status.to_string(), String::from);
            return Err(format!("WebDriver {method} {path}{at}: {why}"));
        }
        Ok(value)
    }

    fn navigate(&self, to: &str) -> Fail<J> {
        let base = if let Session::WebDriver { base, .. } = &self.session { base.as_str() } else { "" };
        self.wd("POST", "/url", Some(json!({ "url": if to.starts_with('/') { format!("{base}{to}") } else { to.into() } })))
    }

    fn element(&self, selector: &str) -> Fail<String> {
        let (using, value) = match selector.strip_prefix('~') {
            Some(id) => ("accessibility id", id),
            None if selector.starts_with("//") => ("xpath", selector),
            None => ("css selector", selector),
        };
        let el = self.wd("POST", "/element", Some(json!({ "using": using, "value": value })))?;
        Ok(el.as_object().and_then(|o| o.values().next()).and_then(J::as_str).unwrap_or("").into())
    }

    /// Does one action and says what was observed after it.
    fn act(&mut self, a: &J) -> Fail<J> {
        let what = format!("action {}", canonical(a));
        let wait = self.wait;
        match &self.session {
            Session::WebDriver { .. } => {
                if let Some(to) = a.at("navigate").as_str() {
                    self.navigate(to)?;
                }
                if let Some(s) = a.at("click").as_str() {
                    self.wd("POST", &format!("/element/{}/click", self.element(s)?), Some(json!({})))?;
                }
                if let Some(s) = a.at("type").as_str() {
                    self.wd("POST", &format!("/element/{}/value", self.element(s)?), Some(json!({ "text": a.s("text") })))?;
                }
                let read = a.at("read").as_str().map(|s| self.wd("GET", &format!("/element/{}/text", self.element(s)?), None)).transpose()?;
                Ok(json!({}).with_if(read.is_some(), "text", read).with("url", self.wd("GET", "/url", None).unwrap_or_default()))
            }
            Session::Http { base, headers } => {
                let mut all = headers.clone();
                if a.get("body").is_some() {
                    all.put("content-type", "application/json");
                }
                a.at("headers").keys().iter().for_each(|k| all.put(k, a["headers"][k].clone()));
                let or = |k: &str, d: &str| if a.has(k) { a.s(k).to_string() } else { d.into() };
                let (status, text) = request(&or("method", "GET"), &format!("{base}{}", or("path", "/")), &all, a.get("body").map(canonical).as_deref(), wait)?;
                Ok(json!({ "status": status, "body": serde_json::from_str(&text).unwrap_or(J::String(text)) }))
            }
            Session::Process { cwd, locator } => {
                let line = a.at("run").as_str().map_or_else(|| [vec![locator.clone()], a.strs("args")].concat().join(" "), String::from);
                let mut child = start(&line, cwd)?;
                let (out, err) = (drain(child.stdout.take().expect("piped")), drain(child.stderr.take().expect("piped")));
                let (mut input, text) = (child.stdin.take().expect("piped"), a.s("stdin").to_string());
                std::thread::spawn(move || drop(input.write_all(text.as_bytes())));
                let begun = Instant::now();
                let status = loop {
                    if let Some(s) = child.try_wait().map_err(|e| e.to_string())? {
                        break s;
                    }
                    if begun.elapsed() > wait {
                        stop(&mut child);
                        return Err(late(&format!("running {line}"), wait));
                    }
                    std::thread::sleep(Duration::from_millis(3));
                };
                let said = |h: std::thread::JoinHandle<Vec<u8>>| String::from_utf8_lossy(&h.join().unwrap_or_default()).into_owned();
                Ok(json!({ "exitCode": status.code().unwrap_or(-1), "stdout": said(out), "stderr": said(err) }))
            }
            Session::Lines(_) => {
                let out = self.ask(json!({ "act": a }), &what)?;
                if let Session::Lines(l) = &mut self.session {
                    l.last = if out.at("screenshot").is_string() { Some(image(&out["screenshot"])?) } else { None };
                }
                Ok(if out.has("observed") { out["observed"].clone() } else { json!({}) })
            }
        }
    }

    /// A PNG of the screen, for screen and route surfaces.
    fn screenshot(&mut self) -> Fail<Option<Vec<u8>>> {
        match &self.session {
            Session::WebDriver { .. } => image(&self.wd("GET", "/screenshot", None)?).map(Some),
            Session::Lines(Lines { last: Some(b), .. }) => Ok(Some(b.clone())),
            Session::Lines(_) => {
                let out = self.ask(json!({ "screenshot": true }), "taking a screenshot")?;
                if out.at("screenshot").is_string() { image(&out["screenshot"]).map(Some) } else { Ok(None) }
            }
            _ => Ok(None),
        }
    }
}

impl Drop for Driver {
    fn drop(&mut self) {
        if matches!(&self.session, Session::WebDriver { path, .. } if !path.is_empty()) {
            let _ = self.wd("DELETE", "", None);
        }
        let _ = self.ask(json!({ "close": true }), "closing the driver");
        if let Session::Lines(l) = &mut self.session {
            stop(&mut l.child);
        }
    }
}

/// True when every field of `expected` equals the observed one, recursively.
fn matches(expected: &J, observed: Option<&J>) -> bool {
    match (expected, observed) {
        (J::Object(e), Some(o)) if o.is_object() || o.is_array() => e.iter().all(|(k, v)| matches(v, o.get(k))),
        (J::Array(e), Some(J::Array(o))) => e.len() == o.len() && e.iter().zip(o).all(|(x, y)| matches(x, Some(y))),
        (J::Number(a), Some(J::Number(b))) => a.as_f64() == b.as_f64(),
        (e, Some(o)) => e == o,
        (_, None) => false,
    }
}

/// One step of a scenario, after it ran.
pub struct Step {
    pub observed: J,
    pub screenshot: Option<Vec<u8>>,
    problem: Option<String>,
}

/// Runs a driven scenario's steps: what happened in each, and the driver's error when it broke. Without `check` nothing
/// is expected of them.
pub fn scenario(check: &J, drivers: &J, ws: &Workspace, checked: bool) -> (Vec<Step>, Option<String>) {
    let (kind, tolerance) = (check.at("surface").s("kind"), check.at("tolerance").as_f64().unwrap_or(0.0));
    let screen = ["screen", "route"].contains(&kind);
    let mut steps = vec![];
    let mut run = || -> Fail<()> {
        let mut d = Driver::open(kind, check.at("surface").s("locator"), drivers, &ws.root)?;
        for s in check.list("steps") {
            let observed = d.act(s.at("input"))?;
            let screenshot = if screen { d.screenshot()? } else { None };
            let mut problems = vec![];
            if checked && !matches(s.at("expect"), Some(&observed)) {
                problems.push(format!("expected {}, observed {}", canonical(s.at("expect")), canonical(&observed)));
            }
            let reference = if checked && screen && s.filled("reference") { super::read(&ws.file(s.s("reference"))).ok() } else { None };
            if let Some(r) = reference {
                let share = screenshot.as_ref().map_or(Ok(1.0), |b| pixel_share(&r, b))?;
                if share > tolerance {
                    problems.push(format!("{:.2}% of pixels changed, over the {:.2}% tolerance", share * 100.0, tolerance * 100.0));
                }
            }
            steps.push(Step { observed, screenshot, problem: (!problems.is_empty()).then(|| problems.join("; ")) });
        }
        Ok(())
    };
    let failed = run().err();
    (steps, failed)
}

fn driven(c: &J, drivers: &J, ws: &Workspace) -> J {
    let (steps, error) = scenario(c, drivers, ws, true);
    let bad = steps.iter().position(|s| s.problem.is_some());
    let ok = error.is_none() && bad.is_none();
    let out = json!({ "verdict": if ok { "evidenced" } else { "violated" }, "passed": ok });
    match (error, bad) {
        (Some(e), _) => out.with("note", format!("driver error: {e}")),
        (_, Some(i)) => {
            let mut input = json!({ "step": i + 1 });
            c["steps"][i].at("input").keys().iter().for_each(|k| input.put(k, c["steps"][i]["input"][k].clone()));
            out.with("counterexample", json!({ "input": input, "output": steps[i].observed })).with("note", format!("step {}: {}", i + 1, steps[i].problem.clone().unwrap_or_default()))
        }
        _ => out,
    }
}

const SEQUENCES: usize = 100;
const LENGTH: usize = 10;

/// Runs fixed-seed sequences of the actions, checking the invariant after every one. A failing sequence is cut to its
/// shortest failing prefix and replayed once: violated if it fails again, else the application is not deterministic. A
/// property that holds on every sequence is evidenced, never proved.
fn property(c: &J, drivers: &J, ws: &Workspace) -> J {
    let invariant: Option<Expr> = serde_json::from_value(c["invariant"].clone()).ok();
    let keeps = |observed: &J| {
        let output: Env = serde_json::from_value(observed.clone()).unwrap_or_default();
        invariant.as_ref().is_some_and(|e| holds(e, &Ctx { input: &Env::new(), output: &output, defs: &Defs::new() }).unwrap_or(false))
    };
    let actions = c.list("actions");
    let mut rng = Rng::new(42);
    let sequences: Vec<Vec<J>> = if actions.is_empty() { vec![] } else { (0..SEQUENCES).map(|_| (0..LENGTH).map(|_| actions[rng.below(actions.len())].clone()).collect()).collect() };
    let mut done = 0u32;
    // The place of the first action after which the invariant fails.
    let mut fails = |seq: &[J]| -> Fail<Option<usize>> {
        let mut d = Driver::open(c.at("surface").s("kind"), c.at("surface").s("locator"), drivers, &ws.root)?;
        for (k, a) in seq.iter().enumerate() {
            done += 1;
            if !keeps(&d.act(a)?) {
                return Ok(Some(k + 1));
            }
        }
        Ok(None)
    };
    let mut run = || -> Fail<Option<(Vec<J>, bool)>> {
        for seq in &sequences {
            if let Some(k) = fails(seq)? {
                let again = fails(&seq[..k])?.is_some();
                return Ok(Some((seq[..k].to_vec(), again)));
            }
        }
        Ok(None)
    };
    let failed = |note: &str| json!({ "verdict": "violated", "passed": false, "note": note });
    match run() {
        Err(e) => failed(&format!("driver error: {e}")),
        Ok(Some((prefix, again))) => {
            let note = if again { "" } else { "nondeterministic: the shortest failing prefix passed on replay" };
            failed(note).with("counterexample", json!({ "input": { "prefix": canonical(&prefix.into()) }, "output": null }))
        }
        // Rule of three: with no failure in n actions, the rate is below 3/n with 95% confidence.
        Ok(None) => json!({ "verdict": "evidenced", "passed": true, "note": format!("{} sequences, {done} actions; failure rate below {} (95%)", sequences.len(), number((3.0 / f64::from(done.max(1))).min(1.0))) }),
    }
}

/// Runs a driven scenario or a property of a proof run through the configured drivers.
pub fn proof(x: &J, drivers: &J, ws: &Workspace) -> J {
    let c = x.at("check");
    if c.s("kind") == "driven" { driven(c, drivers, ws) } else { property(c, drivers, ws) }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_command_is_driven_and_checked() {
        let ws = Workspace::open(&std::env::temp_dir().join("lastro-drive/.lastro"));
        std::fs::create_dir_all(&ws.root).unwrap();
        let drivers = json!({ "command": { "process": true } });
        let check = |expect: J| json!({ "kind": "driven", "surface": { "kind": "command", "locator": "echo" }, "steps": [{ "input": { "args": ["hi"] }, "expect": expect }] });
        assert_eq!(proof(&json!({ "check": check(json!({ "exitCode": 0.0 })) }), &drivers, &ws), json!({ "verdict": "evidenced", "passed": true }));
        let bad = proof(&json!({ "check": check(json!({ "exitCode": 3 })) }), &drivers, &ws);
        assert_eq!((bad.s("verdict"), &bad["counterexample"]["input"]["step"]), ("violated", &json!(1)));
        assert!(proof(&json!({ "check": check(json!({})) }), &json!({}), &ws).s("note").contains("no driver configured for command surfaces"));
        let slow = json!({ "command": { "process": true }, "timeoutMs": 1 });
        let waits = if cfg!(windows) { "ping -n 5 127.0.0.1" } else { "sleep 5" };
        let long = json!({ "kind": "driven", "surface": { "kind": "command", "locator": waits }, "steps": [{ "input": {}, "expect": {} }] });
        assert!(proof(&json!({ "check": long }), &slow, &ws).s("note").contains("timed out after 1 ms"));
    }

    #[test]
    fn a_property_is_cut_to_its_shortest_failing_prefix_and_replayed() {
        let ws = Workspace::open(&std::env::temp_dir().join(format!("lastro-property-{}/.lastro", std::process::id())));
        std::fs::create_dir_all(&ws.root).unwrap();
        let run = |ensures: J, runs: &[&str]| {
            let actions: Vec<J> = runs.iter().map(|r| json!({ "run": r })).collect();
            proof(&json!({ "check": { "kind": "property", "surface": { "kind": "command", "locator": "" }, "actions": actions, "invariant": ensures } }), &json!({ "command": { "process": true } }), &ws)
        };
        let code = |op: &str, n: i64| json!({ "op": op, "args": [{ "var": "out.exitCode" }, { "const": n }] });
        let bad = run(code("eq", 0), &["exit 0", "exit 3"]);
        let prefix: Vec<J> = serde_json::from_str(bad["counterexample"]["input"].s("prefix")).unwrap();
        assert_eq!((bad.s("verdict"), bad.s("note")), ("violated", ""));
        assert!(prefix.iter().rev().skip(1).all(|a| a.s("run") == "exit 0") && prefix.last().unwrap().s("run") == "exit 3");
        // The folder is made only once, so what failed does not fail again.
        let twice = run(code("neq", 0), &["mkdir once"]);
        assert!(twice.s("note").starts_with("nondeterministic"), "{twice}");
        std::fs::remove_dir_all(&ws.root).unwrap();
    }
}
