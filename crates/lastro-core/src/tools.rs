//! Z3, cvc5 and Lean 4 on this machine: the exact releases Lastro pins, installed once per machine and version outside
//! any repository, and run on the scripts the engine writes. Native only: a browser enumerates and nothing else.

use crate::choose::TOOLS;
use crate::oracle::Script;
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use std::io::{Read, Write};
use std::path::{Component, Path, PathBuf};
use std::process::{Command, Stdio};
use std::time::{Duration, Instant};

/// One pinned download.
#[derive(Debug, Clone, Deserialize, Serialize)]
pub struct Release {
    pub tool: String,
    pub version: String,
    pub url: String,
    pub sha256: String,
}

const Z3: &str = "5.5.0";
const CVC5: &str = "1.5.0";
const LEAN: &str = "4.37.1";

/// (platform, the file of each tool and its SHA-256).
#[rustfmt::skip]
const PINNED: [(&str, [(&str, &str); 3]); 6] = [
    ("windows-x86_64", [
        ("win_amd64", "da263914d924fae7893d4c85a6fcecfe5fd114a6db44919d38ed7b7ff7efef5c"),
        ("Win64-x86_64", "0a7a62acbe96f09834ff1b537594a7d459ad96db0cd722eaf85456515ad80043"),
        ("windows", "a1e619c20898254ca487566410ff56fcaf896c8ce7e93a6dcd73119dcd66bdc1"),
    ]),
    // Lean has no Windows build for ARM: Windows runs the x86-64 one.
    ("windows-aarch64", [
        ("win_arm64", "bbd26dcdadf3e40f234fa51680298602831746741edb5346a55b6ee898d2834a"),
        ("Win64-arm64", "ecb6ba6cb7b7081ed19029793eb8f08e7d74874f2fbfe51ce06fa224c2551cab"),
        ("windows", "a1e619c20898254ca487566410ff56fcaf896c8ce7e93a6dcd73119dcd66bdc1"),
    ]),
    ("linux-x86_64", [
        ("manylinux_2_27_x86_64", "fd14a8733748c4e5a6f8aa458ab592753436c97ee0900a17bcfd6f618bc7d060"),
        ("Linux-x86_64", "1627d6a1debbb64d1f7ae3659233d8e14e1ac53db22c1f4e5663da8972ddd6a6"),
        ("linux", "dd354d8f12414de3ca9c53290c70c38f4272bd6d6c9b659da24fd3438873bea1"),
    ]),
    ("linux-aarch64", [
        ("manylinux_2_38_aarch64", "c5b8e9128dc835a341ab603541e8439af2c8643ee90900f77dc37e8edd6442f4"),
        ("Linux-arm64", "c45433d352b5ca1af8ccbccd222cc2e2fa4e7b0d83a7a86372e02e2d49883f7e"),
        ("linux_aarch64", "58a922df91f3ffb084639f0cacc2cf370716c520a41d26c2a4da7e22fc31078f"),
    ]),
    ("macos-aarch64", [
        ("macosx_13_0_arm64", "e891d3a0e31f5899d3beed8345b4565787cb59d9e2bb205ec86a776674096e89"),
        ("macOS-arm64", "6958a0816f2dffda05ba1fa576e4614fceeaf58651132c5e5100860f304694de"),
        ("darwin_aarch64", "0df6123af7fc756bd9f5688afebf700f1bf6412d997e581b27e341afb45c8a75"),
    ]),
    ("macos-x86_64", [
        ("macosx_13_0_x86_64", "a48f023c77cbd15a9b1a91289e72a4cf186670478a06434e1bc77c98c76b2374"),
        ("macOS-x86_64", "5eafe31654d60024bc8c125241a21ed815acffcf996cbadb894530773e9637c1"),
        ("darwin", "ec5de78c1ee5749b68de230e7181211d99ab79517b674d63f05ddeee94682b27"),
    ]),
];

/// What this machine needs: the pinned releases, or the ones a mirror's list names (`$LASTRO_TOOLS_LIST`, JSON).
pub fn releases() -> Result<Vec<Release>, String> {
    if let Some(list) = std::env::var_os("LASTRO_TOOLS_LIST").filter(|p| !p.is_empty()) {
        let text = std::fs::read_to_string(&list).map_err(|e| format!("LASTRO_TOOLS_LIST: {e}"))?;
        return serde_json::from_str(&text).map_err(|e| format!("LASTRO_TOOLS_LIST: {e}"));
    }
    let here = format!("{}-{}", std::env::consts::OS, std::env::consts::ARCH);
    let Some((_, [z3, cvc5, lean])) = PINNED.iter().find(|p| p.0 == here) else { return Err(format!("Lastro has no Z3, cvc5 and Lean for {here}")) };
    let one = |tool: &str, version: &str, url: String, sha: &str| Release { tool: tool.into(), version: version.into(), url, sha256: sha.into() };
    Ok(vec![
        one("z3", Z3, format!("https://github.com/Z3Prover/z3/releases/download/z3-{Z3}/z3_solver-{Z3}.0-py3-none-{}.whl", z3.0), z3.1),
        one("cvc5", CVC5, format!("https://github.com/cvc5/cvc5/releases/download/cvc5-{CVC5}/cvc5-{}-static.zip", cvc5.0), cvc5.1),
        one("lean", LEAN, format!("https://github.com/leanprover/lean4/releases/download/v{LEAN}/lean-{LEAN}-{}.tar.zst", lean.0), lean.1),
    ])
}

/// Where the tools live: `$LASTRO_TOOLS`, or `.lastro/tools` in the user's home.
pub fn root() -> Result<PathBuf, String> {
    let var = |k: &str| std::env::var_os(k).filter(|v| !v.is_empty()).map(PathBuf::from);
    var("LASTRO_TOOLS").or_else(|| Some(var("HOME").or_else(|| var("USERPROFILE"))?.join(".lastro").join("tools"))).ok_or_else(|| "no home directory for the tools: set LASTRO_TOOLS".into())
}

fn folder(r: &Release) -> Result<PathBuf, String> {
    Ok(root()?.join(format!("{}-{}", r.tool, r.version)))
}

fn program(r: &Release) -> Result<PathBuf, String> {
    Ok(folder(r)?.join("bin").join(format!("{}{}", r.tool, std::env::consts::EXE_SUFFIX)))
}

pub fn missing() -> Result<Vec<Release>, String> {
    let mut out = vec![];
    for r in releases()? {
        if !program(&r)?.is_file() {
            out.push(r);
        }
    }
    Ok(out)
}

/// What `prove` and `regress` say when a tool is not there.
pub fn missing_message(missing: &[Release]) -> Option<String> {
    let names: Vec<String> = missing.iter().map(|r| format!("{} {}", r.tool, r.version)).collect();
    (!names.is_empty()).then(|| format!("Lastro needs {} on this machine and proves nothing without it: run `lastro init` to install it.", names.join(", ")))
}

/// Installs what is missing and returns it. A download that fails, or is not the pinned file, leaves nothing behind.
pub fn install(say: &(dyn Fn(&str) + Sync)) -> Result<Vec<Release>, String> {
    let all = missing()?;
    let results: Vec<Result<(), String>> = std::thread::scope(|s| {
        let running: Vec<_> = all.iter().map(|r| s.spawn(move || install_one(r, say).map_err(|e| format!("{} {} was not installed: {e}", r.tool, r.version)))).collect();
        running.into_iter().map(|t| t.join().unwrap_or_else(|_| Err("the installer stopped".into()))).collect()
    });
    let failed: Vec<String> = results.into_iter().filter_map(Result::err).collect();
    if failed.is_empty() { Ok(all) } else { Err(failed.join("\n")) }
}

fn install_one(r: &Release, say: &(dyn Fn(&str) + Sync)) -> Result<(), String> {
    let target = folder(r)?;
    let work = root()?.join(format!(".{}-{}-{}", r.tool, r.version, std::process::id()));
    std::fs::create_dir_all(&work).map_err(|e| format!("{}: {e}", work.display()))?;
    let done = (|| {
        let archive = work.join("archive");
        say(&format!("downloading {} {} from {}", r.tool, r.version, r.url));
        let curl = Command::new("curl").args(["-fsSL", "--retry", "2", "-o"]).arg(&archive).arg(&r.url).stdin(Stdio::null()).output();
        let curl = curl.map_err(|e| format!("curl did not start: {e}"))?;
        if !curl.status.success() {
            return Err(format!("the download failed: {}", String::from_utf8_lossy(&curl.stderr).trim()));
        }
        let found = sha256(&archive)?;
        if found != r.sha256 {
            return Err(format!("the file at {} is not the one Lastro pins (SHA-256 {found}, expected {})", r.url, r.sha256));
        }
        say(&format!("unpacking {} {}", r.tool, r.version));
        let files = work.join("files");
        unpack(r, &archive, &files)?;
        let name = format!("{}{}", r.tool, std::env::consts::EXE_SUFFIX);
        if !files.join("bin").join(&name).is_file() {
            return Err(format!("{} has no bin/{name}", r.url));
        }
        // In place at once: a folder with this name is always complete. Another process may have won.
        std::fs::rename(&files, &target).or_else(|e| if target.is_dir() { Ok(()) } else { Err(e.to_string()) })
    })();
    let _ = std::fs::remove_dir_all(&work);
    done
}

fn sha256(file: &Path) -> Result<String, String> {
    let mut f = std::fs::File::open(file).map_err(|e| e.to_string())?;
    let (mut hash, mut block) = (Sha256::new(), vec![0; 1 << 20]);
    loop {
        match f.read(&mut block).map_err(|e| e.to_string())? {
            0 => return Ok(hash.finalize().iter().map(|b| format!("{b:02x}")).collect()),
            n => hash.update(&block[..n]),
        }
    }
}

/// Where a file of an archive goes, or None for what the tool does not need: checking a proof takes Lean, its shared
/// libraries and its core modules, a quarter of what the archive holds.
fn wanted(tool: &str, path: &Path) -> Option<PathBuf> {
    let parts: Vec<&str> = path.components().map(|c| if let Component::Normal(x) = c { x.to_str() } else { None }).collect::<Option<_>>()?;
    let file = *parts.last()?;
    let exe = file == tool || file == format!("{tool}.exe");
    if exe && parts.len() >= 2 && parts[parts.len() - 2] == "bin" {
        return Some(Path::new("bin").join(file));
    }
    if tool != "lean" {
        return None;
    }
    let inside: PathBuf = parts[1..].iter().collect();
    let library = file.ends_with(".dll") || file.ends_with(".dylib") || file.ends_with(".so") || file.contains(".so.");
    if library && !file.contains("LLVM") && !file.contains("clang") {
        return Some(inside);
    }
    let core = parts.get(1..3) == Some(&["lib", "lean"]) && parts.get(3).is_some_and(|x| matches!(x.split('.').next(), Some("Init" | "Std")));
    (core && file.contains(".olean")).then_some(inside)
}

fn unpack(r: &Release, archive: &Path, to: &Path) -> Result<(), String> {
    let fail = |e: &dyn std::fmt::Display| format!("the archive does not open: {e}");
    let file = std::io::BufReader::new(std::fs::File::open(archive).map_err(|e| e.to_string())?);
    if r.url.ends_with(".tar.zst") {
        let plain = ruzstd::decoding::StreamingDecoder::new(file).map_err(|e| fail(&e))?;
        let mut tar = tar::Archive::new(plain);
        for entry in tar.entries().map_err(|e| fail(&e))? {
            let mut entry = entry.map_err(|e| fail(&e))?;
            let Some(place) = entry.path().ok().and_then(|p| wanted(&r.tool, &p)) else { continue };
            if entry.header().entry_type().is_dir() {
                continue;
            }
            let place = to.join(place);
            std::fs::create_dir_all(place.parent().expect("a folder")).map_err(|e| e.to_string())?;
            entry.unpack(&place).map_err(|e| fail(&e))?;
        }
        return Ok(());
    }
    let mut zip = zip::ZipArchive::new(file).map_err(|e| fail(&e))?;
    for i in 0..zip.len() {
        let mut entry = zip.by_index(i).map_err(|e| fail(&e))?;
        let Some(place) = entry.enclosed_name().and_then(|p| wanted(&r.tool, &p)) else { continue };
        let place = to.join(place);
        std::fs::create_dir_all(place.parent().expect("a folder")).map_err(|e| e.to_string())?;
        let mut out = std::fs::File::create(&place).map_err(|e| e.to_string())?;
        std::io::copy(&mut entry, &mut out).map_err(|e| fail(&e))?;
        #[cfg(unix)]
        {
            use std::os::unix::fs::PermissionsExt;
            std::fs::set_permissions(&place, std::fs::Permissions::from_mode(0o755)).map_err(|e| e.to_string())?;
        }
    }
    Ok(())
}

/// How much work a solver may spend on one script. Counted in its own steps, not in time, so that every machine gets
/// the same answer.
const Z3_LIMIT: &str = "rlimit=40000000";
const CVC5_LIMIT: &str = "--rlimit=2000000";
/// Only for a tool that hangs.
const HANGS: Duration = Duration::from_secs(300);

/// What each tool prints for its script, all at once.
pub fn run(scripts: &[Script]) -> Result<Vec<String>, String> {
    if let Some(message) = missing_message(&missing()?) {
        return Err(message);
    }
    let releases = releases()?;
    let one = |s: &Script| -> Result<String, String> {
        let Some(r) = releases.iter().find(|r| r.tool == s.tool && TOOLS.contains(&s.tool.as_str())) else { return Err(format!("no tool is called {}", s.tool)) };
        run_one(&s.tool, &program(r)?, &s.script).map_err(|e| format!("{}: {e}", s.tool))
    };
    let at_once = std::thread::available_parallelism().map_or(2, |n| n.get());
    let mut out = vec![];
    for some in scripts.chunks(at_once) {
        let answers: Vec<_> = std::thread::scope(|t| some.iter().map(|s| t.spawn(move || one(s))).collect::<Vec<_>>().into_iter().map(|h| h.join().unwrap_or_else(|_| Err("a solver's thread stopped".into()))).collect());
        for a in answers {
            out.push(a?);
        }
    }
    Ok(out)
}

fn run_one(tool: &str, program: &Path, script: &str) -> std::io::Result<String> {
    static NEXT: std::sync::atomic::AtomicU32 = std::sync::atomic::AtomicU32::new(0);
    let mut command = Command::new(program);
    let mut file = None;
    match tool {
        "z3" => command.args(["-in", "-smt2", Z3_LIMIT]),
        "cvc5" => command.args(["--lang=smt2", CVC5_LIMIT]),
        _ => {
            // Lean reads a file, and names it in what it prints.
            let folder = std::env::temp_dir().join(format!("lastro-{}-{}", std::process::id(), NEXT.fetch_add(1, std::sync::atomic::Ordering::Relaxed)));
            std::fs::create_dir_all(&folder)?;
            std::fs::write(folder.join("clause.lean"), script)?;
            command.arg("clause.lean").current_dir(&folder);
            file = Some(folder);
            &mut command
        }
    };
    let input = if file.is_none() { script.to_string() } else { String::new() };
    let answer = talk(command, input);
    if let Some(folder) = file {
        let _ = std::fs::remove_dir_all(folder);
    }
    answer
}

fn talk(mut command: Command, input: String) -> std::io::Result<String> {
    let mut child = command.stdin(Stdio::piped()).stdout(Stdio::piped()).stderr(Stdio::piped()).spawn()?;
    let (mut stdin, stdout, stderr) = (child.stdin.take().expect("piped"), child.stdout.take().expect("piped"), child.stderr.take().expect("piped"));
    let write = std::thread::spawn(move || drop(stdin.write_all(input.as_bytes())));
    let read = |mut from: Box<dyn Read + Send>| {
        std::thread::spawn(move || {
            let mut bytes = vec![];
            let _ = from.read_to_end(&mut bytes);
            String::from_utf8_lossy(&bytes).into_owned()
        })
    };
    let (out, err) = (read(Box::new(stdout)), read(Box::new(stderr)));
    let start = Instant::now();
    while child.try_wait()?.is_none() {
        if start.elapsed() > HANGS {
            child.kill()?;
            child.wait()?;
            return Ok("timeout".into());
        }
        std::thread::sleep(Duration::from_millis(2));
    }
    let _ = write.join();
    Ok(out.join().unwrap_or_default() + &err.join().unwrap_or_default())
}
