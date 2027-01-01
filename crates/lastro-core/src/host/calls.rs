//! The calls of an SDK that need the machine: the workspace's files, its configuration, the review app's API, the scan of
//! a repository. Only the program answers them (`lastro engine`); the engine compiled to WASM has the others alone (see
//! `crate::pipeline::calls`).

use super::evidence::{self, Context};
use super::pairs::{files_matching, jobs, Answers};
use super::runner::Code;
use super::workspace::{stage_record, Workspace};
use super::{absolute, capture, config, desktop, drive, read_text, reviewer, scan, share, text, ui, write};
use crate::js::{json, Get, Set, J};
use crate::pipeline::bundle::{decode, encode, File};
use crate::pipeline::calls::Args;
use crate::pipeline::derive::is_machine;
use crate::pipeline::{proposal, prove, Fail};
use std::path::{Path, PathBuf};

/// Answers a call; None when it is not one of these.
pub fn call(name: &str, args: &[J]) -> Option<Fail<J>> {
    let a = Args(args.to_vec());
    let path = |i: usize| absolute(a.s(i));
    Some(match name {
        "workspace" => workspace(&Workspace::open(&path(0)), a.s(1), &Args(args.iter().skip(2).cloned().collect())),
        "readConfig" => config::read(a.s(0)).map(|(c, w)| json!({ "config": c, "warnings": w })),
        "setConfig" => config::set(a.s(0), a.s(1), a.j(2)).map(J::from),
        "initialConfig" => Ok(config::initial(a.j(0).s("language"), a.j(0).at("approvals").as_u64().unwrap_or(1), a.j(0).at("submitterCanApprove") != &json!(false)).into()),
        "reviewApi" => ui::Site::with(&path(0), a.j(1).has("reviewer").then(|| a.j(1).clone())).answer(a.s(2), a.s(3), a.j(4)),
        "findReviewer" => Ok(reviewer::find()),
        "findOnWindowsPath" => {
            let env = a.j(1);
            let get = |name: &str| env.keys().into_iter().find(|k| k.eq_ignore_ascii_case(name)).map(|k| env.s(&k).to_string());
            Ok(reviewer::on_windows_path(a.s(0), &get("PATH").unwrap_or_default(), get("PATHEXT").as_deref()).map_or("".into(), |p| text(&p)).into())
        }
        // What the review server starts with, and its two rules, for tests.
        "uiDefaults" => Ok(json!({ "port": ui::PORT, "idleMs": ui::IDLE, "hubPort": ui::hub_port() })),
        "uiPort" => ui::first_free(a.j(0).as_u64().unwrap_or(0) as u16),
        "uiIdle" => Ok(ui::expired(std::time::Duration::from_millis(a.j(0).as_u64().unwrap_or(0)), std::time::Duration::from_millis(ui::IDLE)).into()),
        // The rules the desktop app runs.
        "desktop" => desktop::call(a.s(0), a.j(1)),
        "findBrowser" => Ok(capture::find().map(|p| text(&p)).into()),
        "scanRepo" => {
            let o = a.j(1);
            let most = |k: &str| o.at(k).as_u64().map(|n| n as usize);
            scan::scan(&path(0), &scan::Options { scope: o.strs("scope"), max_commits: most("maxCommits"), since: o.at("since").as_str().map(String::from), max_files: most("maxFiles") })
        }
        "excerptsOf" => Ok(scan::excerpts(&path(0), a.j(1), a.j(2).as_u64().map(|n| n as usize)).into()),
        "shareBase" => share::base(a.s(0), a.j(1).as_str()).map(|b| json!({ "url": b.url, "onlyThisComputer": b.only_here })),
        "recordDocument" => share::record(a.j(0), a.s(1)),
        "shareDocument" => {
            let base = share::Base { url: a.j(2).s("url").into(), only_here: a.j(2).filled("onlyThisComputer") };
            let ws = Workspace::open(&path(0));
            // A picture that stands for every one the app would draw, for tests; else none is drawn.
            match a.j(4).as_str() {
                Some(picture) => share::document(&ws, a.j(1), &base, Some(&mut |_, out, _| std::fs::copy(picture, out).is_ok()), None),
                None => share::document(&ws, a.j(1), &base, None, Some(a.j(3).as_str().unwrap_or(share::NO_BROWSER).into())),
            }
        }
        "proofsAsked" => asked(a.s(0), a.s(1)),
        "takeSnapshots" => snapshots(&Workspace::open(&path(0)), a.j(1), a.s(2)),
        "drive" => Ok(drive::proof(a.j(0), a.j(1), &Workspace::open(&path(2)))),
        "resolveJobs" => jobs(a.j(0).as_str(), a.j(1).as_u64(), a.j(2).as_u64()).map(J::from),
        "filesMatching" => Ok(files_matching(&path(0), a.s(1)).into()),
        "stageRecord" => Ok(stage_record(a.j(0), a.j(1), a.s(2)).into()),
        _ => return None,
    })
}

/// What a test of the application checks: the proofs `id` names, with their models and subjects. Without a folder, the
/// workspace is the one of the nearest folder above that has a `.lastro.yaml`.
fn asked(id: &str, dir: &str) -> Fail<J> {
    let here = absolute(".");
    let ws = match dir {
        "" => here.ancestors().map(|d| Workspace::open(&d.join(".lastro"))).find(Workspace::exists).ok_or(format!("no .lastro.yaml in {} nor above it", text(&here)))?,
        dir => Workspace::open(&absolute(dir)),
    };
    let (cfg, features) = (ws.config()?, ws.features()?);
    let set = prove::asked(id, &features)?;
    let (mut models, mut machines) = (json!({}), json!({}));
    for (x, _) in &set {
        let m = cfg["models"].at(x.s("model"));
        if !m.is_null() {
            if is_machine(m) { &mut machines } else { &mut models }.put(x.s("model"), m.clone());
        }
    }
    let proofs: Vec<J> = set.iter().map(|(x, role)| json!({ "proof": x, "role": role })).collect();
    Ok(json!({ "proofs": proofs, "models": models, "machines": machines, "drivers": cfg.at("drivers"), "dir": text(&ws.dir) }))
}

fn snapshots(ws: &Workspace, p: &J, side: &str) -> Fail<J> {
    let cfg = ws.config()?;
    let (subjects, features) = (cfg.at("subjects"), ws.features()?);
    let code = subjects.keys().into_iter().map(|k| Ok((k.clone(), Code::of(&ws.root, &subjects[&k])?))).collect::<Fail<_>>()?;
    let mut cx = Context { ws, models: &cfg["models"], code: &code, drivers: cfg.at("drivers"), features: &features, answers: Answers::new() };
    Ok(proposal::with_status(evidence::take(p, side, &mut cx)?))
}

fn workspace(ws: &Workspace, method: &str, a: &Args) -> Fail<J> {
    let done = |r: Fail<()>| r.map(|()| J::Null);
    let files = |l: &[J]| l.iter().map(|f| Ok(File { path: f.s("path").into(), bytes: decode(f.s("base64")).ok_or("not base64")? })).collect::<Fail<Vec<_>>>();
    Ok(match method {
        // Where its things are.
        "paths" => json!({ "docs": text(&ws.doc("")), "config": text(&ws.config_path()), "root": text(&ws.root) }),
        "exists" => ws.exists().into(),
        "legacy" => ws.legacy().into(),
        "project" => ws.project()?,
        "warnings" => ws.warnings().into(),
        "config" => ws.config()?,
        "models" => ws.models()?,
        "subjects" => ws.subjects()?,
        "writeConfig" => done(ws.write_config(a.j(0).at("models"), a.j(0).at("subjects")))?,
        "writeYaml" => done(write(&ws.config_path(), a.s(0)))?,
        "setConfigKey" => done(ws.set_key(a.s(0), a.j(1)))?,
        "language" => ws.language(),
        "setLanguage" => ws.set_language(a.s(0))?,
        "initDocs" => done(ws.init_docs())?,
        "features" => ws.features()?.into(),
        "writeFeature" => done(ws.write_feature(a.j(0)))?,
        "removeFeature" => done(ws.remove_feature(a.j(0)))?,
        "writeDemonstrations" => done(ws.write_demonstrations(a.j(0), &a.strs(1).iter().map(PathBuf::from).collect::<Vec<_>>()))?,
        "guidesFolder" => ws.guides_folder()?.into(),
        "guides" => guides(&super::resolve(&ws.root, &ws.guides_folder()?))?,
        "proposals" => ws.proposals()?.into(),
        "proposal" => ws.proposal(a.j(0).as_str())?,
        "writeProposal" => ws.write_proposal(a.j(0))?,
        "settleNumbers" => super::numbers::settle(ws)?.into(),
        "proposalFiles" => ws.files_of(a.j(0))?.iter().map(|f| json!({ "path": f.path, "base64": encode(&f.bytes) })).collect(),
        "replaceProposalFiles" => done(ws.replace_files(a.j(0), &files(a.list(1))?))?,
        "stages" => ws.stages(a.j(0)).into(),
        "runs" => ws.runs(a.j(0)).into(),
        "appendRun" => {
            ws.append_run(a.j(0), a.j(1))?;
            ws.runs(a.j(0)).pop().into()
        }
        "demonstrationSet" => ws.demonstrations(a.j(0))?,
        "writeDemonstrationSet" => done(ws.write_demonstration_set(a.j(0), a.j(1)))?,
        "demonstrationSetup" => ws.setup()?,
        "writeDemonstrationSetup" => done(ws.write_setup(a.j(0)))?,
        _ => return Err(format!("a workspace has no {method}")),
    })
}

/// The demonstration guides, `D-<kind>.md`, by kind.
fn guides(folder: &Path) -> Fail<J> {
    let mut out = json!({});
    for f in super::names(folder) {
        if let Some(kind) = f.strip_prefix("D-").and_then(|f| f.strip_suffix(".md")) {
            out.put(kind, read_text(&folder.join(&f))?);
        }
    }
    Ok(out)
}
