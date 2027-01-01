# Examples

**Use it** for an intent whose output depends on its inputs: which tab an address opens, where a click on the menu goes, a
verdict for a run, a count, a decision of the model.

**Files:** none. Examples are answered in the demonstration's `rows`: `{ input, before, after, changed }`, one per
input. Set `changed` when the output differs. The review app shows only the changed rows, and a toggle adds the rows
around each change.

## In this repository

1. **Pick inputs that cover the rule:** every branch, the edges, and at least one input whose output does not change,
   so the toggle has context.
2. **Read each output off the running code, never from the intent's text.**
   - For the app, drive both review apps with Playwright and read what they show: the selected tab, a heading, the
     address after a click.
   - For the SDK, call the function or the CLI of each side and print its result.

   ```js
   for (const hash of addresses) rows.push({
     input: hash,
     before: await read(BEFORE_URL + hash),
     after: await read(AFTER_URL + hash),
   });
   ```

3. **Mark what does not exist.** When the before has no such feature, its output is what the old code does: "no Next
   intent button", or "opens the Conversation tab". Do not leave it blank.
4. **Model inputs.** When the intent has a proof model, take its inputs from `docs/models`, so the rows line up
   with what the proofs check.
