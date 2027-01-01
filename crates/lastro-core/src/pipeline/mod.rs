//! What happens around the verdict: proposals, their review, the derivation's answers, hashes, apply. No file system and
//! no process here, so the browser has it too; what needs them is in [`crate::host`].
//!
//! Proposals and features stay JSON (see [`crate::js`]): what another version wrote in them is kept as it is.

pub mod artifact;
pub mod ask;
pub mod bundle;
pub mod calls;
pub mod catalog;
pub mod chat;
pub mod demonstrate;
pub mod derive;
pub mod ids;
pub mod language;
pub mod lifecycle;
pub mod notation;
pub mod proposal;
pub mod prove;
pub mod recorded;
pub mod snapshots;
pub mod summary;
pub mod survey;

/// What went wrong, told to the person.
pub type Fail<T> = Result<T, String>;

/// Refuse with every problem found.
pub fn refuse<T>(problems: &[String]) -> Fail<T> {
    Err(format!("Invalid proposal:\n - {}", problems.join("\n - ")))
}
