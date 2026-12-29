//! One review action on a proposal, the same from the command line and from the review app.

use super::ai::Stop;
use super::workspace::Workspace;
use super::{now, read, write};
use crate::js::{json, trim, Get, Set, J};
use crate::pipeline::ask::{recombine, Ask};
use crate::pipeline::calls::review;
use crate::pipeline::proposal::{approve, baseline_of, correct_problem, pending, waive, Review};
use crate::pipeline::Fail;

/// The proposal after an action `{type, ...}`. `ask` reaches the AI, for `recombine` alone.
pub fn act(p: &J, who: &str, a: &J, ask: &mut dyn FnMut(&Ask) -> Result<J, Stop>) -> Result<J, Stop> {
    let said = |a: &J, k: &str| trim(a.s(k)).to_string();
    match a.s("type") {
        // A waiver does not reopen the review: it only records why a regression that cannot run here may be skipped.
        "waive" => return Ok(waive(p, a.s("proof"), who, a.s("reason"), &now())?),
        // The problem is outside what approval binds: it is corrected at any stage.
        "problem" => return Ok(correct_problem(p, who, a.s("text"))?),
        _ => {}
    }
    let mut a = a.clone();
    for k in ["description", "note", "text", "after"] {
        if a.has(k) {
            a.put(k, said(&a, k));
        }
    }
    let kind = a.s("type").to_string();
    match kind.as_str() {
        "approve" if !a.has("intents") => a.put("intents", json!([a["intent"]])),
        "amend" if !a.filled("note") => a.drop_key("note"),
        "reject" if !a.filled("note") => a.put("note", "rejected"),
        "request-changes" if !a.filled("note") => a.put("note", "changes requested"),
        "rewrite" => a.drop_key("name"),
        "recombine" => {
            let how = said(&a, "instructions");
            let out = ask(&recombine(p, a.s("feature"), Some(how.as_str()).filter(|h| !h.is_empty()))?)?;
            a = json!({ "type": "rewrite", "feature": a["feature"], "after": out["after"], "name": out["name"] });
        }
        _ => {}
    }
    Ok(Review::settled(review(p, who, &a)?))
}

/// Copies each after screenshot to its intent's `reference/` folder: the step's reference from now on.
pub fn keep_references(ws: &Workspace, shots: &[String]) -> Fail<()> {
    shots.iter().try_for_each(|r| write(&ws.file(&r.replacen("/after/", "/reference/", 1)), read(&ws.file(r))?))
}

/// Approves a proposal whose review is over, bound to the current features. False when they are not the ones it was
/// read against.
pub fn settle(p: J, features: &[J]) -> Fail<(J, bool)> {
    if !pending(&p).is_empty() || p.filled("hash") {
        return Ok((p, true));
    }
    if baseline_of(features) != p.s("baseline") {
        return Ok((p, false));
    }
    Ok((approve(&p, features)?, true))
}
