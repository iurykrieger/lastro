//! The engine as a process, for the SDKs:
//!
//! - no command: one JSON message per line on stdin, one answer per line on stdout, until stdin closes (see
//!   `crate::session`). It runs Z3, cvc5 and Lean itself.
//! - `tools`: which of the three are missing on this machine, as JSON.
//! - `install`: downloads the missing ones, and prints which, as JSON.
//! - `solve`: a JSON list of scripts on stdin, what each printed on stdout; for hosts that run the engine as WASM.

use crate::{oracle::Script, tools, Engine};
use serde_json::json;
use std::io::{BufRead, Read, Write};

/// Runs one engine command; None serves the engine. Gives the exit code.
pub fn main(command: Option<&str>) -> i32 {
    let done = match command {
        None => serve(),
        Some("tools") => tools::missing().map(|m| println!("{}", json!({ "missing": m, "message": tools::missing_message(&m) }))),
        Some("install") => tools::install(&|line| eprintln!("{line}")).map(|m| println!("{}", json!({ "installed": m }))),
        Some("solve") => solve(),
        Some(other) => Err(format!("unknown command {other}: use tools, install or solve, or none to serve the engine")),
    };
    match done {
        Ok(()) => 0,
        Err(e) => {
            eprintln!("{e}");
            1
        }
    }
}

fn serve() -> Result<(), String> {
    let mut engine = Engine::with_tools(tools::run);
    let mut out = std::io::stdout().lock();
    for line in std::io::stdin().lock().lines() {
        let line = line.map_err(|e| e.to_string())?;
        if !line.trim().is_empty() {
            writeln!(out, "{}", engine.handle(&line)).and_then(|()| out.flush()).map_err(|e| e.to_string())?;
        }
    }
    Ok(())
}

fn solve() -> Result<(), String> {
    let mut text = String::new();
    std::io::stdin().read_to_string(&mut text).map_err(|e| e.to_string())?;
    let scripts: Vec<Script> = serde_json::from_str(&text).map_err(|e| e.to_string())?;
    println!("{}", json!(tools::run(&scripts)?));
    Ok(())
}
