//! Asking the AI: the Anthropic API, or a file the calling agent answers. Also how a command stops before its end.

use super::{drive, env, now, read_json, write_json};
use crate::js::{compact, json, Get, Set, J};
use crate::pipeline::ask::Ask;
use crate::pipeline::{language, Fail};
use std::path::Path;
use std::time::Duration;

/// A command that ends early: its exit code and its answer.
#[derive(Debug, PartialEq)]
pub struct Stop {
    pub code: i32,
    pub body: J,
    /// What went wrong, in one text.
    pub said: String,
}

impl Stop {
    pub fn new(code: i32, body: J) -> Self {
        let said = if body.filled("error") { body.s("error") } else { body.s("status") }.to_string();
        Stop { code, body, said }
    }
}

impl From<String> for Stop {
    fn from(e: String) -> Self {
        let body = match e.strip_prefix("Invalid proposal:\n - ") {
            Some(all) => json!({ "status": "refused", "problems": all.split("\n - ").collect::<Vec<_>>() }),
            None => json!({ "error": e }),
        };
        Stop { code: if body.has("problems") { 1 } else { 2 }, body, said: e }
    }
}

/// How the AI is reached: `anthropic`, or `handoff` to the agent that called.
pub fn mode(flag: Option<&str>) -> Fail<&'static str> {
    match flag {
        None if env("ANTHROPIC_API_KEY").is_some() => Ok("anthropic"),
        None | Some("handoff") => Ok("handoff"),
        Some("anthropic") => Ok("anthropic"),
        Some(m) => Err(format!("unknown --llm {m}")),
    }
}

/// The answer to a request. By handoff, the request goes to a file named by its content, and the command stops with
/// code 3 until the answer is next to it; `then` says how to go on.
pub fn ask(dir: &Path, a: &Ask, mode: &str, tag: &str, then: &str) -> Result<J, Stop> {
    let system = language::instructions(a.system, tag);
    if mode == "anthropic" {
        return Ok(anthropic(&system, &a.user, a.schema())?);
    }
    let (id, asked) = a.handoff(&system);
    let file = |kind: &str| dir.join("llm").join(format!("{id}.{kind}.json"));
    let answer = file("answer");
    if answer.exists() {
        return Ok(read_json(&answer)?);
    }
    let request = file("request");
    let mut whole = json!({ "instructions": format!("Act as the system described in \"system\". Read \"user\". Write ONLY a JSON value matching \"schema\" to {}, then {then}.", answer.display()) });
    asked.as_object().into_iter().flatten().for_each(|(k, v)| whole.put(k, v.clone()));
    write_json(&request, &whole)?;
    Err(Stop::new(3, json!({ "status": "needs-llm", "step": a.step, "request": super::text(&request), "answer": super::text(&answer) })))
}

const MODEL: &str = "claude-opus-5-5";

/// The Messages API, with a structured answer. Streamed: a long answer would outlive a plain request.
fn anthropic(system: &str, user: &str, schema: J) -> Fail<J> {
    let key = env("ANTHROPIC_API_KEY").ok_or("--llm anthropic needs ANTHROPIC_API_KEY")?;
    let base = env("ANTHROPIC_BASE_URL").unwrap_or_else(|| "https://api.anthropic.com".into());
    let body = json!({
        "model": MODEL, "max_tokens": 64000, "stream": true, "fallbacks": "default", "thinking": { "type": "adaptive" },
        "output_config": { "effort": "high", "format": { "type": "json_schema", "schema": schema } },
        "system": system, "messages": [{ "role": "user", "content": user }],
    });
    let headers = json!({ "content-type": "application/json", "x-api-key": key, "anthropic-version": "2023-06-01", "anthropic-beta": "server-side-fallback-2026-07-01" });
    let (status, text) = drive::request("POST", &format!("{}/v1/messages", base.trim_end_matches('/')), &headers, Some(&compact(&body)), Duration::from_secs(3600))?;
    if status != 200 {
        let e: J = serde_json::from_str(&text).unwrap_or_default();
        return Err(format!("the Anthropic API answered {status}: {}", if e.at("error").filled("message") { e["error"].s("message") } else { text.trim() }));
    }
    streamed(&text)
}

/// The JSON a stream of events carries.
fn streamed(text: &str) -> Fail<J> {
    let (mut out, mut stop) = (String::new(), String::new());
    for e in text.lines().filter_map(|l| serde_json::from_str::<J>(l.strip_prefix("data:")?).ok()) {
        match e.s("type") {
            "content_block_delta" => out += e.at("delta").s("text"),
            "message_delta" if e.at("delta").has("stop_reason") => stop = e["delta"].s("stop_reason").into(),
            "error" => return Err(format!("the Anthropic API failed: {}", e.at("error").s("message"))),
            _ => {}
        }
    }
    match stop.as_str() {
        "refusal" => Err("Claude declined the request (stop_reason=refusal)".into()),
        "max_tokens" => Err("Claude output was truncated (max_tokens)".into()),
        "" => Err("the Anthropic API ended the answer before its end".into()),
        _ => serde_json::from_str(&out).map_err(|e| format!("Claude's answer is not JSON: {e}")),
    }
}

/// When the file was last written, as an ISO time.
pub fn written_at(p: &Path) -> String {
    std::fs::metadata(p).and_then(|m| m.modified()).map_or_else(|_| now(), super::iso)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_stream_gives_its_json() {
        let s = |stop: &str| format!("event: x\ndata: {{\"type\":\"content_block_delta\",\"delta\":{{\"type\":\"text_delta\",\"text\":\"{{\\\"a\\\":\"}}}}\n\ndata: {{\"type\":\"content_block_delta\",\"delta\":{{\"text\":\"1}}\"}}}}\ndata: {{\"type\":\"message_delta\",\"delta\":{{\"stop_reason\":\"{stop}\"}}}}\n");
        assert_eq!(streamed(&s("end_turn")), Ok(json!({ "a": 1 })));
        assert!(streamed(&s("max_tokens")).is_err() && streamed("").is_err());
        let refused = Stop::from("Invalid proposal:\n - a\n - b".to_string());
        assert_eq!((refused.code, &refused.body["problems"]), (1, &json!(["a", "b"])));
    }
}
