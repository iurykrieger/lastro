//! Pictures of the review app's pages, taken with a browser already installed on this machine (Chrome, Edge or
//! Chromium). It is driven over its debugging socket: a random port of 127.0.0.1 at an address only this process can
//! read, open while the pictures are taken. Lastro installs no browser.

use super::{drive::stop, env, program, write};
use crate::js::{json, Get, Set, J};
use crate::pipeline::{bundle::decode, Fail};
use std::io::{Read, Write};
use std::net::TcpStream;
use std::path::{Path, PathBuf};
use std::process::{Child, Stdio};
use std::time::{Duration, Instant};

/// The width of a phone, in CSS pixels, and the pixels drawn for each.
const WIDTH: u32 = 390;
const SCALE: u32 = 2;
const WAIT: Duration = Duration::from_secs(30);

/// An installed Chrome, Edge or Chromium. LASTRO_CHROME names one by its path, or says "none".
pub fn find() -> Option<PathBuf> {
    if let Some(named) = env("LASTRO_CHROME") {
        return Some(PathBuf::from(named)).filter(|p| p.is_file());
    }
    let all: Vec<PathBuf> = if cfg!(windows) {
        let roots = ["ProgramFiles", "ProgramFiles(x86)", "LOCALAPPDATA"].into_iter().filter_map(env);
        roots.flat_map(|d| ["Google/Chrome/Application/chrome.exe", "Microsoft/Edge/Application/msedge.exe", "Chromium/Application/chrome.exe"].map(|a| Path::new(&d).join(a))).collect()
    } else if cfg!(target_os = "macos") {
        ["Google Chrome", "Microsoft Edge", "Chromium"].map(|a| format!("/Applications/{a}.app/Contents/MacOS/{a}").into()).to_vec()
    } else {
        ["google-chrome", "google-chrome-stable", "chromium", "chromium-browser", "microsoft-edge", "microsoft-edge-stable"].into_iter().filter_map(super::reviewer::on_path).collect()
    };
    all.into_iter().find(|p| p.is_file())
}

/// A WebSocket to a server on this machine, as a client: texts only.
struct Socket(TcpStream);

impl Socket {
    fn open(port: u16, path: &str) -> Fail<Socket> {
        let fail = |e: std::io::Error| format!("cannot reach the browser: {e}");
        let mut s = TcpStream::connect(("127.0.0.1", port)).map_err(fail)?;
        s.set_read_timeout(Some(WAIT + Duration::from_secs(5))).map_err(fail)?;
        s.set_nodelay(true).map_err(fail)?;
        write!(s, "GET {path} HTTP/1.1\r\nHost: 127.0.0.1:{port}\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Key: bGFzdHJvLWNhcHR1cmUtMQ==\r\nSec-WebSocket-Version: 13\r\n\r\n").map_err(fail)?;
        let (mut head, mut b) = (vec![], [0u8]);
        while !head.ends_with(b"\r\n\r\n") {
            s.read_exact(&mut b).map_err(fail)?;
            head.push(b[0]);
        }
        if !head.starts_with(b"HTTP/1.1 101") {
            return Err("the browser refused the connection".into());
        }
        Ok(Socket(s))
    }

    /// One frame. A client masks what it sends; a mask of zeros leaves the bytes as they are.
    fn frame(&mut self, kind: u8, data: &[u8]) -> std::io::Result<()> {
        let mut f = vec![0x80 | kind];
        match data.len() {
            n if n < 126 => f.push(0x80 | n as u8),
            n if n < 65_536 => {
                f.push(0x80 | 126);
                f.extend((n as u16).to_be_bytes());
            }
            n => {
                f.push(0x80 | 127);
                f.extend((n as u64).to_be_bytes());
            }
        }
        f.extend([0; 4]);
        f.extend(data);
        self.0.write_all(&f)
    }

    fn read(&mut self) -> std::io::Result<String> {
        let mut text = vec![];
        loop {
            let mut h = [0u8; 2];
            self.0.read_exact(&mut h)?;
            let mut n = u64::from(h[1] & 0x7f);
            if n == 126 {
                let mut l = [0u8; 2];
                self.0.read_exact(&mut l)?;
                n = u64::from(u16::from_be_bytes(l));
            } else if n == 127 {
                let mut l = [0u8; 8];
                self.0.read_exact(&mut l)?;
                n = u64::from_be_bytes(l);
            }
            let mut data = vec![];
            if (&mut self.0).take(n).read_to_end(&mut data)? as u64 != n {
                return Err(std::io::ErrorKind::UnexpectedEof.into());
            }
            match h[0] & 0x0f {
                8 => return Err(std::io::ErrorKind::ConnectionAborted.into()),
                9 => self.frame(10, &data)?,
                10 => {}
                _ => {
                    text.extend(data);
                    if h[0] & 0x80 != 0 {
                        return Ok(String::from_utf8_lossy(&text).into_owned());
                    }
                }
            }
        }
    }
}

pub struct Browser {
    child: Child,
    profile: PathBuf,
    socket: Option<Socket>,
    last: u64,
}

impl Browser {
    pub fn open(exe: &Path) -> Fail<Browser> {
        let profile = std::env::temp_dir().join(format!("lastro-share-{}-{:x}", std::process::id(), std::time::UNIX_EPOCH.elapsed().map_or(0, |d| d.as_nanos())));
        std::fs::create_dir_all(&profile).map_err(|e| format!("{}: {e}", profile.display()))?;
        let mut c = program(exe);
        c.args(["--headless=new", "--remote-debugging-port=0", "--no-first-run", "--no-default-browser-check", "--hide-scrollbars", "--disable-gpu"]);
        c.arg(format!("--user-data-dir={}", profile.display()));
        #[cfg(unix)]
        {
            std::os::unix::process::CommandExt::process_group(&mut c, 0);
            // Chromium refuses its sandbox to root.
            if std::os::unix::fs::MetadataExt::uid(&std::fs::metadata(&profile).map_err(|e| e.to_string())?) == 0 {
                c.arg("--no-sandbox");
            }
        }
        let child = c.stdin(Stdio::null()).stdout(Stdio::null()).stderr(Stdio::null()).spawn().map_err(|e| format!("cannot start {}: {e}", exe.display()))?;
        let mut b = Browser { child, profile, socket: None, last: 0 };
        let start = Instant::now();
        // The browser writes its port and its address there once it listens.
        let (port, path) = loop {
            let said = std::fs::read_to_string(b.profile.join("DevToolsActivePort")).unwrap_or_default();
            if let Some((port, path)) = said.trim().split_once('\n').and_then(|(p, a)| Some((p.trim().parse::<u16>().ok()?, a.trim().to_string()))) {
                break (port, path);
            }
            if start.elapsed() > WAIT || !matches!(b.child.try_wait(), Ok(None)) {
                return Err("the browser stopped".into());
            }
            std::thread::sleep(Duration::from_millis(20));
        };
        b.socket = Some(Socket::open(port, &path)?);
        Ok(b)
    }

    fn call(&mut self, method: &str, params: J, session: &str) -> Fail<J> {
        self.last += 1;
        let id = self.last;
        let s = self.socket.as_mut().ok_or("the browser stopped")?;
        let message = json!({ "id": id, "method": method, "params": params }).with_if(!session.is_empty(), "sessionId", session);
        let gone = |e: std::io::Error| format!("the browser did not answer {method}: {e}");
        s.frame(1, message.to_string().as_bytes()).map_err(gone)?;
        loop {
            let m: J = serde_json::from_str(&s.read().map_err(gone)?).unwrap_or_default();
            if m.at("id").as_u64() == Some(id) {
                return if m.has("error") { Err(m["error"].s("message").into()) } else { Ok(m.at("result").clone()) };
            }
        }
    }

    /// Draws the page's share card to a file; false when the page has nothing to draw.
    pub fn shot(&mut self, url: &str, out: &Path) -> Fail<bool> {
        let target = self.call("Target.createTarget", json!({ "url": "about:blank" }), "")?["targetId"].clone();
        let done = self.draw(&target, url, out);
        let _ = self.call("Target.closeTarget", json!({ "targetId": target }), "");
        done
    }

    fn draw(&mut self, target: &J, url: &str, out: &Path) -> Fail<bool> {
        let session = self.call("Target.attachToTarget", json!({ "targetId": target, "flatten": true }), "")?.s("sessionId").to_string();
        self.call("Emulation.setDeviceMetricsOverride", json!({ "width": WIDTH, "height": 844, "deviceScaleFactor": SCALE, "mobile": true }), &session)?;
        self.call("Page.navigate", json!({ "url": url }), &session)?;
        // The page says when its card is drawn (data-share-ready "true") or cannot be ("false").
        let ready = format!(
            "new Promise((ok) => {{ const end = Date.now() + {}; (function look() {{
              const e = document.querySelector('[data-share-ready]');
              if (e && e.dataset.shareReady === 'true') {{ const r = e.getBoundingClientRect(); return ok({{ x: r.x, y: r.y, width: r.width, height: r.height }}); }}
              if ((e && e.dataset.shareReady === 'false') || Date.now() > end) return ok(null);
              setTimeout(look, 50);
            }})(); }})",
            WAIT.as_millis()
        );
        let r = self.call("Runtime.evaluate", json!({ "expression": ready, "awaitPromise": true, "returnByValue": true }), &session)?;
        let area = r.at("result").at("value");
        if area.is_null() {
            return Ok(false);
        }
        let shot = self.call("Page.captureScreenshot", json!({ "format": "png", "captureBeyondViewport": true, "clip": area.clone().with("scale", 1) }), &session)?;
        write(out, decode(shot.s("data")).ok_or("the picture is not base64")?)?;
        Ok(true)
    }
}

impl Drop for Browser {
    fn drop(&mut self) {
        let asked = self.socket.is_some() && self.call("Browser.close", json!({}), "").is_ok();
        let start = Instant::now();
        while asked && start.elapsed() < Duration::from_secs(5) && matches!(self.child.try_wait(), Ok(None)) {
            std::thread::sleep(Duration::from_millis(10));
        }
        stop(&mut self.child);
        // The browser's last files may still be locked for a moment on Windows.
        for _ in 0..10 {
            if std::fs::remove_dir_all(&self.profile).is_ok() || !self.profile.exists() {
                break;
            }
            std::thread::sleep(Duration::from_millis(200));
        }
    }
}
