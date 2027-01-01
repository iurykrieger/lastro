//! Running the code under proof, whatever language it is in: a small program of that language loads it and answers one
//! JSON line for each input. Lastro writes `{"lastro": "run", "input": ...}` and reads one of
//!
//! ```text
//! {"lastro": "answer", "output": ...}
//! {"lastro": "error", "message": ...}     the code threw
//! {"lastro": "setup", "message": ...}     the code cannot run on this machine
//! ```
//!
//! What the code prints, on stdout or stderr, comes in the same pipe: whatever is there before an answer was printed for
//! that input.
//!
//! Any program can be the code (`--cmd`): it reads the bare input, one per line, and writes the bare output; to say it
//! failed it writes one of the last two lines. What it writes to stderr goes to the terminal: nothing says which input it
//! was for. A recorded table (`--table`) needs no program at all.

use super::{env, program, read_json, resolve, text};
use crate::js::{canonical, json, Get, Set, J};
use crate::lsl::Env;
use crate::oracle::Row;
use crate::pipeline::Fail;
use std::collections::HashMap;
use std::io::{BufRead, BufReader, Read, Write};
use std::path::{Path, PathBuf};
use std::process::{Child, ChildStdin, Command, Stdio};
use std::sync::{Arc, Mutex};
use std::sync::mpsc::{sync_channel, Receiver, RecvTimeoutError};
use std::time::{Duration, Instant};

/// Set for the code under proof: a Lastro run inside it does not split the machine again by default.
pub const INSIDE: &str = "LASTRO_PAIR_PROCESS";

#[derive(Clone)]
enum How {
    /// A module of JavaScript or TypeScript, loaded by Node.
    Node,
    /// An assembly, loaded by the Lastro .NET tool.
    Dotnet,
    /// A Go program that serves its functions with `lastro.Serve`.
    Go,
    Command(String),
    Table(Arc<HashMap<String, J>>),
}

/// The code of one subject.
#[derive(Clone)]
pub struct Code {
    how: How,
    pub module: PathBuf,
    pub export: String,
    /// How errors name it.
    pub label: String,
    pub sources: Vec<String>,
    pub exclusive: bool,
    /// Inputs of the application's own tests, checked before the samples, or alone.
    pub cases: Vec<J>,
    pub only_cases: bool,
}

impl Code {
    /// The code a subject of the workspace names; its module is relative to `root`.
    pub fn of(root: &Path, r: &J) -> Fail<Code> {
        let (label, export) = (r.s("module").to_string(), r.s("export").to_string());
        let command = r.s("command");
        let cases = match r.s("cases") {
            "" => vec![],
            file => read_json(&resolve(root, file))?.as_array().cloned().ok_or_else(|| format!("{file}: expected a list of inputs, the cases of your tests"))?,
        };
        let mut c = Code { cases, only_cases: r.filled("onlyCases"), how: How::Node, module: resolve(root, &label), export, label, sources: r.strs("sources"), exclusive: r.filled("exclusive") };
        if !command.is_empty() {
            c.how = How::Command(command.into());
            c.label = command.into();
            return Ok(c);
        }
        let ext = c.module.extension().map(|e| e.to_string_lossy().to_lowercase()).unwrap_or_default();
        c.how = match ext.as_str() {
            "dll" => How::Dotnet,
            "json" => How::Table(Arc::new(table(&c.module)?)),
            "go" => How::Go,
            _ if c.module.is_dir() => How::Go,
            _ => How::Node,
        };
        if c.export.is_empty() && matches!(c.how, How::Node) {
            c.export = "default".into();
        }
        Ok(c)
    }

    /// The process that runs it: subjects with the same one share it.
    fn process(&self) -> String {
        match &self.how {
            How::Node => "node".into(),
            How::Dotnet => "dotnet".into(),
            How::Go => format!("go {} {}", self.module.display(), self.export),
            How::Command(c) => format!("cmd {c}"),
            How::Table(_) => String::new(),
        }
    }

    fn absent(&self) -> String {
        format!("{} has no function export \"{}\"", self.label, self.export)
    }
}

/// The rows of a recorded table by input: `[{input, output | error}]`.
fn table(path: &Path) -> Fail<HashMap<String, J>> {
    Ok(read_json(path)?.as_array().ok_or_else(|| format!("{}: a recorded table is a list of {{input, output}}", path.display()))?.iter().map(|r| (canonical(r.at("input")), r.clone())).collect())
}

/// Characters kept of what the code printed for one input.
const PRINTED: usize = 20_000;

/// What the code printed since its last answer.
#[derive(Default)]
struct Printed {
    text: String,
    chars: usize,
}

impl Printed {
    fn push(&mut self, s: &str) {
        self.chars += s.chars().count();
        // Enough bytes for more characters than are kept, whatever they are.
        if self.text.len() <= 4 * PRINTED {
            self.text.push_str(s);
        }
    }

    /// Each of our runners starts its answer on a line of its own: that line break is not the code's.
    fn end(&mut self) {
        self.chars = self.chars.saturating_sub(1);
        if self.text.ends_with('\n') {
            self.text.pop();
        }
    }

    /// `printed`, and `cut` with how many characters there were when it is not all of them.
    fn onto(mut self, row: J) -> J {
        if self.chars == 0 {
            return row;
        }
        if self.chars > PRINTED {
            let end = self.text.char_indices().nth(PRINTED).map_or(self.text.len(), |x| x.0);
            self.text.truncate(end);
        }
        row.with("printed", self.text).with_if(self.chars > PRINTED, "cut", self.chars)
    }
}

/// The lines of a pipe, read as they come.
fn lines(from: Box<dyn Read + Send>) -> Receiver<Vec<u8>> {
    let (to, lines) = sync_channel(1024);
    std::thread::spawn(move || {
        let mut from = BufReader::new(from);
        let mut line = vec![];
        while from.read_until(b'\n', &mut line).is_ok_and(|n| n > 0) && to.send(std::mem::take(&mut line)).is_ok() {}
    });
    lines
}

struct Process {
    child: Child,
    input: Option<ChildStdin>,
    output: Receiver<Vec<u8>>,
    printed: Printed,
    /// It runs a program of Lastro's, whose answers are marked; otherwise a line is the output itself.
    ours: bool,
    opened: String,
    answered: bool,
}

impl Process {
    fn start(mut c: Command, ours: bool) -> Fail<Process> {
        let name = c.get_program().to_string_lossy().into_owned();
        let failed = |e: std::io::Error| format!("cannot start {name} to run the code under proof: {e}");
        c.env(INSIDE, "1").stdin(Stdio::piped()).stdout(Stdio::piped()).stderr(Stdio::inherit());
        let mut all = None;
        if ours {
            let (from, to) = std::io::pipe().map_err(failed)?;
            c.stdout(to.try_clone().map_err(failed)?).stderr(to);
            all = Some(from);
        }
        let mut child = c.spawn().map_err(failed)?;
        // Its end of the pipe closes here, so that the pipe ends with the process.
        drop(c);
        let input = child.stdin.take();
        let output: Box<dyn Read + Send> = match all {
            Some(from) => Box::new(from),
            None => Box::new(child.stdout.take().expect("piped")),
        };
        Ok(Process { child, input, output: lines(output), printed: Printed::default(), ours, opened: String::new(), answered: false })
    }

    /// The next line; None when the process ended. Something it started may still hold the pipe, which then has no end.
    fn line(&mut self) -> Option<Vec<u8>> {
        loop {
            let gone = !matches!(self.child.try_wait(), Ok(None));
            match self.output.recv_timeout(Duration::from_millis(200)) {
                Ok(line) => return Some(line),
                Err(RecvTimeoutError::Timeout) if !gone => {}
                Err(_) => return None,
            }
        }
    }

    /// The next answer; None when the process ended. What came before it is in `printed`.
    fn read(&mut self) -> Option<J> {
        loop {
            let line = self.line()?;
            let raw = String::from_utf8_lossy(&line);
            let line = raw.trim();
            if line.is_empty() && !self.ours {
                continue;
            }
            let v: Option<J> = if line.starts_with('{') { serde_json::from_str(line).ok() } else { None };
            match v {
                Some(v) if ["ready", "missing", "answer", "error", "setup"].contains(&v.s("lastro")) => {
                    self.printed.end();
                    return Some(v);
                }
                // A process the code left running wrote in the middle of it: waiting would never end.
                _ if self.ours && line.starts_with("{\"lastro\":\"answer\"") => return Some(json!({ "lastro": "setup", "message": "something the code left running wrote over its answer" })),
                _ if self.ours => self.printed.push(&raw),
                Some(v) => return Some(json!({ "lastro": "answer", "output": v })),
                None if line == "null" => return Some(json!({ "lastro": "answer", "output": null })),
                _ => return Some(json!({ "lastro": "error", "message": format!("the code answered {line}, which is not a JSON object") })),
            }
        }
    }

    fn say(&mut self, v: &J) {
        if let Some(i) = &mut self.input {
            let _ = writeln!(i, "{v}").and_then(|()| i.flush());
        }
    }
}

impl Drop for Process {
    fn drop(&mut self) {
        self.input = None;
        let start = Instant::now();
        while matches!(self.child.try_wait(), Ok(None)) {
            if start.elapsed() > Duration::from_secs(2) {
                let _ = self.child.kill();
                let _ = self.child.wait();
                return;
            }
            std::thread::sleep(Duration::from_millis(2));
        }
    }
}

/// A shell running `line`.
pub fn shell(line: &str) -> Command {
    if let Some(sh) = super::reviewer::on_path("sh") {
        let mut c = program(sh);
        c.args(["-c", line]);
        return c;
    }
    system_shell(line)
}

/// The shell of the system itself: cmd.exe on Windows.
pub fn system_shell(line: &str) -> Command {
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        let mut c = program("cmd.exe");
        c.raw_arg(format!("/d /s /c \"{line}\""));
        c
    }
    #[cfg(not(windows))]
    {
        let mut c = program("sh");
        c.args(["-c", line]);
        c
    }
}

/// The program built from a Go package, once per run of Lastro.
fn go_program(module: &Path) -> Fail<PathBuf> {
    static BUILT: Mutex<Option<HashMap<PathBuf, PathBuf>>> = Mutex::new(None);
    let mut built = BUILT.lock().unwrap_or_else(|e| e.into_inner());
    let built = built.get_or_insert_with(HashMap::new);
    if let Some(p) = built.get(module) {
        return Ok(p.clone());
    }
    let folder = if module.is_dir() { module } else { module.parent().unwrap_or(module) };
    let hash = crate::js::sha256_hex(text(module).as_bytes());
    // One file per package: the next run writes over it.
    let to = std::env::temp_dir().join(format!("lastro-go-{}{}", &hash[..12], std::env::consts::EXE_SUFFIX));
    let what = if module.is_dir() { ".".into() } else { text(module) };
    let out = program("go").current_dir(folder).args(["build", "-o"]).arg(&to).arg(what).output().map_err(|e| format!("cannot start go to build {}: {e}", module.display()))?;
    if !out.status.success() {
        return Err(format!("go could not build {}: {}", module.display(), String::from_utf8_lossy(&out.stderr).trim()));
    }
    built.insert(module.into(), to.clone());
    Ok(to)
}

/// The processes one thread runs code in, each started when first needed.
#[derive(Default)]
pub struct Runners(HashMap<String, Process>);

impl Runners {
    fn start(&self, c: &Code) -> Fail<Process> {
        match &c.how {
            How::Node => {
                let mut p = program(env("LASTRO_NODE").unwrap_or_else(|| "node".into()));
                p.args(["--input-type=module", "-e", include_str!("../runners/node.mjs")]);
                Process::start(p, true)
            }
            How::Dotnet => {
                let tool = env("LASTRO_DOTNET").ok_or_else(|| format!("{} is a .NET assembly: run it with the Lastro .NET tool (dotnet tool install Lastro.Cli)", c.label))?;
                let mut p = program("dotnet");
                p.args([tool.as_str(), "run-code"]);
                Process::start(p, true)
            }
            How::Go => {
                let mut p = program(go_program(&c.module)?);
                p.arg(&c.export);
                Process::start(p, true)
            }
            How::Command(line) => Process::start(shell(line), false),
            How::Table(_) => unreachable!("a table needs no process"),
        }
    }

    /// The process of this code, with the code loaded.
    fn open(&mut self, c: &Code) -> Fail<&mut Process> {
        let key = c.process();
        if !self.0.contains_key(&key) {
            let p = self.start(c)?;
            self.0.insert(key.clone(), p);
        }
        let p = self.0.get_mut(&key).expect("just started");
        let what = format!("{}#{}", c.module.display(), c.export);
        if !p.ours || p.opened == what {
            return Ok(p);
        }
        p.say(&json!({ "lastro": "open", "module": text(&c.module), "export": c.export }));
        let said = p.read();
        match said.as_ref().map(|s| s.s("lastro")) {
            Some("ready") => p.opened = what,
            Some("missing") => return Err(c.absent()),
            Some(_) => return Err(format!("{}: {}", c.label, said.map(|s| s.s("message").to_string()).unwrap_or_default())),
            None => return Err(format!("the process that loads {} ended before it answered\n{}", c.label, p.printed.text).trim_end().into()),
        }
        p.printed = Printed::default();
        Ok(p)
    }

    /// Runs the code on each input: `{input, output | error | setup, printed?, cut?, ms}`. It stops at the first one that says the code cannot run on this machine.
    pub fn run(&mut self, c: &Code, inputs: &[Env], ran: &(dyn Fn() + Sync)) -> Fail<Vec<J>> {
        let row = |input: &Env, a: &J, printed: Printed, took: Duration| match a.s("lastro") {
            "answer" => printed.onto(json!({ "input": input, "output": a.at("output") })).with("ms", ms(took)),
            "setup" => json!({ "input": input, "setup": a["message"] }),
            kind => printed.onto(json!({ "input": input, kind: a["message"] })).with("ms", ms(took)),
        };
        if let How::Table(t) = &c.how {
            let of = |i: &Env| {
                ran();
                let key = canonical(&json!(i));
                t.get(&key).cloned().unwrap_or_else(|| json!({ "input": i, "error": format!("no row for input {key}") }))
            };
            return Ok(inputs.iter().map(of).collect());
        }
        let mut out: Vec<J> = vec![];
        while out.len() < inputs.len() {
            let p = self.open(c)?;
            let left = &inputs[out.len()..];
            let (ours, mut pipe) = (p.ours, p.input.take().expect("open"));
            let (pipe, stopped) = std::thread::scope(|s| {
                // Written while the answers are read, so that neither side waits for a full pipe.
                let writer = s.spawn(move || {
                    for i in left {
                        let line = if ours { json!({ "lastro": "run", "input": i }) } else { json!(i) };
                        if writeln!(pipe, "{line}").and_then(|()| pipe.flush()).is_err() {
                            break;
                        }
                    }
                    pipe
                });
                let (mut stopped, mut since) = (false, Instant::now());
                for i in left {
                    let Some(a) = p.read() else {
                        stopped = true;
                        break;
                    };
                    p.answered = true;
                    ran();
                    out.push(row(i, &a, std::mem::take(&mut p.printed), since.elapsed()));
                    since = Instant::now();
                    if a.s("lastro") == "setup" {
                        stopped = true;
                        let _ = p.child.kill();
                        break;
                    }
                }
                (writer.join().expect("the writer"), stopped)
            });
            p.input = Some(pipe);
            if !stopped {
                break;
            }
            // Gone, or no use: the next input starts another process.
            let mut gone = self.0.remove(&c.process()).expect("open");
            if out.last().is_some_and(|r| r.has("setup")) {
                break;
            }
            let why = format!("the process running {} ended before it answered", c.label);
            if !gone.answered {
                return Err(format!("{why}\n{}", gone.printed.text).trim_end().into());
            }
            out.push(std::mem::take(&mut gone.printed).onto(json!({ "input": inputs[out.len()], "error": why })));
        }
        Ok(out)
    }
}

/// Milliseconds, to the hundredth.
fn ms(d: Duration) -> f64 {
    (d.as_secs_f64() * 100_000.0).round() / 100.0
}

/// Rows as the engine takes them.
pub fn rows(rows: &[J]) -> Vec<Row> {
    rows.iter().filter_map(|r| serde_json::from_value(r.clone()).ok()).collect()
}

#[cfg(test)]
mod tests {
    use super::*;

    fn input(n: i64) -> Env {
        serde_json::from_value(json!({ "n": n })).unwrap()
    }

    #[test]
    fn node_answers_throws_and_dies() {
        let dir = std::env::temp_dir().join(format!("lastro-runner-{}", std::process::id()));
        super::super::write(&dir.join("m.mjs"), "import { spawn } from 'node:child_process'; export const f = ({ n }) => { console.log('noise'); if (n === 2) throw new Error('two'); if (n === 3) { spawn(process.execPath, ['-e', 'setTimeout(() => {}, 9000)'], { stdio: 'inherit' }); process.exit(1); } return { y: n * 2 }; }; export const s = () => { throw Object.assign(new Error('no gh'), { name: 'LastroSetupError' }); };").unwrap();
        let code = |export: &str| Code::of(&dir, &json!({ "module": "./m.mjs", "export": export })).unwrap();
        let mut r = Runners::default();
        let start = Instant::now();
        let got = r.run(&code("f"), &(1..=4).map(input).collect::<Vec<_>>(), &|| {}).unwrap();
        assert_eq!((got[0]["output"]["y"].as_i64(), got[1].s("error"), got[3]["output"]["y"].as_i64()), (Some(2), "two", Some(8)));
        assert!(got.iter().all(|r| r.s("printed").starts_with("noise\n")) && got[0].s("printed") == "noise\n" && got[0].at("ms").is_number());
        // What it left running holds its pipe, and is not waited for.
        assert!(got[2].s("error").contains("ended before it answered") && start.elapsed() < Duration::from_secs(8));
        assert_eq!(r.run(&code("s"), &[input(1), input(2)], &|| {}).unwrap(), [json!({ "input": { "n": 1 }, "setup": "no gh" })]);
        assert!(r.run(&code("g"), &[input(1)], &|| {}).unwrap_err().contains("has no function export \"g\""));
        let _ = std::fs::remove_dir_all(&dir);
    }
}
