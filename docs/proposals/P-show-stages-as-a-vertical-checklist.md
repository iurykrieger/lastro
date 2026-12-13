# Show a proposal's stages as a vertical checklist in its review card

P-017 drew a proposal's stages as a large horizontal graph at the top of its page. The review status card beside it
("Approved: the intents are the brief") already lists the review's checks the way a pull request lists its checks.
The stages move into that card as a vertical checklist, and the large graph goes away. Vertical, because more stages
may come later and a column grows downward without crowding the page.

## The checklist

The review card lists the stages from top to bottom: Proposed, In review, Implementing, Testing, Done. Each stage is a
row with an icon, its name, what it holds (the intents settled out of all, the proofs derived, the proofs passing out of
all, whether it was only proved or also applied) and when the proposal entered it. A vertical line joins each stage's
icon to the next one.

A stage the proposal has passed is green, and so is the line below it. The current stage is yellow, like a check
that is still running, and the line below it is gray. Done is green once the proposal reaches it, since nothing runs
after it. A stage not reached yet is gray. On a closed proposal, the stage where it was closed is gray and says "closed
here".

The checks the card shows today (intents settled, every decision answered, no open threads, every after current)
become In review's own items, listed under it. When intents are sent back to review, In review says from which stage
and when. Selecting a stage still opens what belongs to it: the review, the proofs or the receipt.

The proposals list keeps its small line of dots on each row, in the same colors: green for passed, yellow for the
current stage, gray for the rest.

## The card's height

The review card is also being reshaped to be wider than tall and no taller than the proposal's title, description
and details beside it. Five stages in a column, with In review's checks under it, do not fit in that height. Either the
card grows to fit the stages, or the card stays that short and its list of stages scrolls inside it with In review's
checks folded, or the stages get a card of their own under the review card.

## Tests

The review app's Playwright tests check the checklist on fixture proposals in each stage: the order top to bottom, the
colors of each stage and line, In review's checks, a proposal sent back to review, a closed one, selecting a stage, and
the dots on each row of the list. They replace the tests of the large graph.

<!-- lastro: generated below from the proposal; edit the prose above -->

## Intents

- **I-01** modify `F-follow-proposal-stages` (approved): The large horizontal graph at the top of the proposal page goes away. The review card lists the stages from top to bottom (Proposed, In review, Implementing, Testing, Done), each as a row with an icon, its name, what it holds and when the proposal entered it, and a vertical line joins each stage's icon to the next.
- **I-02** modify `F-follow-proposal-stages` (approved): A stage the proposal has passed is green, and so is the line below it; the current stage is yellow, like a running check, with a gray line below it; Done is green once reached; a stage not reached yet is gray; on a closed proposal the stage where it was closed is gray and says "closed here".
- **I-03** modify `F-follow-proposal-stages` (approved): The checks the card shows today (intents settled, every decision answered, no open threads, every after current) are listed under In review as its own items.
- **I-04** modify `F-follow-proposal-stages` (approved): When intents are sent back to review, the In review stage says from which stage and when.
- **I-05** modify `F-follow-proposal-stages` (approved): The proposals list keeps its small line of dots on each row, green for passed stages, yellow for the current one and gray for the rest.

## Applied

- modify `F-follow-proposal-stages`

Proofs:

- `P-checklist-ui-test.F-follow-proposal-stages`
- `P-passed-stage-is-green.F-follow-proposal-stages`
- `P-current-stage-is-yellow.F-follow-proposal-stages`
- `P-done-is-green-once-reached.F-follow-proposal-stages`
- `P-not-reached-is-gray.F-follow-proposal-stages`
- `P-closed-here-is-gray.F-follow-proposal-stages`
- `P-line-below.F-follow-proposal-stages`
- `P-review-checks-ui-test.F-follow-proposal-stages`
- `P-sent-back-ui-test.F-follow-proposal-stages`
- `P-dots-ui-test.F-follow-proposal-stages`

Replaced:

- `P-closed-ui-test.F-follow-proposal-stages`
- `P-step-back-ui-test.F-follow-proposal-stages`
- `P-graph-ui-test.F-follow-proposal-stages`
- `P-list-ui-test.F-follow-proposal-stages`
