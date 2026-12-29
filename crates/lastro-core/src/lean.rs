//! Lean 4, for what the SMT solvers leave: proofs by induction, over recursive defs or the steps of a machine.
//!
//! The engine writes the definitions and the theorem; the proof comes from whoever derived the clause (`lean`), or is
//! a short automatic one. Lean's kernel checks it. A proof counts only when Lean reports no error and no axiom beyond
//! the three Lean itself rests on, so an unfinished proof (`sorry`), an axiom of its own or a computation it only
//! trusts (`native_decide`) is refused.

use crate::domain::Table;
use crate::lsl::{Defs, Env, Expr, Type, Value};
use crate::machine::MachineModel;
use crate::terms::{no, Target, Terms, Typed, Unsupported};

const PRELUDE: &str = r#"set_option maxHeartbeats 400000

def lastroSubstring (s : String) (i n : Int) : String :=
  if i < 0 then "" else String.ofList ((s.toList.drop i.toNat).take n.toNat)

def lastroContainsIn (p : List Char) : List Char → Bool
  | [] => p.isEmpty
  | c :: cs => p.isPrefixOf (c :: cs) || lastroContainsIn p cs

def lastroContains (s p : String) : Bool := lastroContainsIn p.toList s.toList

def lastroItem {α : Type} [Inhabited α] (l : List α) (i : Int) : α := l.getD i.toNat default
"#;

const AUTOMATIC: &str = "first | (simp_all; done) | (simp_all; omega) | grind | (simp_all <;> grind)";
const INDUCTION: &str = "induction h <;> first | (simp_all; done) | (simp_all; omega) | grind | (simp_all <;> grind)";

/// What a proof may not say: a command could change what the check that follows it means.
const REFUSED: [&str; 18] = [
    "sorry", "admit", "axiom", "native_decide", "import", "macro", "macro_rules", "syntax", "elab", "elab_rules", "notation", "unsafe", "opaque", "implemented_by", "extern", "run_cmd", "run_tac", "set_option",
];

/// Why a proof is refused before Lean reads it.
fn refused(proof: &str) -> Option<String> {
    if proof.contains('#') {
        return Some("the Lean proof runs a command (#)".into());
    }
    let word = proof.split(|c: char| !(c.is_alphanumeric() || c == '_')).find(|w| REFUSED.contains(w))?;
    Some(format!("the Lean proof uses {word}"))
}

fn file(defs: &Terms, before: &str, theorem: &str, proof: Option<&str>, automatic: &str) -> Result<String, Unsupported> {
    let proof = proof.filter(|p| !p.trim().is_empty());
    if let Some(why) = proof.and_then(refused) {
        return no(why);
    }
    let body: String = proof.unwrap_or(automatic).trim_matches('\n').lines().map(|l| format!("  {l}\n")).collect();
    let written: String = defs.written.borrow().iter().map(|(_, d)| format!("\n{d}\n")).collect();
    Ok(format!("{PRELUDE}{written}{before}\ntheorem lastro_clause {theorem} := by\n{body}\n#print axioms _root_.lastro_clause\n"))
}

/// The theorem that a goal over a model's inputs holds for each of them.
pub fn goal_file(inputs: &Table, goal: &Expr, defs: &Defs, proof: Option<&str>) -> Result<String, Unsupported> {
    let t = Terms::new(Target::Lean, defs);
    let scope = |v: &str| v.strip_prefix("in.").and_then(|k| inputs.get(k)).and_then(|d| Some((t.name(v), d.kind()?)));
    let goal = t.term(goal, &scope, None)?.0;
    let mut params = String::new();
    for (k, d) in inputs {
        let x = t.name(&format!("in.{k}"));
        params += &format!("({x} : {}) ", t.sort(&t.kind(k, d)?));
        if let Some(c) = t.inside(&x, d)? {
            params += &format!("({} : {c} = true) ", t.name(&format!("dom.{k}")));
        }
    }
    file(&t, "", &format!("{params}: {goal} = true"), proof, AUTOMATIC)
}

/// The machine: its states, the ones it reaches, and one constructor for each event of each actor.
struct Machine<'a> {
    m: &'a MachineModel,
    t: Terms<'a>,
    /// Every variable of the whole state, with its domain.
    state: Table,
}

/// One event of one actor, from `s`.
struct Step {
    name: String,
    /// The event's inputs, declared.
    params: String,
    /// What makes the step possible.
    when: Vec<String>,
    next: String,
}

impl<'a> Machine<'a> {
    fn new(m: &'a MachineModel, defs: &'a Defs) -> Self {
        Machine { m, t: Terms::new(Target::Lean, defs), state: m.whole_state() }
    }

    fn field(&self, s: &str, k: &str) -> Option<Typed> {
        Some((format!("{s}.{}", self.t.name(k)), self.state.get(k)?.kind()?))
    }

    fn definitions(&self, steps: &[Step]) -> Result<String, Unsupported> {
        let (t, mut fields, mut inside) = (&self.t, String::new(), vec![]);
        for (k, d) in &self.state {
            fields += &format!("  {} : {}\n", t.name(k), t.sort(&t.kind(k, d)?));
            inside.extend(t.inside(&format!("s.{}", t.name(k)), d)?);
        }
        let start: Env = self.m.initial_state();
        let values = start.iter().map(|(k, v)| Ok(format!("{} := {}", t.name(k), t.constant(v, self.state[k].kind().as_ref())?.0))).collect::<Result<Vec<_>, _>>()?;
        let inside = if inside.is_empty() { "true".into() } else { inside.join(" && ") };
        let mut out = format!("\nstructure S where\n{fields}\n@[simp] def dom (s : S) : Bool := {inside}\n\ninductive Reach : S → Prop\n  | init : Reach {{ {} }}\n", values.join(", "));
        for s in steps {
            let when: String = s.when.iter().map(|w| format!("{w} = true → ")).collect();
            out += &format!("  | {} (s : S) {}: Reach s → {when}dom {} = true → Reach {}\n", t.name(&s.name), s.params, s.next, s.next);
        }
        Ok(out)
    }

    /// How an actor's event reads in.*.
    fn sees(&self, actor: u32, event: &str, v: &str) -> Option<Typed> {
        let x = v.strip_prefix("in.")?;
        if self.m.state.contains_key(x) {
            self.field("s", x)
        } else if self.m.local.contains_key(x) {
            self.field("s", &format!("{x}_{actor}"))
        } else if x == "actor" {
            Some((format!("({actor} : Int)"), Type::Int))
        } else if x == "event" {
            self.t.constant(&Value::Str(event.into()), None).ok()
        } else {
            Some((self.t.name(v), self.m.events.get(event)?.get(x)?.kind()?))
        }
    }

    fn steps(&self) -> Result<Vec<(u32, &'a str, Step)>, Unsupported> {
        let (m, t) = (self.m, &self.t);
        let mut out = vec![];
        for actor in 1..=m.actor_count() {
            for (event, inputs) in &m.events {
                let Some(tr) = m.transitions.as_ref().and_then(|x| x.get(event)) else { return no(format!("event {event} has no LSL transition")) };
                let scope = |v: &str| self.sees(actor, event, v);
                let term = |e: &Expr, want: Option<&Type>| match crate::lsl::defined(e, t.defs) {
                    Some(_) => no("a division or a list position that may fail"),
                    None => t.term(e, &scope, want),
                };
                let (mut params, mut when) = (String::new(), vec![]);
                for (k, d) in inputs {
                    let x = t.name(&format!("in.{k}"));
                    params += &format!("({x} : {}) ", t.sort(&t.kind(k, d)?));
                    when.extend(t.inside(&x, d)?);
                }
                when.extend(tr.when.as_ref().map(|w| term(w, None)).transpose()?.map(|w| w.0));
                let mut changed = vec![];
                for (k, e) in &tr.next {
                    let whole = if m.state.contains_key(k) { k.clone() } else { format!("{k}_{actor}") };
                    let want = self.state.get(&whole).and_then(|d| d.kind());
                    changed.push(format!("{} := {}", t.name(&whole), term(e, want.as_ref())?.0));
                }
                let next = if changed.is_empty() { "s".into() } else { format!("{{ s with {} }}", changed.join(", ")) };
                out.push((actor, event.as_str(), Step { name: format!("{event}_{actor}"), params, when, next }));
            }
        }
        Ok(out)
    }

    fn file(&self, steps: Vec<Step>, theorem: &str, proof: Option<&str>, automatic: &str) -> Result<String, Unsupported> {
        file(&self.t, &self.definitions(&steps)?, theorem, proof, automatic)
    }
}

/// The theorem that every state the machine reaches keeps the invariant.
pub fn invariant_file(m: &MachineModel, invariant: &Expr, proof: Option<&str>) -> Result<String, Unsupported> {
    let defs = Defs::new();
    let x = Machine::new(m, &defs);
    let holds = x.t.term(invariant, &|v| x.field("s", v.strip_prefix("in.")?), None)?.0;
    let steps = x.steps()?.into_iter().map(|s| s.2).collect();
    x.file(steps, &format!("(s : S) (h : Reach s) : {holds} = true"), proof, INDUCTION)
}

/// The theorem that every step from a state the machine reaches keeps the clause: one part for each event of each
/// actor.
pub fn step_file(m: &MachineModel, requires: Option<&Expr>, ensures: &Expr, proof: Option<&str>) -> Result<String, Unsupported> {
    let defs = Defs::new();
    let x = Machine::new(m, &defs);
    let (mut steps, mut parts) = (vec![], vec![]);
    for (actor, event, s) in x.steps()? {
        // What another event takes has no value here: a clause that reads it says nothing of this one.
        let scope = |v: &str| match v.strip_prefix("out.") {
            Some(k) if m.state.contains_key(k) => x.field(&format!("({} : S)", s.next), k),
            Some(k) => x.field(&format!("({} : S)", s.next), &format!("{k}_{actor}")),
            None => x.sees(actor, event, v),
        };
        let mut said = String::new();
        if let Some(r) = requires {
            said += &format!("{} = true → ", x.t.term(r, &scope, None)?.0);
        }
        said += &format!("{} = true", x.t.term(ensures, &scope, None)?.0);
        let when: String = s.when.iter().map(|w| format!("{w} = true → ")).collect();
        let all = if s.params.is_empty() { String::new() } else { format!("∀ {}, ", s.params.trim()) };
        parts.push(format!("({all}{when}dom {} = true → {said})", s.next));
        steps.push(s);
    }
    x.file(steps, &format!("(s : S) (h : Reach s) : {}", parts.join(" ∧ ")), proof, AUTOMATIC)
}

/// Whether Lean accepted the theorem, from everything it printed; or why not.
pub fn accepted(printed: &str) -> Result<(), String> {
    if let Some(at) = printed.find("error") {
        let from = printed[..at].rfind('\n').map_or(0, |i| i + 1);
        return Err(printed[from..].chars().take(800).collect::<String>().trim().to_string());
    }
    let said = printed.split_whitespace().collect::<Vec<_>>().join(" ");
    let Some(axioms) = said.rsplit_once("'lastro_clause' ").map(|x| x.1) else { return Err(if said.is_empty() { "Lean gave no answer".into() } else { said.chars().take(800).collect() }) };
    if axioms.starts_with("does not depend on any axioms") {
        return Ok(());
    }
    let list = axioms.split_once('[').and_then(|x| x.1.split_once(']')).map_or("", |x| x.0);
    match list.split(',').map(str::trim).find(|a| !matches!(*a, "propext" | "Classical.choice" | "Quot.sound")) {
        None => Ok(()),
        Some("sorryAx") => Err("the Lean proof is not finished (sorry)".into()),
        Some(a) => Err(format!("the Lean proof rests on the axiom {a}")),
    }
}
