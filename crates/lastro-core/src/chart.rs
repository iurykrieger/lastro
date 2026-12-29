//! A state machine as people see it: a Mermaid diagram with one region for the shared state and one per actor, the
//! states an invariant forbids marked and the counterexample's transitions named.

use crate::js::{Get, J};
use crate::lsl::{holds, json, Ctx, Defs, Env, Value};
use crate::machine::{Claim, MachineClause, MachineEvent, MachineModel};
use crate::oracle::{Oracle, Pending};
use std::collections::{BTreeMap, HashMap, HashSet};

/// Max states drawn.
const LIMIT: usize = 100_000;

struct State {
    label: String,
    initial: bool,
    forbidden: bool,
}

struct Region {
    name: String,
    /// The variables it shows.
    vars: Vec<String>,
    /// The actor whose own variables they are; 0 for the shared ones.
    actor: u32,
    states: BTreeMap<String, State>,
    /// Its transitions, by the text that orders them: from, to and event.
    moves: BTreeMap<String, (String, String, String)>,
}

fn text(v: &Value) -> String {
    match v {
        Value::Str(s) => s.clone(),
        v => json(v),
    }
}

/// The last `_<actor>` of a variable's name off.
fn plain(v: &str) -> &str {
    v.rsplit_once('_').filter(|(_, n)| !n.is_empty() && n.bytes().all(|b| b.is_ascii_digit())).map_or(v, |x| x.0)
}

impl Region {
    /// Adds the part of a whole state this region shows, and gives its id.
    fn add(&mut self, s: &Env, initial: bool, forbidden: bool) -> String {
        let values: Vec<&Value> = self.vars.iter().map(|v| &s[v]).collect();
        let id = json(&values);
        let label = || self.vars.iter().zip(&values).map(|(k, v)| format!("{}={}", plain(k), text(v))).collect::<Vec<_>>().join(", ");
        self.states.entry(id.clone()).or_insert_with(|| State { label: label(), initial, forbidden: false }).forbidden |= forbidden;
        id
    }

    fn shows(&self, e: &MachineEvent) -> bool {
        self.actor == 0 || self.actor == e.actor
    }
}

/// The diagram in Mermaid. It asks the code only for the steps it was not asked before.
pub fn mermaid(m: &MachineModel, clauses: &[MachineClause], path: &[MachineEvent], oracle: &mut Oracle) -> Result<String, Pending> {
    Ok(draw(m, clauses, path, oracle)?.1)
}

/// The diagram as data, `{model, regions}`, and in Mermaid.
pub fn draw(m: &MachineModel, clauses: &[MachineClause], path: &[MachineEvent], oracle: &mut Oracle) -> Result<(serde_json::Value, String), Pending> {
    let region = |name: String, actor, vars| Region { name, vars, actor, states: BTreeMap::new(), moves: BTreeMap::new() };
    let mut regions = vec![];
    if !m.state.is_empty() {
        regions.push(region("shared".into(), 0, m.state.keys().cloned().collect()));
    }
    if !m.local.is_empty() {
        regions.extend((1..=m.actor_count()).map(|a| region(format!("actor {a}"), a, m.local.keys().map(|v| format!("{v}_{a}")).collect())));
    }
    let (none, defs) = (Env::new(), Defs::new());
    let forbidden = |s: &Env| clauses.iter().any(|c| matches!(&c.claim, Claim::Invariant { holds: h } if holds(h, &Ctx { input: s, output: &none, defs: &defs }) == Ok(false)));

    let first = m.initial_state();
    for r in &mut regions {
        r.add(&first, true, forbidden(&first));
    }
    // The counterexample, to name its transitions.
    let mut marked = HashSet::new();
    let mut s = first.clone();
    for e in path {
        let Ok(Some(n)) = m.next(&s, e, &*oracle.ask(&m.step_input(&s, e))?) else { break };
        for (k, r) in regions.iter_mut().enumerate().filter(|(_, r)| r.shows(e)) {
            marked.insert((k, r.add(&s, false, forbidden(&s)), r.add(&n, false, forbidden(&n)), e.event.clone()));
        }
        s = n;
    }
    let events = m.all_events();
    let (mut queue, mut seen) = (vec![first.clone()], HashSet::from([json(&first)]));
    let mut at = 0;
    while at < queue.len() && queue.len() <= LIMIT {
        let s = queue[at].clone();
        at += 1;
        oracle.ask_all(&events.iter().map(|e| m.step_input(&s, e)).collect::<Vec<_>>())?;
        for e in &events {
            let Ok(Some(n)) = m.next(&s, e, &*oracle.ask(&m.step_input(&s, e))?) else { continue };
            let only_own = regions.len() > 1 && m.state.keys().all(|v| s[v] == n[v]);
            for r in regions.iter_mut().filter(|r| r.shows(e)) {
                let (from, to) = (r.add(&s, false, forbidden(&s)), r.add(&n, false, forbidden(&n)));
                if from != to || r.actor != 0 || !only_own {
                    r.moves.entry(json(&[format!("s{from}"), format!("s{to}"), e.event.clone()])).or_insert((from, to, e.event.clone()));
                }
            }
            if seen.insert(json(&n)) {
                queue.push(n);
            }
        }
    }

    let data = |k: usize, r: &Region| {
        let states: Vec<_> = r.states.iter().map(|(id, s)| serde_json::json!({ "id": format!("s{id}"), "label": s.label, "initial": s.initial, "forbidden": s.forbidden })).collect();
        let on = |x: &(String, String, String)| marked.contains(&(k, x.0.clone(), x.1.clone(), x.2.clone()));
        let moves: Vec<_> = r.moves.values().map(|x| serde_json::json!({ "from": format!("s{}", x.0), "to": format!("s{}", x.1), "event": x.2, "onPath": on(x) })).collect();
        serde_json::json!({ "name": r.name, "states": states, "transitions": moves })
    };
    let chart = serde_json::json!({ "model": m.name, "regions": regions.iter().enumerate().map(|(k, r)| data(k, r)).collect::<Vec<_>>() });
    let text = text_of(&chart);
    Ok((chart, text))
}

/// A diagram, given as data, in Mermaid.
pub fn text_of(chart: &J) -> String {
    let mut ids: HashMap<(usize, &str), String> = HashMap::new();
    let mut lines = vec!["stateDiagram-v2".to_string(), format!("  state \"{}\" as machine {{", chart.s("model"))];
    let mut bad = vec![];
    for (k, r) in chart.list("regions").iter().enumerate() {
        if k > 0 {
            lines.push("    --".into());
        }
        lines.push(format!("    %% {}", r.s("name")));
        for s in r.list("states") {
            let name = format!("r{k}_{}", ids.len());
            lines.push(format!("    state \"{}\" as {name}", s.s("label").replace('"', "'")));
            if s.filled("initial") {
                lines.push(format!("    [*] --> {name}"));
            }
            if s.filled("forbidden") {
                bad.push(name.clone());
            }
            ids.insert((k, s.s("id")), name);
        }
        let name = |id: &str| ids.get(&(k, id)).cloned().unwrap_or_else(|| id.into());
        for t in r.list("transitions") {
            let on = if t.filled("onPath") { " (counterexample)" } else { "" };
            lines.push(format!("    {} --> {} : {}{on}", name(t.s("from")), name(t.s("to")), t.s("event")));
        }
    }
    lines.push("  }".into());
    if !bad.is_empty() {
        lines.push("  classDef forbidden fill:#fdd,stroke:#c00".into());
        lines.push(format!("  class {} forbidden", bad.join(",")));
    }
    lines.join("\n") + "\n"
}
