# Use the whole width of the screen in the review app, with clearer typography

The review app keeps every page inside a column at most 80 rem wide, so on a wide monitor most of the screen is empty
while the intent list, the intent and its Behavior picture compete for the same narrow column and the reviewer
scrolls up and down between them. The type is the browser's default stack with headings, labels and ids that differ
little from each other. This change lays the app out across the screen's width and gives it one clear type scale.

## Layout across the width

The pages fill the window's width with a fixed side margin instead of a centered column. The sidebar stays on the
left. On the proposal page the content splits into columns as the window grows:

- narrower than 1024 px: one column, as today on small screens, with the intent opening on top of the list;
- from 1024 px: the intent list and the selected intent side by side;
- from 1536 px: a third column with the selected intent's Behavior panel and proofs next to its text.

The list pages (proposals and features) use the width for more columns of information per row (status, stage,
counts and dates) instead of wrapping them under the name. Long prose (descriptions, quotes, the proposal's text)
keeps a readable line length of about 75 characters inside its column, so wide screens never make paragraphs hard to
read. Every column on screen can be resized: the reviewer drags any border between two rendered columns (both
borders when three columns show), and the app remembers the widths on that machine.

## Typography

The app uses one type scale shared through the `@lastro/ui` kit, so the review app, the sandbox and the docs look the
same: Inter for text and JetBrains Mono for ids, code, rules and hashes, both bundled with the kit so the app works
offline. Page titles, section headings, intent names, body text and secondary text each have one size and weight,
numbers in tables and counts use tabular figures, and ids are set in the mono font everywhere. The colors keep their
contrast in the light and dark themes.

## Tests

The review app's Playwright tests open the proposal page at 390, 1280 and 1920 px wide and check the number of columns,
that nothing scrolls sideways, that prose keeps its line length, and that column widths survive a reload. No test
writes a screenshot to the repository.

<!-- lastro: generated below from the proposal; edit the prose above -->

## Intents

- **I-01** add `F-lay-out-the-review-app-across-the-screen` (approved): Every page fills the window's width with a fixed side margin instead of a centered column at most 80 rem wide; the sidebar stays on the left.
- **I-02** add `F-lay-out-the-review-app-across-the-screen` (approved): Below 1024 px the proposal page is one column with the intent opening on top of the list; from 1024 px the intent list and the selected intent sit side by side; from 1536 px a third column shows the selected intent's Behavior panel and proofs.
- **I-03** add `F-lay-out-the-review-app-across-the-screen` (approved): The proposals and features lists show status, stage, counts and dates as columns of the row instead of wrapping them under the name.
- **I-04** add `F-lay-out-the-review-app-across-the-screen` (approved): Descriptions, quotes and the proposal's text keep a line length of about 75 characters inside their column, whatever the window's width.
- **I-05** add `F-lay-out-the-review-app-across-the-screen` (approved): The reviewer can drag every border between two rendered columns (one border with two columns, both borders with three) to resize them, and the app remembers the widths on that machine across reloads.
- **I-06** add `F-set-the-review-app-typography` (approved): The `@lastro/ui` kit holds one type scale, so the review app, the sandbox and the docs share it: page titles, section headings, intent names, body text and secondary text each have one size and weight.
- **I-07** add `F-set-the-review-app-typography` (approved): Text is set in Inter and ids, code, rules and hashes in JetBrains Mono, both bundled with the kit so the apps work offline; ids use the mono font everywhere.
- **I-08** add `F-set-the-review-app-typography` (approved): Numbers in tables and counts use tabular figures so columns of numbers line up.
- **I-09** add `F-set-the-review-app-typography` (approved): The colors keep their contrast in the light and dark themes.

## Applied

- add `F-lay-out-the-review-app-across-the-screen`
- add `F-set-the-review-app-typography`

Proofs:

- `P-full-width-tests.F-lay-out-the-review-app-across-the-screen`
- `P-columns-by-width.F-lay-out-the-review-app-across-the-screen`
- `P-columns-by-width-tests.F-lay-out-the-review-app-across-the-screen`
- `P-list-columns-tests.F-lay-out-the-review-app-across-the-screen`
- `P-prose-measure-tests.F-lay-out-the-review-app-across-the-screen`
- `P-resize-keeps-the-row.F-lay-out-the-review-app-across-the-screen`
- `P-resize-every-border-tests.F-lay-out-the-review-app-across-the-screen`
- `P-one-type-scale.F-set-the-review-app-typography`
- `P-type-scale-tests.F-set-the-review-app-typography`
- `P-bundled-fonts.F-set-the-review-app-typography`
- `P-bundled-fonts-tests.F-set-the-review-app-typography`
- `P-tabular-counts.F-set-the-review-app-typography`
- `P-contrast-tests.F-set-the-review-app-typography`
