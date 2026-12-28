// Regenerates ../prompts.go from the TS SDK, so both SDKs send byte-identical prompts and schemas.
// Usage (from sdks/go): npm run build -w lastro && go generate ./...
import { writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
const L = await import(new URL("../../typescript/dist/src/index.js", import.meta.url).href);
const q = (s) => JSON.stringify(s);
let out = `// Code generated from sdks/typescript/src/llm/llm.ts, llm/proposal.ts and demonstrate.ts by sdks/go/internal/gen-prompts.mjs. DO NOT EDIT.\n// The TS and Go SDKs must send the same prompts and schemas; crosscheck_test.go checks they agree.\n\npackage lastro\n\n`;
for (const [go, ts, step] of [["ExtractSystem", "EXTRACT_SYSTEM", "extract"], ["DeriveSystem", "DERIVE_SYSTEM", "derive"], ["GapReviewSystem", "GAP_REVIEW_SYSTEM", "gap-review"], ["ProposeSystem", "PROPOSE_SYSTEM", "propose (extract)"], ["RecombineSystem", "RECOMBINE_SYSTEM", "recombine (extract)"], ["DeriveProofsSystem", "DERIVE_PROOFS_SYSTEM", "derive (proposal/v1)"], ["DeriveFeatureProofsSystem", "DERIVE_FEATURE_PROOFS_SYSTEM", "derive (established features)"], ["QuoteProofsSystem", "QUOTE_PROOFS_SYSTEM", "derive (quotes for established proofs)"], ["DemonstrateSystem", "DEMONSTRATE_SYSTEM", "demonstrate"]])
  out += `// ${go} is the system prompt of the ${step} step.\nconst ${go} = ${q(L[ts])}\n\n`;
out += `// ReviewedIntentsRule is told to the model, with the reviewed intents, when a proposal is extracted again.\nconst ReviewedIntentsRule = ${q(L.REVIEWED_INTENTS_RULE)}\n\n`;
out += `// PreviousProblemRule is told to the model when a person corrected the problem, so that the same reading comes back.\nconst PreviousProblemRule = ${q(L.PREVIOUS_PROBLEM_RULE)}\n\n`;
for (const [go, ts, step] of [["ExtractSchema", "EXTRACT_SCHEMA", "extract"], ["DeriveSchema", "DERIVE_SCHEMA", "derive"], ["GapReviewSchema", "GAP_REVIEW_SCHEMA", "gap-review"], ["ProposeSchema", "PROPOSE_SCHEMA", "propose (extract)"], ["RecombineSchema", "RECOMBINE_SCHEMA", "recombine (extract)"], ["DeriveProofsSchema", "DERIVE_PROOFS_SCHEMA", "derive (proposal/v1)"], ["DeriveFeatureProofsSchema", "DERIVE_FEATURE_PROOFS_SCHEMA", "derive (established features)"], ["QuoteProofsSchema", "QUOTE_PROOFS_SCHEMA", "derive (quotes for established proofs)"], ["DemonstrateSchema", "DEMONSTRATE_SCHEMA", "demonstrate"]])
  out += `// ${go} is the JSON Schema of the ${step} answer, with the TS key order.\nconst ${go} = ${q(JSON.stringify(L[ts]))}\n\n`;
out += `// LanguageRule is appended to every AI step's system prompt when the project's language is not en-US.\nconst LanguageRule = ${q(L.LANGUAGE_RULE)}\n\n`;
out += `// CLIMessages are the CLI's human-readable messages in the shipped languages other than en-US: [English, translation]\n// pairs, in the TS table's order, with the same {name} holes.\nvar CLIMessages = map[string][][2]string{\n`;
for (const [lang, table] of Object.entries(L.CLI_MESSAGES)) {
  out += `\t${q(lang)}: {\n`;
  for (const [en, tr] of Object.entries(table)) out += `\t\t{${q(en)}, ${q(tr)}},\n`;
  out += `\t},\n`;
}
out += `}\n\n`;
writeFileSync(fileURLToPath(new URL("../prompts.go", import.meta.url)), out.trimEnd() + "\n");
