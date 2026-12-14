# Data

**Use it** for an intent that changes the shape of data: a field in a proposal, intent, proof or receipt; a JSON
Schema the LLM answers; a file in `.lastro/`; a payload.

**Files:** one JSON (or CSV) file per side, `<intent>-<what>-before.json` and `-after.json`. The viewer compares the
two sides by the path of each value: it marks a field that entered, one that left and one that changed, and folds the
fields that stayed the same. A CSV file is drawn as a table, its changed rows and cells marked. Print the JSON with
`JSON.stringify(x, null, 2)` so the Text view reads well too.

## In this repository

- **A schema or prompt.** Import it from the SDK build of each side and print only the part the intent changes.
  For example, the intent fields of the extraction schema:

  ```sh
  node --input-type=module -e "const m = await import('file:///<tree>/sdks/typescript/dist/src/llm/proposal.js'); \
    console.log(JSON.stringify(m.PROPOSE_SCHEMA, null, 2))"
  ```

- **A stored file** (a proposal, a feature, a demonstrations file). Take the real file from each side:
  `git show <before-commit>:.lastro/proposals/<file>.json` for the before, the working tree for the after. Cut it
  down to the records and fields the intent touches.
- **Cross-SDK data.** The TS, .NET and Go SDKs must write the same thing. When the intent says so, the after can
  hold the same record written by each SDK.

Never edit the values by hand. A data demonstration is only worth something if it came out of the code.
