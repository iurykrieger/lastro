import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { main as cli } from "../src/cli.js";
import { CLI_MESSAGES, LANGUAGE_RULE, languageOf, recordTranslatedRead, withLanguage, isLanguageTag, languageAsk, languageSystem, localizeMessage, normalizeLanguage, resolveLanguage } from "../src/language.js";
import { openWorkspace } from "../src/workspace.js";
import type { AskJson } from "../src/llm/llm.js";

const workspace = () => join(mkdtempSync(join(tmpdir(), "lastro-lang-")), ".lastro");

test("the language defaults to en-US and a shipped tag gives its own texts", () => {
  assert.deepEqual(resolveLanguage(), { language: "en-US", texts: "en-US", ai: "en-US" });
  assert.deepEqual(resolveLanguage("pt-BR"), { language: "pt-BR", texts: "pt-BR", ai: "pt-BR" });
  assert.deepEqual(resolveLanguage("pt-br"), { language: "pt-BR", texts: "pt-BR", ai: "pt-BR" });
});

test("a language Lastro does not ship falls back to en-US for its texts, with a warning, and the AI still writes in it", () => {
  const es = resolveLanguage("es-ES");
  assert.equal(es.texts, "en-US");
  assert.equal(es.ai, "es-ES");
  assert.match(es.warning!, /does not ship es-ES/);
});

test("BCP 47 tags are checked and cased", () => {
  for (const ok of ["en-US", "pt-BR", "es", "zh-Hant-TW", "de-CH-1996"]) assert.ok(isLanguageTag(ok), ok);
  for (const bad of ["", "english", "pt_BR", "p", "pt-", "-BR", "pt BR"]) assert.ok(!isLanguageTag(bad), bad);
  assert.equal(normalizeLanguage("ZH-hant-tw"), "zh-Hant-TW");
});

test("the prompts name the language, and en-US prompts stay byte-identical", async () => {
  assert.equal(languageSystem("SYSTEM", "en-US"), "SYSTEM");
  assert.equal(languageSystem("SYSTEM", undefined), "SYSTEM");
  assert.equal(languageSystem("SYSTEM", "pt-BR"), `SYSTEM\n\n${LANGUAGE_RULE.replace("{language}", "pt-BR")}`);
  const seen: string[] = [];
  const ask: AskJson = async (req) => (seen.push(req.system), {});
  await languageAsk(ask, "es-ES")({ step: "extract", system: "S", user: "U", schema: {} });
  assert.match(seen[0]!, /in es-ES\. Keep ids, slugs, JSON keys/);
});

test("the CLI's messages come in pt-BR, holes and all, and unknown messages stay as they are", () => {
  assert.equal(localizeMessage("pt-BR", "no proposal P-099"), "a proposta P-099 não existe");
  assert.equal(localizeMessage("pt-BR", "P-013.I-01 needs 1 more approval(s) from someone other than the submitter"), "P-013.I-01 precisa de mais 1 aprovação(ões) de alguém que não seja o autor");
  assert.equal(localizeMessage("pt-BR", "something new"), "something new");
  assert.equal(localizeMessage("en-US", "no proposal P-099"), "no proposal P-099");
  for (const [en, pt] of Object.entries(CLI_MESSAGES["pt-BR"])) assert.deepEqual(pt.match(/\{[a-z]+\}/g)?.sort(), en.match(/\{[a-z]+\}/g)?.sort(), en);
});

test("init --language and config language write the setting; the CLI answers in it, keys and statuses unchanged", async () => {
  const dir = workspace();
  const init = await cli(["init", "--dir", dir, "--language", "pt-br"]);
  assert.equal(init.code, 0);
  assert.equal(init.body.language, "pt-BR");
  assert.equal(JSON.parse(readFileSync(join(dir, "config.json"), "utf8")).language, "pt-BR");
  const missing = await cli(["status", "P-404", "--dir", dir]);
  assert.deepEqual(missing, { code: 2, body: { error: "a proposta P-404 não existe" } });
  const set = await cli(["config", "language", "en-US", "--dir", dir]);
  assert.deepEqual(set.body, { status: "configured", language: "en-US", texts: "en-US", shipped: ["en-US", "pt-BR"] });
  assert.deepEqual((await cli(["status", "P-404", "--dir", dir])).body, { error: "no proposal P-404" });
  assert.equal((await cli(["config", "language", "pt_BR", "--dir", dir])).code, 2);
  assert.equal((await cli(["config", "colour", "--dir", dir])).code, 2);
});

test("an unshipped language adds the fallback warning to every answer", async () => {
  const dir = workspace();
  await cli(["init", "--dir", dir]);
  const set = await cli(["config", "language", "es-ES", "--dir", dir]);
  assert.equal(set.body.texts, "en-US");
  assert.deepEqual(set.body.warnings, ["Lastro does not ship es-ES: its own texts are in en-US, and the AI steps still write in es-ES."]);
});

test("setting the language keeps every other key of config.json, and the workspace reads it back", () => {
  const dir = workspace();
  const ws = openWorkspace(dir);
  ws.writeConfig({ models: {}, subjects: {}, review: { approvals: 2, submitterCanApprove: false } });
  writeFileSync(join(dir, "config.json"), JSON.stringify({ ...JSON.parse(readFileSync(join(dir, "config.json"), "utf8")), extra: { kept: true } }));
  ws.setLanguage("pt-BR");
  const raw = JSON.parse(readFileSync(join(dir, "config.json"), "utf8"));
  assert.deepEqual(raw.extra, { kept: true });
  assert.equal(raw.review.approvals, 2);
  assert.equal(ws.config().language, "pt-BR");
  assert.equal(ws.language().texts, "pt-BR");
});

test("a text's language is recorded only when it is not en-US, and read back as en-US when absent (P-022)", () => {
  const x = (language?: string): { name: string; language?: string } => (language ? { name: "x", language } : { name: "x" });
  assert.deepEqual(withLanguage(x(), "pt-br"), { name: "x", language: "pt-BR" });
  assert.deepEqual(withLanguage(x("pt-BR"), "en-US"), { name: "x" });
  assert.deepEqual(withLanguage(x(), undefined), { name: "x" });
  assert.equal(languageOf({}), "en-US");
  assert.equal(languageOf(undefined), "en-US");
  assert.equal(languageOf({ language: "pt-BR" }), "pt-BR");
});

test("a read in translation is noted once per reviewer and language pair, outside the proposal's hash (P-022)", async () => {
  const { approveProposal, extractProposal, isProposalApproved, reviewProposal } = await import("../src/index.js");
  const ask: AskJson = async () => ({
    name: "Fee",
    slug: "fee",
    description: "A fee.",
    intents: [{ slug: "flat", name: "Flat", description: "Every order pays 15.", change: "add", useCase: "fee", provability: "formal", beyondProofReason: "none", quote: "Every order pays 15.", replaces: [] }],
    useCases: [{ slug: "fee", change: "add", name: "Fee", after: "Every order pays 15." }],
    decisions: [],
    notPromised: [],
  });
  let p = await extractProposal(ask, { id: "P-001", prose: "Every order pays 15.", submittedBy: "ana", useCases: [], policy: { approvals: 1, submitterCanApprove: true } });
  p = approveProposal(reviewProposal(withLanguage(p, "pt-BR"), "ana").approveAll().done(), []);
  const hash = p.hash;
  let read = recordTranslatedRead(p, { by: "ana", from: "pt-br", to: "en-us" });
  read = recordTranslatedRead(read, { by: "ana", from: "pt-BR", to: "en-US" });
  read = recordTranslatedRead(read, { by: "carla", from: "pt-BR", to: "en-US" });
  assert.deepEqual(read.readInTranslation, [
    { by: "ana", from: "pt-BR", to: "en-US" },
    { by: "carla", from: "pt-BR", to: "en-US" },
  ]);
  assert.equal(read.hash, hash);
  assert.ok(isProposalApproved(read));
  assert.ok(isProposalApproved(withLanguage(structuredClone(read), "en-US")), "the language is outside the hash too");
});
