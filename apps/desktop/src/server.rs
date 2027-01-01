//! Keeps the review server answering and the window on it: uses the one that runs, or starts the one the app ships.

use crate::{notices, show_page, show_review, App};
use lastro_core::host::desktop::{chosen, look, server, settings, starts_again, workspace, Found, Server};
use lastro_core::host::{program, text};
use serde_json::{json, Value as J};
use std::io::Read;
use std::path::Path;
use std::process::Stdio;
use std::sync::mpsc::{Receiver, RecvTimeoutError};
use std::time::{Duration, Instant};
use tauri::{AppHandle, Manager};

pub enum Ask {
    /// Try again, or read again which repository was chosen.
    Again,
    /// Another repository was chosen.
    Changed,
}

const TICK: Duration = Duration::from_secs(2);
/// What costs a request is done once in this many ticks.
const SLOW: u32 = 5;

/// Runs until the app ends.
pub fn keep(app: &AppHandle, asks: &Receiver<Ask>) {
    let state = app.state::<App>();
    loop {
        if let Err(page) = bring_up(app) {
            show_page(app, page);
            match asks.recv() {
                Ok(Ask::Changed) => state.stop_server(),
                Ok(Ask::Again) => {}
                Err(_) => return,
            }
            continue;
        }
        show_review(app);
        for tick in 0.. {
            match asks.recv_timeout(TICK) {
                Ok(Ask::Changed) => {
                    state.stop_server();
                    state.forget_page();
                    break;
                }
                Ok(Ask::Again) | Err(RecvTimeoutError::Timeout) => {}
                Err(RecvTimeoutError::Disconnected) => return,
            }
            match state.server_ended() {
                // The server of somebody else: when it is gone, the app looks again, and starts its own.
                None if tick % SLOW == 0 && !answers(&state) => break,
                Some(true) if starts_again(true) => break,
                _ if tick % SLOW == 0 => notices::look(app),
                _ => {}
            }
        }
    }
}

fn answers(state: &App) -> bool {
    chosen(&settings(&state.settings)).is_some_and(|f| look(&f, state.port).0 == Found::ThisRepository)
}

/// A server of the chosen repository answers after this, or the page that says why none does.
fn bring_up(app: &AppHandle) -> Result<(), J> {
    let state = app.state::<App>();
    let Some(folder) = chosen(&settings(&state.settings)) else {
        return Err(json!({ "page": "choose" }));
    };
    let (found, other) = look(&folder, state.port);
    match server(found) {
        Server::Use => Ok(()),
        Server::Busy(by) => Err(json!({ "page": "busy", "port": state.port, "by": by, "repository": other })),
        Server::Start => {
            show_page(app, json!({ "page": "starting", "folder": text(&folder) }));
            start(app, &folder).map_err(|why| json!({ "page": "failed", "why": why }))
        }
    }
}

/// Starts the program the app ships and waits until it answers.
fn start(app: &AppHandle, folder: &Path) -> Result<(), String> {
    let state = app.state::<App>();
    let root = workspace(folder).ok_or_else(|| crate::texts::refused(&text(folder), "no-lastro"))?;
    let engine = app.path().resource_dir().map_err(|e| e.to_string())?.join("engine").join("lastro.exe");
    let mut c = program(&engine);
    c.args(["ui", "--hub", "--port", &state.port.to_string(), "--dir"]).arg(root.join(".lastro")).current_dir(&root);
    // The review app is the one next to the program.
    c.env_remove("LASTRO_REVIEW_APP").stdin(Stdio::null()).stdout(Stdio::piped()).stderr(Stdio::null());
    // ponytail: if the app itself crashes, its server stays up and the next start uses it; a job object would end both.
    let mut out = state.run_server(c).map_err(|e| format!("{}: {e}", engine.display()))?;
    let begun = Instant::now();
    while begun.elapsed() < Duration::from_secs(60) {
        if look(folder, state.port).0 == Found::ThisRepository {
            return Ok(());
        }
        if state.server_ended() != Some(false) {
            let mut said = String::new();
            let _ = out.read_to_string(&mut said);
            let why = serde_json::from_str::<J>(&said).ok().and_then(|j| j["error"].as_str().map(String::from));
            return Err(why.unwrap_or(said));
        }
        std::thread::sleep(Duration::from_millis(100));
    }
    state.stop_server();
    Err(crate::texts::say("The server did not answer within a minute.", "O servidor não respondeu em um minuto."))
}
