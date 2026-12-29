# Find proposals and features with search and filters

A workspace soon holds dozens of proposals and features. The proposals page lists them all with no way to narrow the
list, and the features page has only a text filter over ids, names and descriptions. Both pages get a search field and
filters, so a reviewer finds what waits for them or what touched a feature in a few keystrokes.

## Proposals

The proposals page has a search field that matches a proposal's id, name, description and prose, and the names and
descriptions of its intents. Next to it are filters that can be combined:

- stage: proposed, in review, implementing, testing, done or closed (the stages of the proposal's progress graph);
- waiting for me: only proposals with an intent or decision waiting for the current reviewer;
- submitted by: one or more submitters;
- feature: proposals whose intents add, modify or remove a chosen feature.

## Features

The features page keeps its search field, which also matches the feature's proofs' names, and adds filters:

- proofs: proved, without proofs, or with a failing proof in the last run;
- changing: only features that an open proposal adds, modifies or removes;
- proposal: features touched by a chosen proposal.

## How search and filters behave

Results update as the reviewer types. Each filter shows how many items each of its choices would give. The search
text and the filters are kept in the page's address, so reloading the page or sharing the link shows the same list,
and the back button undoes a change of filter. A button clears everything at once. When nothing matches, the page
says which search and filters gave no result. Pressing `/` puts the cursor in the search field; the command palette
(Ctrl+K) keeps jumping to any single item. Search and filters run in the browser over the workspace the app already
loaded, and change nothing in `.lastro/`.

## Tests

The review app's Playwright tests on the fixture workspace search and filter both pages, combine filters, check the
counts, reload and go back with the filters in the address, clear them, and check the empty message.

<!-- lastro: generated below from the proposal; edit the prose above -->

Id: P17

## Intents

- **I1** add `find-proposals-and-features` (approved): The proposals page has a search field matching a proposal's id, name, description and prose, and the names and descriptions of its intents.
- **I2** add `find-proposals-and-features` (approved): Next to the search are combinable filters: stage (proposed, in review, implementing, testing, done or closed), waiting for me (an intent or decision waits for the current reviewer), submitted by (one or more submitters), and feature (proposals whose intents add, modify or remove a chosen feature).
- **I3** add `find-proposals-and-features` (approved): The features page's search field also matches the names of the feature's proofs.
- **I4** add `find-proposals-and-features` (approved): The features page has combinable filters: proofs (proved, without proofs, or with a failing proof in the last run), changing (only features an open proposal adds, modifies or removes), and proposal (features touched by a chosen proposal).
- **I5** add `find-proposals-and-features` (approved): Results update as the reviewer types, and each filter shows how many items each of its choices would give.
- **I6** add `find-proposals-and-features` (approved): The search text and the filters are kept in the page's address, so reloading or sharing the link shows the same list, and the back button undoes a change of filter.
- **I7** add `find-proposals-and-features` (approved): A button clears the search and every filter at once; when nothing matches, the page says which search and filters gave no result.
- **I8** add `find-proposals-and-features` (approved): Pressing / puts the cursor in the page's search field; Ctrl+K keeps opening the command palette that jumps to a single item.
- **I9** add `find-proposals-and-features` (approved): Search and filters run in the browser over the workspace the app already loaded and change nothing in .lastro/.

## Applied

- add `find-proposals-and-features`

Proofs:

- `proposal-search-finds-every-text`
- `stage-of-proposals-in-review`
- `stage-of-approved-proposals`
- `stage-of-applied-and-closed`
- `proposal-filters-combine`
- `feature-search-finds-proof-names`
- `feature-filters-combine`
- `counts-ignore-own-choice`
- `list-matches-chosen-count`
- `address-round-trips`
- `ui-test-counts`
- `ui-test-waiting-for-me`
- `ui-test-address`
- `empty-message-names-filters`
- `ui-test-empty-and-clear`
- `ui-test-slash-focus`
- `ui-test-feature-filters`
- `find-is-read-only`
