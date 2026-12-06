# Receipt: P-015 Use the whole screen width in the review app, with clearer typography

Status: **applied** · submitted by Iury · baseline `sha256:599bd52fee44c8913dd56538be256e040dbba7feea5ab4889c8528323e79160b` · approval `sha256:3749b60fbe61b3906bcc179e56b47b84eed5e4e28860260ffd755c3076025f12`

The review app fills the window's width, splits the proposal page into up to three resizable columns, keeps prose at a readable measure, and shares one type scale (Inter and JetBrains Mono) through @lastro/ui.

## Use cases

### ➕ UC-085 Lay out the review app across the screen (add)

- After: The review app's pages fill the window's width with a fixed side margin and the sidebar on the left. The proposal page is one column below 1024 px (the intent opens on top of the list), the intent list and the selected intent side by side from 1024 px, and a third column with the selected intent's Behavior panel and proofs from 1536 px; the reviewer can drag every border between two rendered columns (both borders with three columns) and the widths are remembered on that machine. The proposals and features lists show status, stage, counts and dates as columns of each row. Descriptions, quotes and prose keep a line length of about 75 characters inside their column. Nothing scrolls sideways at any width.
- **P-015.I-01** `approved` Every page fills the window's width with a fixed side margin instead of a centered column at most 80 rem wide; the sidebar stays on the left.
- **P-015.I-02** `approved` Below 1024 px the proposal page is one column with the intent opening on top of the list; from 1024 px the intent list and the selected intent sit side by side; from 1536 px a third column shows the selected intent's Behavior panel and proofs.
- **P-015.I-03** `approved` The proposals and features lists show status, stage, counts and dates as columns of the row instead of wrapping them under the name.
- **P-015.I-04** `approved` Descriptions, quotes and the proposal's text keep a line length of about 75 characters inside their column, whatever the window's width.
- **P-015.I-05** `approved` The reviewer can drag every border between two rendered columns (one border with two columns, both borders with three) to resize them, and the app remembers the widths on that machine across reloads.
- Gains: P-015.PF-01, P-015.PF-02, P-015.PF-03, P-015.PF-04, P-015.PF-05, P-015.PF-06, P-015.PF-07

### ➕ UC-086 Set the review app's typography (add)

- After: The `@lastro/ui` kit holds one type scale used by the review app, the sandbox and the docs: Inter for text and JetBrains Mono for ids, code, rules and hashes, both bundled so the apps work offline; page titles, section headings, intent names, body and secondary text each have one size and weight; ids are always in the mono font; numbers in tables and counts use tabular figures; colors keep their contrast in the light and dark themes.
- **P-015.I-06** `approved` The `@lastro/ui` kit holds one type scale, so the review app, the sandbox and the docs share it: page titles, section headings, intent names, body text and secondary text each have one size and weight.
- **P-015.I-07** `approved` Text is set in Inter and ids, code, rules and hashes in JetBrains Mono, both bundled with the kit so the apps work offline; ids use the mono font everywhere.
- **P-015.I-08** `approved` Numbers in tables and counts use tabular figures so columns of numbers line up.
- **P-015.I-09** `approved` The colors keep their contrast in the light and dark themes.
- Gains: P-015.PF-08, P-015.PF-09, P-015.PF-10, P-015.PF-11, P-015.PF-12, P-015.PF-13

## Proofs

- **P-015.PF-01** ✅ proved — The Playwright tests that check every page fills the window's width beside a left sidebar, instead of a centered column, exist, and no review app test writes a screenshot. (P-015.I-01, layout_tests/layout_tests)

  ```
  proof P-015.PF-01 on layout_tests
  when
    input.test is one of {"full-width", "no-screenshots"}
  ensures
    output.present = true
  ```

- **P-015.PF-02** ✅ proved — For every window width from 0 to 3999 px the proposal page shows 1 column below 1024 px, 2 from 1024 px and 3 from 1536 px. (P-015.I-02, proposal_columns/proposal_columns)

  ```
  proof P-015.PF-02 on proposal_columns
  ensures
    output.columns = (if input.width >= 1536 then 3 else if input.width >= 1024 then 2 else 1)
  ```

- **P-015.PF-03** ✅ proved — The Playwright tests that open the proposal page at 390, 1280 and 1920 px, count its columns, check nothing scrolls sideways and review from the intent column exist. (P-015.I-02, layout_tests/layout_tests)

  ```
  proof P-015.PF-03 on layout_tests
  when
    input.test is one of {"columns-by-width", "intent-beside-list"}
  ensures
    output.present = true
  ```

- **P-015.PF-04** ✅ proved — The Playwright test that checks the proposals and use cases lists show status, counts and dates as columns of one row exists. (P-015.I-03, layout_tests/layout_tests)

  ```
  proof P-015.PF-04 on layout_tests
  when
    input.test is one of {"list-columns"}
  ensures
    output.present = true
  ```

- **P-015.PF-05** ✅ proved — The Playwright test that checks descriptions and the proposal's text stay within 75 characters per line at 1920 px exists. (P-015.I-04, layout_tests/layout_tests)

  ```
  proof P-015.PF-05 on layout_tests
  when
    input.test is one of {"prose-measure"}
  ensures
    output.present = true
  ```

- **P-015.PF-06** ✅ proved — For every pair of column shares from 15% to 50% and every drag from -35 to +35 points, the left column becomes the dragged share clamped so neither column goes under 15%, and the two shares still add up to the same total. (P-015.I-05, column_resize/column_resize)

  ```
  proof P-015.PF-06 on column_resize
  ensures
    output.left = (if input.left + input.delta < 15 then 15 else if input.left + input.delta > input.left + input.right - 15 then input.left + input.right - 15 else input.left + input.delta)
    and output.left + output.right = input.left + input.right
    and output.left >= 15
    and output.right >= 15
  ```

- **P-015.PF-07** ✅ proved — The Playwright test that drags both borders of three columns and the border of two columns, moves one with the keyboard, and checks the widths after a reload exists. (P-015.I-05, layout_tests/layout_tests)

  ```
  proof P-015.PF-07 on layout_tests
  when
    input.test is one of {"resize-every-border"}
  ensures
    output.present = true
  ```

- **P-015.PF-08** ✅ proved — The kit's Tailwind preset holds one class per type role (title, heading, name, body, meta, label, id), and the review app, the sandbox and the docs all take the preset and the kit's tokens. (P-015.I-06, kit_typography/kit_typography)

  ```
  proof P-015.PF-08 on kit_typography
  when
    input.fact is one of {"one-type-scale", "apps-share-the-kit"}
  ensures
    output.holds = true
  ```

- **P-015.PF-09** ✅ proved — The Playwright test that checks each type role on the page has one size and weight exists. (P-015.I-06, layout_tests/layout_tests)

  ```
  proof P-015.PF-09 on layout_tests
  when
    input.test is one of {"type-scale"}
  ensures
    output.present = true
  ```

- **P-015.PF-10** ✅ proved — The kit depends on the Inter and JetBrains Mono font packages and imports them in its tokens, text is set in Inter and ids in JetBrains Mono. (P-015.I-07, kit_typography/kit_typography)

  ```
  proof P-015.PF-10 on kit_typography
  when
    input.fact is one of {"inter-bundled", "mono-bundled", "text-in-inter", "ids-in-mono"}
  ensures
    output.holds = true
  ```

- **P-015.PF-11** ✅ proved — The Playwright test that checks the page loads Inter and JetBrains Mono from the app itself, with no font from the network, and every id in the mono font exists. (P-015.I-07, layout_tests/layout_tests)

  ```
  proof P-015.PF-11 on layout_tests
  when
    input.test is one of {"bundled-fonts"}
  ensures
    output.present = true
  ```

- **P-015.PF-12** ✅ proved — The kit's tokens set tabular figures on tables and counts. (P-015.I-08, kit_typography/kit_typography)

  ```
  proof P-015.PF-12 on kit_typography
  when
    input.fact is one of {"tabular-counts"}
  ensures
    output.holds = true
  ```

- **P-015.PF-13** ✅ proved — The Playwright tests that check text and muted text keep a contrast of at least 4.5:1 on the background, card and muted surfaces in the light and dark themes exist. (P-015.I-09, layout_tests/layout_tests)

  ```
  proof P-015.PF-13 on layout_tests
  when
    input.test is one of {"contrast"}
  ensures
    output.present = true
  ```


## Regression

184 use-case proof(s) ran; 0 failed. Engines agree: yes.

- Unproved use cases (no proofs yet): UC-033, UC-038

## Formal coverage

9 intent(s) proved formally, 0 evidenced, 0 beyond proof.

## Snapshots

- after examples `docs/P-015/UC-085/I-01/after/examples-column_resize.json` sha256:4a275d2d275f48da0ea99436352ae4699bfab863e90e80b97a854465ac60abc4
- after examples `docs/P-015/UC-085/I-01/after/examples-layout_tests.json` sha256:d3cf92aa3f474b91ddef3c89cb87b557b472e15adba75e483ad8701227a96221
- after examples `docs/P-015/UC-085/I-01/after/examples-proposal_columns.json` sha256:e90d78bd1bcef458e854d94c79ace0ff0c741e3a5ce9e2ad39cf6a22cbbe1285
- after contract `docs/P-015/UC-085/I-01/after/model-column_resize.json` sha256:36119a45dd78bcc45a64ffe66654b291c3c9420bba23c91e596cec957a8b7f3c
- after contract `docs/P-015/UC-085/I-01/after/model-layout_tests.json` sha256:38fec2752d4575aa9f1b0bd3c450acd7f71ca50aecd5d296b10b63de32f8a344
- after contract `docs/P-015/UC-085/I-01/after/model-proposal_columns.json` sha256:85da906c9397502d4f7e893eb62195370c4e91fad16e8ba1a51f09057faa16b2
- after examples `docs/P-015/UC-085/I-02/after/examples-column_resize.json` sha256:4a275d2d275f48da0ea99436352ae4699bfab863e90e80b97a854465ac60abc4
- after examples `docs/P-015/UC-085/I-02/after/examples-layout_tests.json` sha256:d3cf92aa3f474b91ddef3c89cb87b557b472e15adba75e483ad8701227a96221
- after examples `docs/P-015/UC-085/I-02/after/examples-proposal_columns.json` sha256:e90d78bd1bcef458e854d94c79ace0ff0c741e3a5ce9e2ad39cf6a22cbbe1285
- after contract `docs/P-015/UC-085/I-02/after/model-column_resize.json` sha256:36119a45dd78bcc45a64ffe66654b291c3c9420bba23c91e596cec957a8b7f3c
- after contract `docs/P-015/UC-085/I-02/after/model-layout_tests.json` sha256:38fec2752d4575aa9f1b0bd3c450acd7f71ca50aecd5d296b10b63de32f8a344
- after contract `docs/P-015/UC-085/I-02/after/model-proposal_columns.json` sha256:85da906c9397502d4f7e893eb62195370c4e91fad16e8ba1a51f09057faa16b2
- after examples `docs/P-015/UC-085/I-03/after/examples-column_resize.json` sha256:4a275d2d275f48da0ea99436352ae4699bfab863e90e80b97a854465ac60abc4
- after examples `docs/P-015/UC-085/I-03/after/examples-layout_tests.json` sha256:d3cf92aa3f474b91ddef3c89cb87b557b472e15adba75e483ad8701227a96221
- after examples `docs/P-015/UC-085/I-03/after/examples-proposal_columns.json` sha256:e90d78bd1bcef458e854d94c79ace0ff0c741e3a5ce9e2ad39cf6a22cbbe1285
- after contract `docs/P-015/UC-085/I-03/after/model-column_resize.json` sha256:36119a45dd78bcc45a64ffe66654b291c3c9420bba23c91e596cec957a8b7f3c
- after contract `docs/P-015/UC-085/I-03/after/model-layout_tests.json` sha256:38fec2752d4575aa9f1b0bd3c450acd7f71ca50aecd5d296b10b63de32f8a344
- after contract `docs/P-015/UC-085/I-03/after/model-proposal_columns.json` sha256:85da906c9397502d4f7e893eb62195370c4e91fad16e8ba1a51f09057faa16b2
- after examples `docs/P-015/UC-085/I-04/after/examples-column_resize.json` sha256:4a275d2d275f48da0ea99436352ae4699bfab863e90e80b97a854465ac60abc4
- after examples `docs/P-015/UC-085/I-04/after/examples-layout_tests.json` sha256:d3cf92aa3f474b91ddef3c89cb87b557b472e15adba75e483ad8701227a96221
- after examples `docs/P-015/UC-085/I-04/after/examples-proposal_columns.json` sha256:e90d78bd1bcef458e854d94c79ace0ff0c741e3a5ce9e2ad39cf6a22cbbe1285
- after contract `docs/P-015/UC-085/I-04/after/model-column_resize.json` sha256:36119a45dd78bcc45a64ffe66654b291c3c9420bba23c91e596cec957a8b7f3c
- after contract `docs/P-015/UC-085/I-04/after/model-layout_tests.json` sha256:38fec2752d4575aa9f1b0bd3c450acd7f71ca50aecd5d296b10b63de32f8a344
- after contract `docs/P-015/UC-085/I-04/after/model-proposal_columns.json` sha256:85da906c9397502d4f7e893eb62195370c4e91fad16e8ba1a51f09057faa16b2
- after examples `docs/P-015/UC-085/I-05/after/examples-column_resize.json` sha256:4a275d2d275f48da0ea99436352ae4699bfab863e90e80b97a854465ac60abc4
- after examples `docs/P-015/UC-085/I-05/after/examples-layout_tests.json` sha256:d3cf92aa3f474b91ddef3c89cb87b557b472e15adba75e483ad8701227a96221
- after examples `docs/P-015/UC-085/I-05/after/examples-proposal_columns.json` sha256:e90d78bd1bcef458e854d94c79ace0ff0c741e3a5ce9e2ad39cf6a22cbbe1285
- after contract `docs/P-015/UC-085/I-05/after/model-column_resize.json` sha256:36119a45dd78bcc45a64ffe66654b291c3c9420bba23c91e596cec957a8b7f3c
- after contract `docs/P-015/UC-085/I-05/after/model-layout_tests.json` sha256:38fec2752d4575aa9f1b0bd3c450acd7f71ca50aecd5d296b10b63de32f8a344
- after contract `docs/P-015/UC-085/I-05/after/model-proposal_columns.json` sha256:85da906c9397502d4f7e893eb62195370c4e91fad16e8ba1a51f09057faa16b2
- after examples `docs/P-015/UC-086/I-06/after/examples-kit_typography.json` sha256:7117a97a86371f266c08edef3d8ebdd58341d3f26096fd297b289231e85e74e4
- after examples `docs/P-015/UC-086/I-06/after/examples-layout_tests.json` sha256:d3cf92aa3f474b91ddef3c89cb87b557b472e15adba75e483ad8701227a96221
- after contract `docs/P-015/UC-086/I-06/after/model-kit_typography.json` sha256:9397fcd15cef16f9dd925b9a64a5f6700a6163b6c866910d8226a769f4021b41
- after contract `docs/P-015/UC-086/I-06/after/model-layout_tests.json` sha256:38fec2752d4575aa9f1b0bd3c450acd7f71ca50aecd5d296b10b63de32f8a344
- after examples `docs/P-015/UC-086/I-07/after/examples-kit_typography.json` sha256:7117a97a86371f266c08edef3d8ebdd58341d3f26096fd297b289231e85e74e4
- after examples `docs/P-015/UC-086/I-07/after/examples-layout_tests.json` sha256:d3cf92aa3f474b91ddef3c89cb87b557b472e15adba75e483ad8701227a96221
- after contract `docs/P-015/UC-086/I-07/after/model-kit_typography.json` sha256:9397fcd15cef16f9dd925b9a64a5f6700a6163b6c866910d8226a769f4021b41
- after contract `docs/P-015/UC-086/I-07/after/model-layout_tests.json` sha256:38fec2752d4575aa9f1b0bd3c450acd7f71ca50aecd5d296b10b63de32f8a344
- after examples `docs/P-015/UC-086/I-08/after/examples-kit_typography.json` sha256:7117a97a86371f266c08edef3d8ebdd58341d3f26096fd297b289231e85e74e4
- after examples `docs/P-015/UC-086/I-08/after/examples-layout_tests.json` sha256:d3cf92aa3f474b91ddef3c89cb87b557b472e15adba75e483ad8701227a96221
- after contract `docs/P-015/UC-086/I-08/after/model-kit_typography.json` sha256:9397fcd15cef16f9dd925b9a64a5f6700a6163b6c866910d8226a769f4021b41
- after contract `docs/P-015/UC-086/I-08/after/model-layout_tests.json` sha256:38fec2752d4575aa9f1b0bd3c450acd7f71ca50aecd5d296b10b63de32f8a344
- after examples `docs/P-015/UC-086/I-09/after/examples-kit_typography.json` sha256:7117a97a86371f266c08edef3d8ebdd58341d3f26096fd297b289231e85e74e4
- after examples `docs/P-015/UC-086/I-09/after/examples-layout_tests.json` sha256:d3cf92aa3f474b91ddef3c89cb87b557b472e15adba75e483ad8701227a96221
- after contract `docs/P-015/UC-086/I-09/after/model-kit_typography.json` sha256:9397fcd15cef16f9dd925b9a64a5f6700a6163b6c866910d8226a769f4021b41
- after contract `docs/P-015/UC-086/I-09/after/model-layout_tests.json` sha256:38fec2752d4575aa9f1b0bd3c450acd7f71ca50aecd5d296b10b63de32f8a344

## Not promised

- Changing the Lastro pane in Claude Code, which keeps its own text views.
- Changing the colors or the themes themselves.
- A layout per user saved in .lastro/ (widths stay on the machine).

