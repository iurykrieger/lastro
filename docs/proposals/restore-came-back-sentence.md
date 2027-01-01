# Describe again how an intent that came back to review is shown

When P-012 changed how intents are reviewed, the description of reviewing a proposal like a pull request lost a sentence
that P-011 had added. The behavior never changed: an intent that came back to review after an approval is shown with
its previous wording next to the new one, added and removed words marked and the reason (its text changed, or it only
moved to another use case), in the plugin's Markdown review and in the review app. The use case says so again.

<!-- lastro: generated below from the proposal; edit the prose above -->

Id: P11

## Intents

- **I1** modify `review-intents-like-a-pull-request` (approved): An intent that came back to review after an approval is shown with its previous wording next to the new one, added and removed words marked and the reason (its text changed, or it only moved to another use case), in the plugin's Markdown review and in the review app.

## Applied

- modify `review-intents-like-a-pull-request`

Proofs:

- `returning-intent-shows-previous-wording`
- `returning-intent-says-moved`
