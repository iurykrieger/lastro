---
name: verify
description: Check the implementation against the proofs Lastro derived from the approved intents, plus every feature's proofs (regressions), show the progress board (passed, failed, pending) and fix the code until every proof passes. Use after implementing an approved Lastro proposal, or when the user asks whether the code satisfies the intents.
---

# Verify the implementation

Run `node "<plugin root>/scripts/lastro-plugin.mjs" prove` from the repository root (in Claude Code the plugin root
is `${CLAUDE_PLUGIN_ROOT}`; in Codex it is `$PLUGIN_ROOT`). It runs the `build` and `prove` commands from
`plugin` in `.lastro.yaml` on the current proposal and prints the board: one line per proof, `✓` proved, `≈` evidenced
(sampled, not proved), `✗` violated with its counterexample, `!` weak or vacuous, `○` pending, `⏸` could not run on this
machine (a setup problem, not a failure of the code), then the regressions.
Without the plugin script, run `<cli> prove <P> <module> --export <name>` and `<cli> feedback <P>`.

When a proof fails:

1. Read the counterexample: the input, what the code returned, and the proof it breaks. `<cli> tests <proof> --failed`
   prints every input that did not pass, with the expected and the obtained value of each line of the rule and what the
   code printed. A failing feature proof is
   a regression: behavior that must keep working, even if the change did not mean to touch it.
2. Fix the code so the proof holds for every input, without breaking the others. Read the approved intent and the
   feature's new description in `.lastro/proposals/<P>.json` when the proof alone is not enough.
3. Never edit the files in `.lastro/proposals/`, `docs/features/` or `docs/models/` (only the prose of `docs/proposals/<P>.md`, above its marker line), and never weaken a
   test or the model to get green. If you believe an intent or a proof is wrong, stop and tell the user: changing
   it is a review of the proposal (`propose` skill) that they make.
4. Prove again.

`≈ evidenced` is not `✓ proved`: say so when you report. Intents beyond proof need the user's sign-off; list them.
A replaced proof that still passes means the behavior it guarded may not have changed: mention it. When every proof
passes, show the board and the summary (`.lastro/proposals/<P>.summary.md`): it goes in the pull request
description, and the user applies the proposal with `<cli> apply <P>`. When the output says results were
reused from an earlier run, prove once more with `--fresh` first: `apply` needs a run that reused nothing.
