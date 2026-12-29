//! # lastro-core
//!
//! Lastro's proof engine: the only place a verdict is decided. It takes a proof plan (a model and LSL clauses, as
//! derived from human-reviewed intents), asks the host to run the real code on the inputs it needs and answers, per
//! clause:
//!
//! - `proved`: the clause holds for every input of the declared finite space.
//! - `violated`: a counterexample, which may be an input the code failed on.
//! - `vacuous`: no input makes the clause's if-part true.
//! - `weak`: it holds, but rejects none of the planted mutants.
//! - `evidenced`: it holds on every sample, but the space was not covered.
//! - `not-run`: the code cannot run on this machine.
//!
//! State machines are explored over every interleaving of their actors (see [`machine`]). A host talks to the engine
//! through one protocol (see [`session`]), as a process (`lastro engine`, one JSON message per line) or as WASM (see
//! [`wasm`]).

pub mod chart;
pub mod choose;
pub mod domain;
#[cfg(not(target_arch = "wasm32"))]
pub mod host;
pub mod js;
pub mod lean;
pub mod lsl;
pub mod machine;
pub mod oracle;
pub mod pipeline;
pub mod session;
pub mod smt;
pub mod terms;
#[cfg(not(target_arch = "wasm32"))]
pub mod tools;
pub mod verify;
pub mod wasm;

pub use session::Engine;
