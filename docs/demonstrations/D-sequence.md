# Sequence

**Use it** for an exchange between parts: the CLI and the calling agent (handoff), the review app and its server,
the plugin's hooks and the CLI, a proof run and the Rust prover.

**Files:** one Mermaid file per side, `<intent>-<exchange>-before.mmd` and `-after.mmd`, starting with
`sequenceDiagram`.

## In this repository

The participants are usually some of these:

| Participant | Where it lives |
| --- | --- |
| Reviewer | the browser |
| Review app | `apps/review/src` |
| Server | `crates/lastro-core/src/host/ui.rs` (`/api/workspace`, `/api/act`, `/api/files`) |
| CLI | `sdks/typescript/src/cli.ts` |
| Agent | the handoff files in `.lastro/llm/` |
| Prover | `crates/lastro-core` |

1. Follow one real exchange in the code, and when you can, watch it happen.
   - The handoff: run the command, and see the `needs-llm` JSON and the request and answer files.
   - The app: open the browser's network log, or call `read_network_requests` in the browser pane.
2. Write each message with its real name: the command, the route, the file.
3. Keep the before to what the old code did. If the exchange did not exist, leave `before` empty.

```mermaid
sequenceDiagram
  participant CLI
  participant Agent
  CLI->>Agent: demonstrate-<hash>.request.json (exit 3)
  Agent->>CLI: demonstrate-<hash>.answer.json
  CLI->>CLI: check files under .lastro/demonstrations/<P>/
```
