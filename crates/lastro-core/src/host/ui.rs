//! The review UI's server: the built review app and its API over a workspace, on 127.0.0.1 alone.
//!
//! ```text
//! GET  /api/workspace              features, proposals, the reviewer and how the AI is reached
//! POST /api/proposals/:id/review   {action, translated?} -> the proposal after it
//! GET  /api/files?path=docs/...    a snapshot, or a demonstration's file
//! GET  /api/events                 a server-sent "change" event when a file of the workspace changes
//! GET  /api/health                 {dir, pid}
//! PUT  /api/language               {language} -> writes it to .lastro.yaml
//! ```
//!
//! With `--hub`, one server on a fixed port serves every git worktree of the repository that has a workspace, each at
//! `/w/<folder>/`, and `/` lists them with their open proposals.
//!
//! Every action is applied to the latest file, one at a time, and recorded as the reviewer this machine has: the page
//! does not say who it is.

use super::ai::{self, Stop};
use super::numbers::settle;
use super::workspace::{is_open, Workspace};
use super::{drive, env, git, names, now, program, read, read_json, resolve, review, reviewer, share::component, text, wake, write_json};
use crate::js::{hash_of, json, trim, Get, Set, J};
use crate::pipeline::catalog::io_models;
use crate::pipeline::proposal::is_agent;
use crate::pipeline::{language, Fail};
use std::collections::HashMap;
use std::io::{BufRead, BufReader, Read, Write};
use std::net::{TcpListener, TcpStream};
use std::path::{Path, PathBuf};
use std::process::Stdio;
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::{Arc, Mutex, MutexGuard};
use std::time::{Duration, Instant};

/// The first port tried, and how many after it.
pub const PORT: u16 = 5175;
pub const PORTS: u16 = 50;
/// The server stops by itself after this long without a request.
pub const IDLE: u64 = 30 * 60_000;
/// How often an open page's stream looks for changes.
const LOOK: Duration = Duration::from_millis(150);
/// No request of the app is near this size.
const MOST: usize = 32 << 20;

/// The built review app: LASTRO_REVIEW_APP, or `review/` next to this program.
pub fn app_dir() -> PathBuf {
    env("LASTRO_REVIEW_APP").map_or_else(|| std::env::current_exe().ok().and_then(|p| Some(p.parent()?.join("review"))).unwrap_or_default(), |d| super::absolute(&d))
}

fn locked<T>(m: &Mutex<T>) -> MutexGuard<'_, T> {
    m.lock().unwrap_or_else(|e| e.into_inner())
}

// HTTP --------------------------------------------------------------------------------------------------------------

struct Request {
    method: String,
    /// As it came, still encoded.
    path: String,
    query: String,
    body: Vec<u8>,
    stream: TcpStream,
}

struct Answer {
    status: u16,
    headers: Vec<(&'static str, String)>,
    body: Vec<u8>,
}

fn answer(status: u16, kind: &str, cache: &str, body: Vec<u8>) -> Answer {
    Answer { status, headers: vec![("content-type", kind.into()), ("cache-control", cache.into())], body }
}

fn sent(status: u16, body: &J) -> Answer {
    answer(status, "application/json; charset=utf-8", "no-store", body.to_string().into_bytes())
}

/// `%41` and the like as the text they stand for.
fn decoded(s: &str) -> String {
    let (b, mut out, mut i) = (s.as_bytes(), vec![], 0);
    while i < b.len() {
        let hex = (b[i] == b'%').then(|| s.get(i + 1..i + 3).and_then(|h| u8::from_str_radix(h, 16).ok())).flatten();
        out.push(hex.unwrap_or(b[i]));
        i += if hex.is_some() { 3 } else { 1 };
    }
    String::from_utf8_lossy(&out).into_owned()
}

fn parameter(query: &str, name: &str) -> String {
    let found = query.split('&').filter_map(|p| p.split_once('=')).find(|(k, _)| *k == name);
    found.map(|(_, v)| decoded(&v.replace('+', " "))).unwrap_or_default()
}

fn receive(stream: TcpStream) -> Option<Request> {
    stream.set_read_timeout(Some(Duration::from_secs(30))).ok()?;
    let mut r = BufReader::new(stream.try_clone().ok()?);
    let mut line = |max: u64| {
        let mut l = String::new();
        (&mut r).take(max).read_line(&mut l).ok().filter(|n| *n > 0).map(|_| l.trim_end().to_string())
    };
    let first = line(65_536)?;
    let mut parts = first.split(' ');
    let (method, target) = (parts.next()?.to_string(), parts.next()?.to_string());
    let mut length = 0;
    loop {
        let l = line(65_536)?;
        if l.is_empty() {
            break;
        }
        if let Some((_, v)) = l.split_once(':').filter(|(k, _)| k.eq_ignore_ascii_case("content-length")) {
            length = v.trim().parse().ok().filter(|n| *n <= MOST)?;
        }
    }
    let mut body = vec![0; length];
    r.read_exact(&mut body).ok()?;
    let (path, query) = target.split_once('?').unwrap_or((&target, ""));
    Some(Request { method, path: path.into(), query: query.into(), body, stream })
}

fn reply(r: &mut Request, a: Answer) {
    let reason = match a.status {
        200 => "OK",
        202 => "Accepted",
        301 => "Moved Permanently",
        400 => "Bad Request",
        403 => "Forbidden",
        404 => "Not Found",
        _ => "Error",
    };
    let mut head = format!("HTTP/1.1 {} {reason}\r\ncontent-length: {}\r\nconnection: close\r\n", a.status, a.body.len());
    a.headers.iter().for_each(|(k, v)| head += &format!("{k}: {v}\r\n"));
    let body = if r.method == "HEAD" { &[][..] } else { &a.body };
    let _ = r.stream.write_all((head + "\r\n").as_bytes()).and_then(|()| r.stream.write_all(body)).and_then(|()| r.stream.flush());
}

/// A file of the built app, never outside its folder; the app itself for any other path.
fn app_file(app: &Path, path: &str) -> Answer {
    let mut file = resolve(app, decoded(path).trim_start_matches(['/', '\\']));
    if !file.starts_with(app) {
        return sent(403, &json!({ "error": "outside the app" }));
    }
    if !file.is_file() {
        file = app.join("index.html");
    }
    let kind = match file.extension().and_then(|e| e.to_str()).unwrap_or("") {
        "html" => "text/html; charset=utf-8",
        "js" => "text/javascript; charset=utf-8",
        "css" => "text/css; charset=utf-8",
        "json" => "application/json; charset=utf-8",
        "svg" => "image/svg+xml",
        "png" => "image/png",
        "ico" => "image/x-icon",
        "wasm" => "application/wasm",
        "woff2" => "font/woff2",
        "txt" => "text/plain; charset=utf-8",
        _ => "application/octet-stream",
    };
    match read(&file) {
        Ok(b) => answer(200, kind, if file.ends_with("index.html") { "no-store" } else { "public, max-age=3600" }, b),
        Err(_) => sent(404, &json!({ "error": format!("the review app is not built in {}", app.display()) })),
    }
}

// One workspace -----------------------------------------------------------------------------------------------------

/// The API of one workspace.
pub struct Site {
    dir: PathBuf,
    app: PathBuf,
    reviewer: J,
    /// Held while an action is applied: each one starts from the latest file.
    turn: Mutex<()>,
    /// What the workspace's files looked like, and when that was seen: the open pages share it.
    seen: Mutex<Option<(Instant, String)>>,
    /// Moves when something changed that no watched file shows.
    moved: AtomicU64,
}

fn refused(status: u16, why: impl Into<String>) -> (u16, J) {
    (status, json!({ "error": why.into() }))
}

fn no_route(method: &str, path: &str) -> Answer {
    sent(404, &json!({ "error": format!("no route {method} {path}") }))
}

impl Site {
    pub fn new(dir: &Path, app: &Path) -> Site {
        Site { app: app.into(), ..Site::with(dir, None) }
    }

    /// The API alone, for `reviewer` (`{reviewer, avatar, source}`) or for whoever this machine finds.
    pub fn with(dir: &Path, reviewer: Option<J>) -> Site {
        Site { dir: dir.into(), app: PathBuf::new(), reviewer: reviewer.unwrap_or_else(reviewer::find), turn: Mutex::default(), seen: Mutex::default(), moved: AtomicU64::new(0) }
    }

    fn handle(&self, r: &mut Request, stopped: &dyn Fn() -> bool) {
        if !r.path.starts_with("/api/") {
            let a = if ["GET", "HEAD"].contains(&r.method.as_str()) { app_file(&self.app, &r.path) } else { no_route(&r.method, &r.path) };
            return reply(r, a);
        }
        if (r.method.as_str(), r.path.as_str()) == ("GET", "/api/events") {
            return self.events(r, stopped);
        }
        let a = self.answered(&r.method, &r.path, &r.query, &r.body);
        reply(r, a);
    }

    /// One request without a connection: `{status, body}`, the body as JSON, or in base64 for a file.
    pub fn answer(&self, method: &str, target: &str, body: &J) -> Fail<J> {
        let (path, query) = target.split_once('?').unwrap_or((target, ""));
        let a = self.answered(method, path, query, body.to_string().as_bytes());
        let body = serde_json::from_slice(&a.body).unwrap_or_else(|_| json!({ "base64": crate::pipeline::bundle::encode(&a.body) }));
        Ok(json!({ "status": a.status, "body": body }))
    }

    fn answered(&self, method: &str, path: &str, query: &str, body: &[u8]) -> Answer {
        self.api(method, path, query, body).unwrap_or_else(|(status, mut body)| {
            // Errors read by people come in the project's language.
            let texts = Workspace::open(&self.dir).language();
            body["error"] = language::message(texts.s("texts"), body.s("error")).into();
            sent(status, &body)
        })
    }

    fn api(&self, method: &str, path: &str, query: &str, body: &[u8]) -> Result<Answer, (u16, J)> {
        let body = || serde_json::from_slice::<J>(if body.is_empty() || body == b"null" { b"{}" } else { body }).map_err(|e| refused(400, e.to_string()));
        let bad = |e: String| refused(400, e);
        match (method, path) {
            ("GET", "/api/health") => Ok(sent(200, &json!({ "dir": text(&self.dir), "pid": std::process::id() }))),
            ("GET", "/api/workspace") => {
                self.there()?;
                Ok(sent(200, &self.snapshot().map_err(bad)?))
            }
            ("GET", "/api/files") => self.file(&parameter(query, "path")),
            ("PUT", "/api/language") => {
                self.there()?;
                let tag = body()?.s("language").to_string();
                let set = Workspace::open(&self.dir).set_language(&tag).map_err(bad)?;
                self.moved.fetch_add(1, Ordering::Relaxed);
                Ok(sent(200, &language_of(set)))
            }
            ("POST", p) => match p.strip_prefix("/api/proposals/").and_then(|p| p.strip_suffix("/review")).filter(|id| !id.contains('/')) {
                Some(id) => Ok(sent(200, &self.review(&decoded(id), &body()?)?)),
                None => Ok(no_route(method, path)),
            },
            _ => Ok(no_route(method, path)),
        }
    }

    fn there(&self) -> Result<(), (u16, J)> {
        if self.dir.exists() || Workspace::open(&self.dir).exists() { Ok(()) } else { Err(refused(404, format!("no Lastro workspace at {}: run `lastro init`", self.dir.display()))) }
    }

    fn snapshot(&self) -> Fail<J> {
        let ws = Workspace::open(&self.dir);
        let proposals = ws.proposals()?;
        let by_id = |f: &dyn Fn(&J) -> Option<J>| {
            let mut o = json!({});
            proposals.iter().for_each(|p| f(p).into_iter().for_each(|v| o.put(p.s("slug"), v)));
            o
        };
        let demos = |p: &J| ws.demonstrations(p).ok().filter(|d| d.filled("demonstrations"));
        Ok(json!({
            "dir": text(&self.dir), "reviewer": self.reviewer["reviewer"], "reviewerAvatar": self.reviewer["avatar"], "reviewerSource": self.reviewer["source"],
            "llm": ai::mode(None)?, "features": ws.features()?, "models": if ws.exists() { io_models(&ws.models()?) } else { json!({}) },
            "transcripts": self.transcripts(&proposals), "language": language_of(ws.language()),
            "runs": by_id(&|p| Some(ws.runs(p).into())), "stages": by_id(&|p| Some(ws.stages(p).into())), "demonstrations": by_id(&demos),
            "demonstrationSetup": ws.setup()?, "guidesFolder": ws.guides_folder()?, "wake": wake::states(&self.dir, &proposals), "proposals": proposals,
        }))
    }

    /// Each proposal's AI steps, from this machine's handoff files, oldest first. A request belongs to a proposal when it
    /// carries its prose or names its intents.
    fn transcripts(&self, proposals: &[J]) -> J {
        let llm = self.dir.join("llm");
        let turn = |f: &String| {
            let id = f.strip_suffix(".request.json")?;
            let q = read_json(&llm.join(f)).ok()?;
            let answer = read_json(&llm.join(format!("{id}.answer.json"))).ok();
            let t = json!({ "id": id, "step": q.s("step"), "system": q.s("system"), "user": q.s("user") }).with_if(answer.is_some(), "answer", answer);
            Some(t.with("at", ai::written_at(&llm.join(f))))
        };
        let mut turns: Vec<J> = names(&llm).iter().filter_map(turn).collect();
        turns.sort_by(|a, b| (a.s("at"), a.s("id")).cmp(&(b.s("at"), b.s("id"))));
        let mut out = json!({});
        for p in proposals {
            let slug = p.s("slug");
            let marks = [format!("<prose>\n{}\n</prose>", trim(p.s("prose"))), format!("\"{slug}.I"), format!("\"P-{slug}.I-")];
            let mine: Vec<J> = turns.iter().filter(|t| marks.iter().any(|m| t.s("user").contains(m))).cloned().collect();
            if !mine.is_empty() {
                out.put(slug, mine);
            }
        }
        out
    }

    /// `translated`: the reviewer read the proposal in translation, which the proposal notes outside its hash.
    fn review(&self, id: &str, body: &J) -> Result<J, (u16, J)> {
        let (action, translated) = (body.at("action"), body.at("translated"));
        let who = trim(self.reviewer.s("reviewer"));
        if !action.is_object() {
            return Err(refused(400, "missing action"));
        }
        if !translated.is_null() && !(language::is_tag(translated.s("from")) && language::is_tag(translated.s("to"))) {
            return Err(refused(400, "translated needs two BCP 47 tags, from and to"));
        }
        if who.is_empty() {
            return Err(refused(400, "No reviewer was found on this machine: sign in to the GitHub CLI (`gh auth login`) or set git's user.name, then restart the review app."));
        }
        if is_agent(who) {
            return Err(refused(403, format!("\"{who}\" is an agent's name: intents are reviewed by people.")));
        }
        if action.s("type") == "problem" && trim(action.s("text")).is_empty() {
            return Err(refused(400, "the problem needs a text"));
        }
        let _turn = locked(&self.turn);
        self.act(id, who, action, translated).map_err(|e| match e.code {
            3 => (202, json!({ "error": "The LLM has not answered yet: an agent (or a person) writes the answer file, then recombine again." }).with("status", "needs-llm").with("request", e.body["request"].clone()).with("answer", e.body["answer"].clone())),
            _ => refused(400, e.said),
        })
    }

    fn act(&self, id: &str, who: &str, action: &J, translated: &J) -> Result<J, Stop> {
        let ws = Workspace::open(&self.dir);
        let renumbered = settle(&ws)?;
        let before = ws.proposal(Some(id))?;
        let tag = ws.language().s("ai").to_string();
        let mut p = review::act(&before, who, action, &mut |a| ai::ask(&self.dir, a, ai::mode(None)?, &tag, "ask for the recombination again"))?;
        let kind = action.s("type");
        if !translated.is_null() && kind != "waive" {
            p = language::record_read(&p, who, translated.s("from"), translated.s("to"));
        }
        let features = ws.features()?;
        let mut note = None;
        if !["waive", "problem"].contains(&kind) {
            if kind == "signoff" {
                review::keep_references(&ws, &action.strs("references"))?;
            }
            let (next, current) = review::settle(p, &features)?;
            p = next;
            note = (!current).then(|| format!("The features changed since {} was extracted: run `lastro propose` on its prose again before it can be approved.", p.s("slug")));
        }
        let p = ws.write_proposal(&p)?;
        ws.refresh_summary(&p, &features)?;
        Ok(json!({ "proposal": p }).with_if(note.is_some(), "note", note).with_if(!renumbered.is_empty(), "renumbered", renumbered))
    }

    /// A file under docs/ or demonstrations/, never anything else in the workspace.
    fn file(&self, path: &str) -> Result<Answer, (u16, J)> {
        let full = resolve(&self.dir, path);
        let inside = ["docs", "demonstrations"].iter().any(|d| full.starts_with(self.dir.join(d)));
        let bytes = if inside { read(&full).ok() } else { None };
        let Some(bytes) = bytes else { return Err(refused(404, format!("no snapshot {path}"))) };
        let kind = match full.extension().map(|e| e.to_string_lossy().to_lowercase()).as_deref() {
            Some("png") => "image/png",
            Some("jpg" | "jpeg") => "image/jpeg",
            Some("gif") => "image/gif",
            Some("webp") => "image/webp",
            Some("svg") => "image/svg+xml",
            Some("mp4") => "video/mp4",
            Some("webm") => "video/webm",
            Some("json") => "application/json; charset=utf-8",
            _ => "text/plain; charset=utf-8",
        };
        Ok(answer(200, kind, "no-store", bytes))
    }

    /// What the folders that hold the workspace's entities look like now.
    fn look(&self) -> String {
        let mut seen = locked(&self.seen);
        if let Some((_, s)) = seen.as_ref().filter(|(at, _)| at.elapsed() < LOOK) {
            return format!("{s}{}", self.moved.load(Ordering::Relaxed));
        }
        let ws = Workspace::open(&self.dir);
        let features = ws.doc("features");
        let mut dirs = vec![self.dir.clone(), ws.doc(""), features.clone(), self.dir.join("proposals"), ws.doc("models"), ws.doc("proposals")];
        for f in names(&features).iter().filter(|n| !n.contains('.')) {
            dirs.extend([features.join(f), features.join(f).join("proofs")]);
        }
        let mut all = vec![];
        for d in dirs {
            for e in std::fs::read_dir(&d).into_iter().flatten().flatten() {
                let m = e.metadata().ok();
                // A folder's own time moves with files inside it that are not the workspace's.
                let stamp = m.filter(|m| m.is_file()).map(|m| (m.len(), m.modified().ok().and_then(|t| t.duration_since(std::time::UNIX_EPOCH).ok()).map_or(0, |t| t.as_nanos() as u64)));
                all.push(json!([text(&e.path()), stamp]));
            }
        }
        all.sort_by_key(J::to_string);
        all.push(wake::look(&self.dir));
        let now = hash_of(&all.into());
        *seen = Some((Instant::now(), now.clone()));
        format!("{now}{}", self.moved.load(Ordering::Relaxed))
    }

    fn events(&self, r: &mut Request, stopped: &dyn Fn() -> bool) {
        let mut say = |t: &str| r.stream.write_all(t.as_bytes()).and_then(|()| r.stream.flush()).is_ok();
        let mut last = self.look();
        let mut quiet = Instant::now();
        let mut on = say("HTTP/1.1 200 OK\r\ncontent-type: text/event-stream\r\ncache-control: no-store\r\nconnection: close\r\n\r\n: connected\n\n");
        while on && !stopped() {
            std::thread::sleep(LOOK);
            let now = self.look();
            if now != last {
                last = now;
                on = say("event: change\ndata: {}\n\n");
            } else if quiet.elapsed() > Duration::from_secs(10) {
                // Finds out that the page is gone.
                on = say(": here\n\n");
                quiet = Instant::now();
            }
        }
    }
}

fn language_of(choice: J) -> J {
    choice.with("shipped", language::SHIPPED.iter().map(|(tag, name)| json!({ "tag": tag, "name": name })).collect::<J>())
}

// Servers -----------------------------------------------------------------------------------------------------------

/// A server that is listening.
pub struct Server {
    pub port: u16,
    listener: TcpListener,
}

fn listen(ports: impl Iterator<Item = u16>) -> Option<Server> {
    ports.filter_map(|p| TcpListener::bind(("127.0.0.1", p)).ok()).next().map(|listener| Server { port: listener.local_addr().map_or(0, |a| a.port()), listener })
}

/// Listens on `port`, or on the first free one from [`PORT`].
pub fn start(port: Option<u16>) -> Fail<Server> {
    built(&app_dir())?;
    match port {
        Some(p) => listen(std::iter::once(p)).ok_or_else(|| format!("port {p} is taken")),
        None => listen(from(PORT)).ok_or_else(|| format!("no free port from {PORT} to {}", PORT + PORTS - 1)),
    }
}

fn from(port: u16) -> std::ops::Range<u16> {
    port..port + PORTS
}

/// The address a server that counts from `port` listens on.
pub fn first_free(port: u16) -> Fail<J> {
    let s = listen(from(port)).ok_or("no free port")?;
    Ok(s.listener.local_addr().map_err(|e| e.to_string())?.to_string().into())
}

/// Whether a server without a request for this long is over (never, when `idle` is 0).
pub fn expired(quiet: Duration, idle: Duration) -> bool {
    !idle.is_zero() && quiet >= idle
}

fn built(app: &Path) -> Fail<()> {
    if app.join("index.html").is_file() { Ok(()) } else { Err(format!("the review app is not built: no index.html in {}", app.display())) }
}

impl Server {
    /// Answers each request on a thread of its own until `idle` (never, when 0) passes without one.
    fn run(self, idle: Duration, handle: Arc<dyn Fn(&mut Request) + Send + Sync>) {
        let last = Arc::new(Mutex::new(Instant::now()));
        if !idle.is_zero() {
            let (last, port) = (last.clone(), self.port);
            std::thread::spawn(move || loop {
                std::thread::sleep((idle / 4).clamp(Duration::from_millis(50), Duration::from_secs(60)));
                if expired(locked(&last).elapsed(), idle) {
                    // Wakes `accept`, which sees that the time is over.
                    let _ = TcpStream::connect(("127.0.0.1", port));
                    return;
                }
            });
        }
        for stream in self.listener.incoming() {
            if expired(locked(&last).elapsed(), idle) {
                return;
            }
            *locked(&last) = Instant::now();
            let Ok(stream) = stream else { continue };
            let handle = handle.clone();
            std::thread::spawn(move || {
                if let Some(mut r) = receive(stream) {
                    handle(&mut r);
                }
            });
        }
    }

    /// Serves one workspace.
    pub fn serve(self, dir: &Path, idle: Duration) {
        let site = Site::new(dir, &app_dir());
        self.run(idle, Arc::new(move |r| site.handle(r, &|| false)));
    }
}

pub fn info_file(dir: &Path) -> PathBuf {
    dir.join("plugin").join("ui.json")
}

/// The page of a proposal, or the list of them.
pub fn page(base: &str, proposal: Option<&str>) -> String {
    format!("{base}#/proposals{}", proposal.map(|p| format!("/{}", component(p))).unwrap_or_default())
}

/// `lastro ui --serve`: the server of one workspace, in the foreground until it goes idle. Gives its port.
pub fn serve(dir: &Path, port: Option<u16>, idle: Option<u64>) -> Fail<u16> {
    let idle = idle.or_else(|| env("LASTRO_UI_IDLE_MS")?.parse().ok()).unwrap_or(IDLE);
    let server = start(port).map_err(|e| format!("the review UI cannot start: {e}"))?;
    let (port, pid) = (server.port, std::process::id());
    let info = info_file(dir);
    write_json(&info, &json!({ "url": page(&format!("http://127.0.0.1:{port}/"), None), "port": port, "pid": pid, "dir": text(dir), "startedAt": now() }))?;
    server.serve(dir, Duration::from_millis(idle));
    if read_json(&info).is_ok_and(|i| i["pid"] == json!(pid)) {
        let _ = std::fs::remove_file(&info);
    }
    Ok(port)
}

fn get(url: &str) -> Option<J> {
    let (status, body) = drive::request("GET", url, &J::Null, None, Duration::from_secs(2)).ok()?;
    (status == 200).then(|| serde_json::from_str(&body).ok()).flatten()
}

/// The workspace's running server, when `ui.json` names one that answers.
fn running(dir: &Path) -> Option<J> {
    let info = read_json(&info_file(dir)).ok()?;
    let health = get(&format!("http://127.0.0.1:{}/api/health", info["port"]))?;
    (health.s("dir") == text(dir)).then_some(info)
}

/// The workspace's review UI: the one that is running, or a new one in the background: `(port, pid, reused)`.
pub fn ensure(dir: &Path, port: Option<&str>, idle: Option<&str>) -> Fail<(J, J, bool)> {
    if let Some(i) = running(dir) {
        return Ok((i["port"].clone(), i["pid"].clone(), true));
    }
    let app = app_dir();
    if built(&app).is_err() {
        return Err(format!("the review UI cannot start: the review app is not built in {} (npm run build:ui -w @lastro/review)", app.display()));
    }
    let mut c = program(std::env::current_exe().map_err(|e| e.to_string())?);
    c.args(["ui", "--serve", "--dir"]).arg(dir);
    [("--port", port), ("--idle", idle)].iter().filter_map(|(k, v)| Some((k, (*v)?))).for_each(|(k, v)| {
        c.args([k, v]);
    });
    let mut child = background(c)?;
    let begun = Instant::now();
    while begun.elapsed() < Duration::from_secs(15) && matches!(child.try_wait(), Ok(None)) {
        std::thread::sleep(Duration::from_millis(50));
        if read_json(&info_file(dir)).is_ok_and(|i| i["pid"] == json!(child.id())) {
            if let Some(i) = running(dir) {
                return Ok((i["port"].clone(), i["pid"].clone(), false));
            }
        }
    }
    let _ = child.kill();
    Err(match port {
        Some(p) => format!("the review UI cannot start on port {p}"),
        None => format!("the review UI cannot start: no free port from {PORT} to {}, or the server failed", PORT + PORTS - 1),
    })
}

/// Starts a program that outlives this one and holds nothing of it.
fn background(mut c: std::process::Command) -> Fail<std::process::Child> {
    #[cfg(unix)]
    std::os::unix::process::CommandExt::process_group(&mut c, 0);
    #[cfg(windows)]
    {
        use std::os::windows::io::AsRawHandle;
        use std::os::windows::process::CommandExt;
        #[link(name = "kernel32")]
        extern "system" {
            fn SetHandleInformation(handle: *mut std::ffi::c_void, mask: u32, flags: u32) -> i32;
        }
        // Whoever reads this command's output waits until every copy of it is closed: the server must not get one.
        for h in [std::io::stdin().as_raw_handle(), std::io::stdout().as_raw_handle(), std::io::stderr().as_raw_handle()] {
            // SAFETY: the handles are this process's own; a null or invalid one makes the call fail, which changes nothing.
            unsafe { SetHandleInformation(h.cast(), 1, 0) };
        }
        c.creation_flags(0x0800_0000 | 0x0000_0200); // CREATE_NO_WINDOW, CREATE_NEW_PROCESS_GROUP
    }
    c.stdin(Stdio::null()).stdout(Stdio::null()).stderr(Stdio::null()).spawn().map_err(|e| format!("the review UI cannot start: {e}"))
}

// The repository's persistent server --------------------------------------------------------------------------------

/// The port it listens on; LASTRO_HUB_PORT changes it, for tests.
pub fn hub_port() -> u16 {
    env("LASTRO_HUB_PORT").and_then(|p| p.parse().ok()).unwrap_or(5170)
}

fn git_path(dir: &Path, args: &[&str]) -> Option<PathBuf> {
    Some(resolve(Path::new(""), git(dir, args)?.trim())).filter(|p| !p.as_os_str().is_empty())
}

/// The repository a folder belongs to: its git folder, the same for every worktree.
pub fn repository(dir: &Path) -> Option<PathBuf> {
    git_path(dir, &["rev-parse", "--path-format=absolute", "--git-common-dir"])
}

fn folder(p: &Path) -> String {
    p.file_name().map(|n| n.to_string_lossy().into_owned()).unwrap_or_default()
}

/// The repository's worktrees that have a workspace, the main checkout first.
fn worktrees(root: &Path) -> Vec<PathBuf> {
    super::worktree::all(root).into_iter().map(|t| t.0).filter(|p| p.join(super::config::FILE).exists()).collect()
}

fn escaped(s: &str) -> String {
    s.chars().map(|c| if "&<>\"'".contains(c) { format!("&#{};", c as u32) } else { c.to_string() }).collect()
}

/// The worktrees and their open proposals, the ones written last first.
fn home(root: &Path, trees: &[PathBuf]) -> String {
    let lang = Workspace::open(&root.join(".lastro")).language().s("texts").to_string();
    let (title, none, empty) = if lang == "pt-BR" {
        ("Revisão Lastro", "Nenhuma proposta aberta.", "Nenhuma worktree com workspace Lastro.")
    } else {
        ("Lastro review", "No open proposals.", "No worktree with a Lastro workspace.")
    };
    let section = |t: &PathBuf| {
        let (name, ws) = (folder(t), Workspace::open(&t.join(".lastro")));
        let at = format!("w/{}/", component(&name));
        let mut open: Vec<J> = ws.proposals().unwrap_or_default().into_iter().filter(is_open).collect();
        open.sort_by_key(|p| std::cmp::Reverse(std::fs::metadata(ws.record(p, ".json")).and_then(|m| m.modified()).ok()));
        let items: String = open.iter().map(|p| format!("<li><a href=\"{}\">{}</a> {}</li>", page(&at, Some(p.s("slug"))), escaped(p.s("slug")), escaped(p.s("name")))).collect();
        let items = if items.is_empty() { format!("<li class=\"none\">{none}</li>") } else { items };
        let name = escaped(&name);
        format!("<section data-worktree=\"{name}\"><h2><a href=\"{at}\">{name}</a></h2><ul>{items}</ul></section>")
    };
    let sections: String = trees.iter().map(section).collect();
    let sections = if sections.is_empty() { format!("<p>{empty}</p>") } else { sections };
    format!("<!doctype html><html lang=\"{lang}\"><meta charset=\"utf-8\"><meta http-equiv=\"refresh\" content=\"30\"><title>{title}</title>\n<style>{STYLE}</style>\n<h1>{title}</h1>{sections}</html>")
}

const STYLE: &str = "body{font:15px/1.5 system-ui,sans-serif;max-width:860px;margin:2rem auto;padding:0 1rem;color:#111}h1{font-size:1.4rem}h2{font-size:1rem;margin:1.5rem 0 .25rem}a{color:#2563eb}ul{margin:0;padding-left:1.2rem}.none{color:#666;list-style:none;margin-left:-1.2rem}@media(prefers-color-scheme:dark){body{background:#0a0a0a;color:#eee}.none{color:#999}a{color:#60a5fa}}";

/// `lastro ui --hub`: serves every worktree's review UI on one fixed port, until the process is stopped.
pub fn hub(root: &Path, port: Option<u16>) -> Fail<()> {
    let fail = |e: String| format!("the review UI cannot start: {e}");
    let repo = repository(root).ok_or_else(|| fail(format!("{} is not in a git repository", root.display())))?;
    let app = app_dir();
    built(&app).map_err(fail)?;
    let port = port.unwrap_or_else(hub_port);
    let server = listen(std::iter::once(port)).ok_or_else(|| fail(format!("port {port} is taken")))?;
    let port = server.port;
    eprintln!("{}", json!({ "status": "hub", "url": format!("http://127.0.0.1:{port}/"), "port": port, "pid": std::process::id() }));
    let (root, sites) = (root.to_path_buf(), Mutex::new(HashMap::<PathBuf, Arc<Site>>::new()));
    server.run(
        Duration::ZERO,
        Arc::new(move |r| {
            // Read again for every request: a new worktree shows up and a removed one is gone.
            let trees = worktrees(&root);
            locked(&sites).retain(|t, _| trees.contains(t));
            match r.path.as_str() {
                "/api/hub" => return reply(r, sent(200, &json!({ "hub": true, "repo": text(&repo), "pid": std::process::id() }))),
                "/" | "/index.html" => return reply(r, answer(200, "text/html; charset=utf-8", "no-store", home(&root, &trees).into_bytes())),
                _ => {}
            }
            let (name, rest) = match r.path.strip_prefix("/w/") {
                Some(p) => p.split_at(p.find('/').unwrap_or(p.len())),
                None => ("", ""),
            };
            let (name, rest) = (name.to_string(), rest.to_string());
            let Some(tree) = trees.iter().find(|t| !name.is_empty() && folder(t) == decoded(&name)) else {
                let what = if name.is_empty() { r.path.clone() } else { decoded(&name) };
                return reply(r, sent(404, &json!({ "error": format!("no worktree {what}") })));
            };
            // The app's paths are relative: the worktree's address needs its trailing slash.
            if rest.is_empty() {
                let query = if r.query.is_empty() { String::new() } else { format!("?{}", r.query) };
                return reply(r, Answer { status: 301, headers: vec![("location", format!("/w/{name}/{query}"))], body: vec![] });
            }
            let site = locked(&sites).entry(tree.clone()).or_insert_with(|| Arc::new(Site::new(&tree.join(".lastro"), &app))).clone();
            r.path = rest;
            let gone = tree.clone();
            site.handle(r, &move || !gone.exists());
        }),
    );
    Ok(())
}

/// The persistent server of this workspace's repository, when it answers: `{port, pid, name}`.
pub fn running_hub(dir: &Path) -> Option<J> {
    let root = dir.parent()?;
    let (repo, port) = (repository(root)?, hub_port());
    let said = get(&format!("http://127.0.0.1:{port}/api/hub"))?;
    let top = git_path(root, &["rev-parse", "--show-toplevel"])?;
    let ours = said.filled("hub") && Path::new(said.s("repo")) == repo && dir == top.join(".lastro");
    ours.then(|| json!({ "port": port, "pid": said["pid"], "name": folder(&top) }))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_workspace_is_served_and_nothing_outside_it() {
        let root = std::env::temp_dir().join(format!("lastro-ui-{}", std::process::id()));
        let app = root.join("app");
        for (f, t) in [("app/index.html", "<app>"), ("app/a b.js", "1"), ("secret.txt", "s"), (".lastro.yaml", "language: pt-BR\n"), (".lastro/docs/x.json", "{}"), (".lastro/reuse.json", "{}")] {
            super::super::write(&root.join(f), t).unwrap();
        }
        let server = listen(std::iter::once(0)).unwrap();
        let at = format!("http://127.0.0.1:{}", server.port);
        let site = Site { reviewer: json!({ "reviewer": "ana" }), ..Site::new(&root.join(".lastro"), &app) };
        std::thread::spawn(move || server.run(Duration::ZERO, Arc::new(move |r| site.handle(r, &|| false))));
        let ask = |method: &str, path: &str, body: Option<&str>| drive::request(method, &format!("{at}{path}"), &J::Null, body, Duration::from_secs(5)).unwrap();
        assert_eq!(ask("GET", "/a%20b.js", None), (200, "1".into()));
        assert_eq!(ask("GET", "/proposals/x", None), (200, "<app>".into()));
        assert_eq!(ask("GET", "/..%2fsecret.txt", None).0, 403);
        assert_eq!((ask("GET", "/api/files?path=docs/x.json", None).0, ask("GET", "/api/files?path=docs/../reuse.json", None).0), (200, 404));
        let w: J = serde_json::from_str(&ask("GET", "/api/workspace", None).1).unwrap();
        assert_eq!((w.s("reviewer"), w["language"].s("texts"), w.list("proposals").len()), ("ana", "pt-BR", 0));
        assert_eq!(ask("POST", "/api/proposals/P-x/review", Some("{\"action\":{\"type\":\"approve-all\"}}")).0, 400);
        assert_eq!(ask("PUT", "/api/language", Some("{\"language\":\"en-US\"}")).0, 200);
        let _ = std::fs::remove_dir_all(&root);
    }
}
