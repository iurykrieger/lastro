//! What the desktop app (`apps/desktop`) decides: which repository it shows, whose review server it uses, what closing
//! its window does, when Windows tells of a waiting review and when an update is installed. The app only carries these
//! out, so the proofs check the very rules it runs.

use super::{drive, git, read_json, resolve, text, ui, worktree, write_json};
use crate::js::{json, Get, Set, J};
use crate::pipeline::Fail;
use std::net::{Ipv4Addr, SocketAddr, TcpStream};
use std::path::{Path, PathBuf};
use std::time::Duration;

/// Windows starts the app with it: straight to the tray, with no window.
pub const HIDDEN: &str = "--hidden";

// The repository ----------------------------------------------------------------------------------------------------

/// The worktree the review server starts from: the folder's own when it has a `.lastro.yaml`, else the first that has.
pub fn workspace(folder: &Path) -> Option<PathBuf> {
    let own = git(folder, &["rev-parse", "--show-toplevel"]).map(|t| resolve(Path::new(""), t.trim()));
    let has = |p: &PathBuf| p.join(super::config::FILE).exists();
    own.filter(has).or_else(|| worktree::all(folder).into_iter().map(|t| t.0).find(has))
}

/// Keeps the folder in the app's settings, or says why it cannot be shown: `not-git` or `no-lastro`.
pub fn choose(settings: &Path, folder: &Path) -> Fail<Result<(), &'static str>> {
    if ui::repository(folder).is_none() {
        return Ok(Err("not-git"));
    }
    if workspace(folder).is_none() {
        return Ok(Err("no-lastro"));
    }
    keep(settings, "repository", text(folder).into())?;
    Ok(Ok(()))
}

/// The folder kept, while it is there. None: the app asks for one.
pub fn chosen(settings: &J) -> Option<PathBuf> {
    Some(PathBuf::from(settings.s("repository"))).filter(|p| !p.as_os_str().is_empty() && p.is_dir())
}

/// The app's settings; none yet, or a file that cannot be read, is an empty object.
pub fn settings(file: &Path) -> J {
    read_json(file).ok().filter(J::is_object).unwrap_or_else(|| json!({}))
}

pub fn keep(file: &Path, key: &str, value: J) -> Fail<()> {
    let mut all = settings(file);
    all.put(key, value);
    write_json(file, &all)
}

// The review server -------------------------------------------------------------------------------------------------

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Found {
    Nobody,
    ThisRepository,
    OtherRepository,
    OtherProgram,
}

/// Who answers on the persistent server's port, and the repository it serves when that is another one.
pub fn look(folder: &Path, port: u16) -> (Found, String) {
    // Windows takes two seconds to say nobody listens; whoever does is connected at once.
    if TcpStream::connect_timeout(&SocketAddr::from((Ipv4Addr::LOCALHOST, port)), Duration::from_millis(500)).is_err() {
        return (Found::Nobody, String::new());
    }
    // A busy machine answers late: that is not another program.
    let said = drive::request("GET", &format!("http://127.0.0.1:{port}/api/hub"), &J::Null, None, Duration::from_secs(10));
    let said = said.ok().filter(|(status, _)| *status == 200).and_then(|(_, body)| serde_json::from_str::<J>(&body).ok()).unwrap_or_default();
    if !said.filled("hub") {
        return (Found::OtherProgram, String::new());
    }
    // Windows paths are the same whatever their case.
    let same = |a: &str, b: &str| if cfg!(windows) { a.eq_ignore_ascii_case(b) } else { a == b };
    match ui::repository(folder) {
        Some(ours) if same(&text(&ours), said.s("repo")) => (Found::ThisRepository, String::new()),
        _ => (Found::OtherRepository, said.s("repo").trim_end_matches(".git").trim_end_matches(['/', '\\']).into()),
    }
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Server {
    Use,
    Start,
    /// The port is busy: the window says by what, and offers to try again.
    Busy(&'static str),
}

pub fn server(found: Found) -> Server {
    match found {
        Found::ThisRepository => Server::Use,
        Found::Nobody => Server::Start,
        Found::OtherRepository => Server::Busy("other-repository"),
        Found::OtherProgram => Server::Busy("other-program"),
    }
}

/// The server died: whether the app starts it again.
pub fn starts_again(started_by_app: bool) -> bool {
    started_by_app
}

/// The person quits: whether the app stops the server. One that was already running is never the app's to stop.
pub fn stops_on_quit(started_by_app: bool) -> bool {
    started_by_app
}

// The window and the tray -------------------------------------------------------------------------------------------

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Window {
    /// Brings the one window to the front as it is: no page is loaded.
    Show,
    Hide,
    Quit,
}

pub fn window(event: &str) -> Fail<Window> {
    Ok(match event {
        "close" => Window::Hide,
        "tray-click" | "open-again" | "menu-open" => Window::Show,
        "quit" => Window::Quit,
        _ => return Err(format!("the window has no event {event}")),
    })
}

/// Whether the app opens its window when it starts.
pub fn opens_window(args: &[String]) -> bool {
    !args.iter().any(|a| a == HIDDEN)
}

/// Whether the app starts with Windows: on until the person turns it off.
pub fn starts_with_windows(settings: &J) -> bool {
    settings.at("startWithWindows").as_bool().unwrap_or(true)
}

// The notices -------------------------------------------------------------------------------------------------------

/// What Windows tells. `waiting` lists the open proposals, `{slug, name, intents, decisions, url}` with how many
/// of each wait for the reviewer; `seen` is how much of each proposal the person was already told of; `screen` is the address the window shows, empty when it is not in sight.
/// Gives `{notices, seen, marked}`, each notice with its `count`.
pub fn notices(seen: &J, waiting: &[J], screen: &str) -> J {
    let (mut told, mut after) = (vec![], json!({}));
    let all = |p: &J| p["intents"].as_u64().unwrap_or(0) + p["decisions"].as_u64().unwrap_or(0);
    for (p, count) in waiting.iter().map(|p| (p, all(p))).filter(|(_, n)| *n > 0) {
        let slug = p.s("slug");
        if count > seen.at(slug).as_u64().unwrap_or(0) && !shows(screen, slug) {
            told.push(p.clone().with("count", count));
        }
        after.put(slug, count);
    }
    json!({ "notices": told, "marked": !after.keys().is_empty(), "seen": after })
}

/// Whether an address of the review app is a page of this proposal.
fn shows(address: &str, slug: &str) -> bool {
    let at = format!("#/proposals/{}", super::share::component(slug));
    address.split_once(&at).is_some_and(|(_, rest)| rest.is_empty() || rest.starts_with(['/', '?']))
}

// The updates -------------------------------------------------------------------------------------------------------

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Update {
    Nothing,
    Ask,
    Install,
    /// The signature does not match: the app stays on the version it has.
    Refuse,
}

/// What to do about a release: `answer` is what the person said, None before they do.
pub fn update(newer: bool, answer: Option<bool>, signature_ok: bool) -> Update {
    match (newer, answer) {
        (true, None) => Update::Ask,
        (true, Some(true)) if signature_ok => Update::Install,
        (true, Some(true)) => Update::Refuse,
        _ => Update::Nothing,
    }
}

/// Whether to look for a new version: when the app opens (None), and a day after the last look.
pub fn checks(since_last: Option<Duration>) -> bool {
    since_last.is_none_or(|d| d >= Duration::from_secs(24 * 3600))
}

// For the proofs ----------------------------------------------------------------------------------------------------

/// `desktop` of the protocol: each rule above by name, for the subjects that check them.
pub fn call(rule: &str, a: &J) -> Fail<J> {
    let file = || super::absolute(a.s("settings"));
    Ok(match rule {
        "choose" => match choose(&file(), &super::absolute(a.s("folder")))? {
            Ok(()) => json!({ "accepted": true }),
            Err(why) => json!({ "accepted": false, "why": why }),
        },
        "chosen" => chosen(&settings(&file())).map(|p| text(&p)).into(),
        "server" => match server(look(&super::absolute(a.s("folder")), a["port"].as_u64().unwrap_or(0) as u16).0) {
            Server::Use => json!({ "does": "use" }),
            Server::Start => json!({ "does": "start" }),
            Server::Busy(by) => json!({ "does": "say", "by": by }),
        },
        "startsAgain" => starts_again(a.filled("startedByApp")).into(),
        "stopsOnQuit" => stops_on_quit(a.filled("startedByApp")).into(),
        "window" => match window(a.s("event"))? {
            Window::Show => "show".into(),
            Window::Hide => "hide".into(),
            Window::Quit => "quit".into(),
        },
        "opensWindow" => opens_window(&a.strs("args")).into(),
        "startsWithWindows" => starts_with_windows(a.at("settings")).into(),
        "hiddenFlag" => HIDDEN.into(),
        "notices" => notices(a.at("seen"), a.list("waiting"), a.s("screen")),
        "update" => match update(a.filled("newer"), a["answer"].as_bool(), a.filled("signatureOk")) {
            Update::Nothing => "nothing".into(),
            Update::Ask => "ask".into(),
            Update::Install => "install".into(),
            Update::Refuse => "refuse".into(),
        },
        "checks" => checks(a["hours"].as_u64().map(|h| Duration::from_secs(h * 3600))).into(),
        _ => return Err(format!("the desktop app has no rule {rule}")),
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_proposal_is_told_of_once_and_again_when_more_waits() {
        let p = |slug: &str, count: u32| json!({ "slug": slug, "name": slug, "intents": count, "decisions": 0, "url": "" });
        let first = notices(&json!({}), &[p("a", 2), p("b", 0)], "");
        assert_eq!((first.list("notices").len(), &first["seen"], first.filled("marked")), (1, &json!({ "a": 2 }), true));
        assert!(notices(&first["seen"], &[p("a", 2)], "").list("notices").is_empty());
        assert_eq!(notices(&first["seen"], &[p("a", 3)], "http://x/w/t/#/proposals/ab").list("notices").len(), 1);
        // On that proposal's page it counts as seen, with no notice then or later.
        let on = notices(&first["seen"], &[p("a", 3)], "http://x/w/t/#/proposals/a/intents");
        assert!(on.list("notices").is_empty() && on["seen"] == json!({ "a": 3 }));
        assert!(!notices(&on["seen"], &[p("a", 0)], "").filled("marked"));
    }
}
