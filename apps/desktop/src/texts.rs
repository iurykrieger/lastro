//! What the tray, the notices and the dialogs say, in the language Windows is in: Portuguese, or English for any other.

use std::sync::OnceLock;

fn portuguese() -> bool {
    static PT: OnceLock<bool> = OnceLock::new();
    *PT.get_or_init(|| sys_locale::get_locale().is_some_and(|l| l.to_lowercase().starts_with("pt")))
}

/// The text for this machine, of the two given.
pub fn say(en: &str, pt: &str) -> String {
    if portuguese() { pt } else { en }.to_string()
}

/// "7 intents and 2 decisions waiting for you", without what there is none of.
pub fn waiting(intents: u64, decisions: u64) -> String {
    counted(portuguese(), intents, decisions)
}

fn counted(pt: bool, intents: u64, decisions: u64) -> String {
    let some = |n: u64, one: &str, many: &str| (n > 0).then(|| format!("{n} {}", if n == 1 { one } else { many }));
    let d = if pt { some(decisions, "decisão", "decisões") } else { some(decisions, "decision", "decisions") };
    let all: Vec<String> = [some(intents, "intent", "intents"), d].into_iter().flatten().collect();
    format!("{} {}", all.join(if pt { " e " } else { " and " }), if pt { "esperando por você" } else { "waiting for you" })
}

/// Why a folder was refused.
pub fn refused(folder: &str, why: &str) -> String {
    match why {
        "not-git" => say(&format!("{folder} is not a git repository."), &format!("{folder} não é um repositório git.")),
        _ => say(&format!("No worktree of {folder} has a .lastro.yaml."), &format!("Nenhuma worktree de {folder} tem um .lastro.yaml.")),
    }
}

#[cfg(test)]
mod tests {
    #[test]
    fn what_waits_is_counted_in_words() {
        assert_eq!(super::counted(true, 7, 2), "7 intents e 2 decisões esperando por você");
        assert_eq!(super::counted(true, 0, 1), "1 decisão esperando por você");
        assert_eq!(super::counted(false, 1, 0), "1 intent waiting for you");
    }
}
