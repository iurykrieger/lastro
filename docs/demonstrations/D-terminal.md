# Terminal

**Use it** for an intent that changes:
- what a command prints: the CLI, a script;
- where files are kept;
- the tests that cover a change.

**Files:** one text file per side, `<intent>-<what>-before.txt` and `-after.txt`. Each file starts with the command
line (`$ ...`), followed by its output exactly as printed.

## In this repository

- **The CLI.** Run the same command on the before and the after build, on the same workspace:
  `node <tree>/sdks/typescript/dist/src/cli.js <command>`.
  - Commands that need an LLM stop at the handoff with exit 3. Show that JSON, or answer it first and show the result.
  - Cut long JSON down to the keys the intent changes.
- **Tests.** List the tests the intent adds, without running them. Use the same filter on both sides; the before
  prints `Total: 0 tests` when they are new.

  ```sh
  cd <tree>/apps/review && npx playwright test --list --project desktop -g "<words from the test titles>"
  ```

  For the SDK, use `npm test -w lastro -- --list` or the test file's names. For .NET, use `dotnet test --list-tests`.
  For Go, use `go test -list .`.
- **Files on disk.** List them from the workspace the intent talks about, for example
  `find .lastro -path "*demonstration*" | sort`. `.lastro/` is out of git, so for the before
  run the before build on a copy of the workspace; for files in `docs/`, use `git ls-tree -r --name-only <commit> docs`.

Use paths relative to the repository root, and nothing from your machine: no home folder, no tokens.
