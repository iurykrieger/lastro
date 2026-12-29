//! What the engine cannot know by itself: what the code answers, and what a solver prints.
//!
//! The engine is written against this memo. When it needs an answer it does not have, it records the question and
//! stops with [`Pending`]; the host answers every open question at once and the engine goes on. Each input is asked
//! once, so the code runs once per distinct input.

use crate::lsl::{json, Env};
use serde::{Deserialize, Serialize};
use std::collections::{HashMap, HashSet};
use std::rc::Rc;

/// The engine cannot go on until the host answers what it asked.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct Pending;

/// One run of the code, as the host reports it.
#[derive(Debug, Clone, Deserialize)]
pub struct Row {
    pub input: Env,
    #[serde(default)]
    pub output: serde_json::Value,
    /// The code threw: its message.
    #[serde(default)]
    pub error: Option<String>,
    /// The code cannot run on this machine: why.
    #[serde(default)]
    pub setup: Option<String>,
}

#[derive(Debug, Clone, PartialEq)]
pub enum Answer {
    Output(serde_json::Value),
    Threw(String),
}

/// A script for a solver; the host answers with everything the solver printed.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Script {
    pub tool: String,
    pub script: String,
}

#[derive(Default)]
pub struct Oracle {
    rows: HashMap<String, Rc<Answer>>,
    /// What each tool printed for each script.
    solved: HashMap<(String, String), String>,
    asked: HashSet<String>,
    pub need: Vec<Env>,
    pub solve: Vec<Script>,
    pub setup: Option<String>,
    /// Inputs the host reported with two different answers.
    pub conflicting: HashSet<String>,
}

impl Oracle {
    pub fn answer(&mut self, rows: Vec<Row>) {
        for r in rows {
            if let Some(why) = r.setup {
                self.setup.get_or_insert(why);
                continue;
            }
            let answer = r.error.map_or(Answer::Output(r.output), Answer::Threw);
            let key = json(&r.input);
            match self.rows.get(&key) {
                Some(old) if **old != answer => {
                    self.conflicting.insert(key);
                }
                Some(_) => {}
                None => {
                    self.rows.insert(key, Rc::new(answer));
                }
            }
        }
        self.need.clear();
        self.asked.clear();
    }

    /// The texts the solvers printed, in the order of the scripts asked.
    pub fn solved(&mut self, texts: &[String]) {
        for (s, text) in std::mem::take(&mut self.solve).into_iter().zip(texts) {
            self.solved.insert((s.tool, s.script), text.clone());
        }
    }

    /// What was reported for an input, without asking for it.
    pub fn known(&self, input: &Env) -> Option<Rc<Answer>> {
        self.rows.get(&json(input)).cloned()
    }

    /// What the code answers for an input; asked for when it is not known yet.
    pub fn ask(&mut self, input: &Env) -> Result<Rc<Answer>, Pending> {
        let key = json(input);
        if let Some(a) = self.rows.get(&key) {
            return Ok(a.clone());
        }
        if self.asked.insert(key) {
            self.need.push(input.clone());
        }
        Err(Pending)
    }

    /// Asks for every input at once, so the host runs them in one go.
    pub fn ask_all<'a>(&mut self, inputs: impl IntoIterator<Item = &'a Env>) -> Result<(), Pending> {
        let mut all = Ok(());
        for i in inputs {
            all = self.ask(i).map(|_| ()).and(all);
        }
        all
    }

    /// What a tool prints for a script.
    pub fn run(&mut self, tool: &str, script: String) -> Result<String, Pending> {
        let key = (tool.to_string(), script);
        if let Some(s) = self.solved.get(&key) {
            return Ok(s.clone());
        }
        if !self.solve.iter().any(|s| s.tool == key.0 && s.script == key.1) {
            self.solve.push(Script { tool: key.0, script: key.1 });
        }
        Err(Pending)
    }
}
