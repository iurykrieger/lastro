# API contract

**Use it** for an intent that changes a request or a response:
- the review server's routes;
- the SDK's public functions;
- the handoff's request and answer files;
- a schema the LLM answers.

**Files:** one text file per side, `<intent>-<route>-before.txt` and `-after.txt`, with the request and the response
written out:

```
GET /api/workspace
200 application/json
{ "proposals": [...], "demonstrations": { "P-review-like-a-pull-request": { ... } }, "demonstrationSetup": { ... } }
```

## In this repository

The surfaces:

| Surface | Where |
| --- | --- |
| Review server | `crates/lastro-core/src/host/ui.rs`: `GET /api/workspace`, `POST /api/act`, `GET /api/files?path=` |
| Public SDK | `sdks/typescript/src/index.ts` (the .NET and Go ports must match) |
| Handoff | the `.request.json` and `.answer.json` files the CLI writes to `.lastro/llm/` |

1. Call the surface on both sides and write down what really comes back. For the server, start each side
   (see the [README](README.md)) and use `curl -s localhost:<port>/api/...`.
2. Cut the body down to the keys the intent adds, changes or removes, and keep one level of context around them.
3. For a function, write its signature and one call with its result, taken from the built `dist` of each side.

A contract that is only typed in TypeScript, with nothing that serves it yet, is a [data](D-data.md) demonstration,
not an API one.
