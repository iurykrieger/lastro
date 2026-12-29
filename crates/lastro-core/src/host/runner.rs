//! Running the code under proof, whatever language it is in: a small program of that language loads it and answers one
//! JSON line for each input. Lastro writes `{"lastro": "run", "input": ...}` and reads one of
//!
//! ```text
//! {"lastro": "answer", "output": ...}
//! {"lastro": "error", "message": ...}     the code threw
//! {"lastro": "setup", "message": ...}     the code cannot run on this machine
//! ```
//!
//! Any program can be the code (`--cmd`): it reads the bare input, one per line, and writes the bare output; to say it
//! failed it writes one of the last two lines. A recorded table (`--table`) needs no program at all.

use super::{env, program, read_json, resolve, text};
use crate::js::{canonical, json, Get, J};
use crate::lsl::Env;
use crate::oracle::Row;
use crate::pipeline::Fail;
use std::collections::HashMap;
use std::io::{BufRead, BufReader, Write};
use std::path::{Path, PathBuf};
use std::process::{Child, ChildStdin, ChildStdout, Command, Stdio};
use std::sync::{Arc, Mutex};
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

struct Process {
    child: Child,
    input: Option<ChildStdin>,
    output: BufReader<ChildStdout>,
    /// It runs a program of Lastro's, whose answers are marked; otherwise a line is the output itself.
    ours: bool,
    opened: String,
    answered: bool,
}

impl Process {
    fn start(mut c: Command, ours: bool) -> Fail<Process> {
        c.env(INSIDE, "1").stdin(Stdio::piped()).stdout(Stdio::piped()).stderr(Stdio::inherit());
        let name = c.get_program().to_string_lossy().into_owned();
        let mut child = c.spawn().map_err(|e| format!("cannot start {name} to run the code under proof: {e}"))?;
        let (input, output) = (child.stdin.take(), BufReader::new(child.stdout.take().expect("piped")));
        Ok(Process { child, input, output, ours, opened: String::new(), answered: false })
    }

    /// The next answer; None when the process ended.
    fn read(&mut self) -> Option<J> {
        loop {
            let mut line = vec![];
            if self.output.read_until(b'\n', &mut line).unwrap_or(0) == 0 {
                return None;
            }
            let line = String::from_utf8_lossy(&line);
            let line = line.trim();
            if line.is_empty() {
                continue;
            }
            let v: Option<J> = serde_json::from_str(line).ok();
            match v {
                Some(v) if v.has("lastro") => return Some(v),
                // Something the code started wrote straight to the terminal.
                _ if self.ours => eprintln!("{line}"),
                Some(v) if v.is_object() || v.is_null() => return Some(json!({ "lastro": "answer", "output": v })),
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
            None => return Err(format!("the process that loads {} ended before it answered", c.label)),
        }
        Ok(p)
    }

    /// Runs the code on each input. It stops at the first one that says the code cannot run on this machine.
    pub fn run(&mut self, c: &Code, inputs: &[Env], ran: &(dyn Fn() + Sync)) -> Fail<Vec<J>> {
        let row = |input: &Env, a: &J| match a.s("lastro") {
            "answer" => json!({ "input": input, "output": a.at("output") }),
            kind => json!({ "input": input, kind: a["message"] }),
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
                let mut stopped = false;
                for i in left {
                    let Some(a) = p.read() else {
                        stopped = true;
                        break;
                    };
                    p.answered = true;
                    ran();
                    out.push(row(i, &a));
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
            let gone = self.0.remove(&c.process()).expect("open");
            if out.last().is_some_and(|r| r.has("setup")) {
                break;
            }
            let why = format!("the process running {} ended before it answered", c.label);
            if !gone.answered {
                return Err(why);
            }
            out.push(json!({ "input": inputs[out.len()], "error": why }));
        }
        Ok(out)
    }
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
        super::super::write(&dir.join("m.mjs"), "export const f = ({ n }) => { console.log('noise'); if (n === 2) throw new Error('two'); if (n === 3) process.exit(1); return { y: n * 2 }; }; export const s = () => { throw Object.assign(new Error('no gh'), { name: 'LastroSetupError' }); };").unwrap();
        let code = |export: &str| Code::of(&dir, &json!({ "module": "./m.mjs", "export": export })).unwrap();
        let mut r = Runners::default();
        let got = r.run(&code("f"), &(1..=4).map(input).collect::<Vec<_>>(), &|| {}).unwrap();
        assert_eq!((got[0]["output"]["y"].as_i64(), got[1].s("error"), got[3]["output"]["y"].as_i64()), (Some(2), "two", Some(8)));
        assert!(got[2].s("error").contains("ended before it answered"));
        assert_eq!(r.run(&code("s"), &[input(1), input(2)], &|| {}).unwrap(), [json!({ "input": { "n": 1 }, "setup": "no gh" })]);
        assert!(r.run(&code("g"), &[input(1)], &|| {}).unwrap_err().contains("has no function export \"g\""));
        let _ = std::fs::remove_dir_all(&dir);
    }
}
