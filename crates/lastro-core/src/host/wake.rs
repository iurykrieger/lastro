//! Whether the agent hears about a review: what the Claude Code plugin keeps in `.lastro/plugin/wake.json`
//! (`plugins/lastro/scripts/wake.mjs`), read for the review app.

use super::{iso, read_json};
use crate::js::{json, Get, Set, J};
use std::path::{Path, PathBuf};
use std::time::{Duration, SystemTime};

fn file(dir: &Path) -> PathBuf {
    dir.join("plugin").join("wake.json")
}

fn kept(dir: &Path) -> J {
    // No file: no conversation waited here yet.
    read_json(&file(dir)).unwrap_or_else(|_| json!({}))
}

/// The proposals a running wait covers. A wait whose process died, or from before the last boot, covers none.
fn waiting(w: &J) -> Vec<String> {
    let x = w.at("waiter");
    let runs = x.at("pid").as_u64().and_then(|p| u32::try_from(p).ok()).is_some_and(|pid| x.s("at") >= iso(SystemTime::now() - system::uptime()).as_str() && system::alive(pid));
    if runs { x.strs("proposals").iter().map(|s| s.to_string()).collect() } else { vec![] }
}

/// `{<proposal>: {state, at?}}`. `waiting`: a conversation stopped and the next review action wakes it; `told`: it was
/// told at `at`; `none`: nobody waits.
pub fn states(dir: &Path, proposals: &[J]) -> J {
    let w = kept(dir);
    let (on, mut out) = (waiting(&w), json!({}));
    for id in proposals.iter().map(|p| p.s("id")) {
        let told = w.at("told").s(id);
        out.put(
            id,
            match (on.iter().any(|x| x == id), told) {
                (true, _) => json!({ "state": "waiting" }),
                (_, "") => json!({ "state": "none" }),
                _ => json!({ "state": "told", "at": told }),
            },
        );
    }
    out
}

/// Changes when a page must read the states again. A wait that dies writes no file, so who waits is part of it; and so is the
/// write time, since a state that came and went between two looks may be on a page already.
pub fn look(dir: &Path) -> J {
    let w = kept(dir);
    let written = std::fs::metadata(file(dir)).and_then(|m| m.modified()).ok().map(iso);
    json!([waiting(&w), w.at("told"), written])
}

#[cfg(windows)]
mod system {
    use super::Duration;
    use std::ffi::c_void;

    #[link(name = "kernel32")]
    extern "system" {
        fn OpenProcess(access: u32, inherit: i32, pid: u32) -> *mut c_void;
        fn GetExitCodeProcess(process: *mut c_void, code: *mut u32) -> i32;
        fn CloseHandle(handle: *mut c_void) -> i32;
        fn GetTickCount64() -> u64;
    }

    pub fn uptime() -> Duration {
        // SAFETY: it takes nothing and only reads a clock.
        Duration::from_millis(unsafe { GetTickCount64() })
    }

    pub fn alive(pid: u32) -> bool {
        const QUERY_LIMITED_INFORMATION: u32 = 0x1000;
        const STILL_ACTIVE: u32 = 259;
        const ACCESS_DENIED: i32 = 5;
        // SAFETY: the handle is checked before it is used and closed once; `code` outlives the call.
        unsafe {
            let p = OpenProcess(QUERY_LIMITED_INFORMATION, 0, pid);
            if p.is_null() {
                return std::io::Error::last_os_error().raw_os_error() == Some(ACCESS_DENIED);
            }
            let mut code = 0;
            let read = GetExitCodeProcess(p, &mut code) != 0;
            CloseHandle(p);
            read && code == STILL_ACTIVE
        }
    }
}

#[cfg(unix)]
mod system {
    use super::Duration;

    #[repr(C)]
    struct Timespec {
        sec: i64,
        nsec: i64,
    }

    extern "C" {
        fn kill(pid: i32, signal: i32) -> i32;
        fn clock_gettime(clock: i32, at: *mut Timespec) -> i32;
    }

    /// The clock that counts from the boot, with the time asleep: CLOCK_BOOTTIME on Linux, CLOCK_MONOTONIC on macOS.
    const SINCE_BOOT: i32 = if cfg!(target_os = "macos") { 6 } else { 7 };

    pub fn uptime() -> Duration {
        let mut t = Timespec { sec: 0, nsec: 0 };
        // SAFETY: `t` has the layout of a 64-bit `struct timespec`, the only kind Lastro ships for.
        unsafe { clock_gettime(SINCE_BOOT, &mut t) };
        Duration::new(t.sec.max(0) as u64, t.nsec.clamp(0, 999_999_999) as u32)
    }

    pub fn alive(pid: u32) -> bool {
        const EPERM: i32 = 1;
        // 0 and negative numbers are groups of processes. SAFETY: signal 0 sends nothing, it only asks.
        i32::try_from(pid).is_ok_and(|p| p > 0 && (unsafe { kill(p, 0) } == 0 || std::io::Error::last_os_error().raw_os_error() == Some(EPERM)))
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_wait_counts_while_its_process_runs() {
        let mut ended = std::process::Command::new(std::env::current_exe().unwrap()).arg("--list").stdout(std::process::Stdio::null()).spawn().unwrap();
        let dead = ended.id();
        ended.wait().unwrap();
        drop(ended);
        let w = |pid: u32, at: &str| waiting(&json!({ "waiter": { "pid": pid, "at": at, "proposals": ["P-a"] } }));
        let now = iso(SystemTime::now());
        assert_eq!(w(std::process::id(), &now), ["P-a"]);
        assert!(w(dead, &now).is_empty());
        assert!(w(std::process::id(), "2020-01-01T00:00:00.000Z").is_empty(), "from before the last boot");
        assert!(waiting(&json!({})).is_empty());
    }
}
