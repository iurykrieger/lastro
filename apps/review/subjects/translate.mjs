// The review app's translation (P-022, F-087) as subjects Lastro can prove: the real src/lib/translate.ts and
// src/lib/texts.ts that the pages run in the browser, loaded by Node as they are (type-only imports). The browser's
// storage, its built-in translator and fetch are stood in for, and counted. The models are in
// docs/models/M-translate_*.json. What only a browser shows (the button, the mark, the review box) is evidenced by
// the Playwright tests that translate_ui_tests checks for.
import {
  existsSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { protect, restore, translateTexts } from "../src/lib/translate.ts";
import {
  proposalTexts,
  proposalsListTexts,
  featureTexts,
  featuresListTexts,
} from "../src/lib/texts.ts";

const SPEC = fileURLToPath(new URL("../e2e/review.spec.ts", import.meta.url));

// The browser, stood in for: storage that keeps or refuses, a built-in translator that counts its calls, and fetch.
// Other subjects run in the same process, so each export puts the real globals back when it is done.
const calls = { engine: 0, fetch: 0 };
const GLOBALS = ["localStorage", "Translator", "fetch"];
async function inBrowser(storage, f) {
  const saved = GLOBALS.map((k) => [
    k,
    Object.getOwnPropertyDescriptor(globalThis, k),
  ]);
  try {
    return await f(browser(storage));
  } finally {
    for (const [k, d] of saved) {
      if (d) Object.defineProperty(globalThis, k, d);
      else delete globalThis[k];
    }
  }
}
function browser(storage) {
  const kept = new Map();
  const store =
    storage === "kept"
      ? {
          getItem: (k) => kept.get(k) ?? null,
          setItem: (k, v) => void kept.set(k, String(v)),
          keys: () => [...kept.keys()],
        }
      : {
          getItem: () => {
            throw new Error("refused");
          },
          setItem: () => {
            throw new Error("refused");
          },
          keys: () => [],
        };
  Object.defineProperty(globalThis, "localStorage", {
    value: store,
    configurable: true,
    writable: true,
  });
  globalThis.Translator = {
    availability: async () => "available",
    create: async ({ targetLanguage }) => ({
      translate: async (text) => (
        calls.engine++,
        `«${targetLanguage}» ${text}`
      ),
    }),
  };
  globalThis.fetch = async () => {
    calls.fetch++;
    throw new Error("no network in this subject");
  };
  return store;
}

function proposal(over = {}) {
  return {
    id: "P-001",
    slug: "frete",
    name: "Frete grátis",
    description: "Frete grátis acima de 100.",
    prose: "Pedidos acima de 100 têm frete grátis.\n\nMembros também.",
    language: "pt-BR",
    submittedBy: "ana",
    status: "open",
    notPromised: [],
    intents: [
      {
        id: "P-001.I-01",
        slug: "acima-de-100",
        name: "Acima de 100",
        description: "Pedidos acima de 100 não pagam frete.",
        quote: "Pedidos acima de 100 têm frete grátis.",
        status: "proposed",
        approvals: [],
      },
    ],
    decisions: [],
    threads: [],
    proofs: [],
    features: [
      {
        feature: "F-001",
        slug: "frete",
        change: "add",
        name: "Frete",
        after: "Pedidos acima de 100 não pagam frete.",
        intents: ["P-001.I-01"],
      },
    ],
    ...over,
  };
}

const FEATURE = {
  id: "F-001",
  slug: "frete",
  name: "Frete",
  description: "Pedidos acima de 100 não pagam frete.",
  language: "pt-BR",
  history: ["P-001"],
  proofs: [],
};
const SCOPES = {
  proposal: (p, u = FEATURE) => proposalTexts(p, [u]),
  feature: (_, u = FEATURE) => featureTexts(u),
  proposals: (p) => proposalsListTexts([p]),
  features: (_, u = FEATURE) => featuresListTexts([u]),
};

function snapshot(dir) {
  const out = {};
  for (const n of readdirSync(dir, { recursive: true })) {
    const p = join(dir, String(n));
    try {
      out[n] = readFileSync(p, "utf8");
    } catch {
      out[n] = "<dir>";
    }
  }
  return JSON.stringify(out);
}

// I-01, I-06, I-08: translating on the fly, in the browser. A page translated once opens translated from the browser's
// storage without the engine; a changed original is translated again; .lastro/ is never written and no text is sent.
export async function translateCache({ visit, storage, scope }) {
  const root = mkdtempSync(join(tmpdir(), "lastro-translate-subject-"));
  try {
    const dir = join(root, ".lastro");
    const p = proposal();
    writeFileSync(join(root, "seed.json"), JSON.stringify(p));
    const before = snapshot(root);
    return await inBrowser(storage, async (store) => {
      const texts = SCOPES[scope];
      if (visit !== "first") await translateTexts(texts(p), "en-US");
      const next =
        visit === "changed"
          ? proposal({
              description: "Frete grátis acima de 150.",
              name: "Frete acima de 150",
              features: [
                {
                  ...p.features[0],
                  name: "Frete novo",
                  after: "Pedidos acima de 150 não pagam frete.",
                },
              ],
            })
          : p;
      calls.engine = 0;
      calls.fetch = 0;
      const u =
        visit === "changed"
          ? {
              ...FEATURE,
              description: "Pedidos acima de 150 não pagam frete.",
            }
          : FEATURE;
      const shown = await translateTexts(texts(next, u), "en-US");
      const all = texts(next, u).filter((x) => x.text.trim());
      return {
        engineCalls: Math.min(calls.engine, 9),
        translated:
          all.length > 0 &&
          all.every((x) => /^«en» /.test(shown.get(x.text) ?? "")),
        filesSame: snapshot(root) === before && !existsSync(dir),
        sent: Math.min(calls.fetch, 9),
        keptOutsideBrowser: store
          .keys()
          .some((k) => !k.startsWith("lastro-review:translation:")),
      };
    });
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
}

// I-07: what never reaches the engine. Ids, decision and thread names, code and links are swapped for placeholders
// and put back; slugs, quotes copied from the prose and LSL are never among a page's texts.
const IN_TEXT = {
  "intent-id": "P-shipping-fee.I-01",
  "proposal-id": "P-shipping-fee",
  "feature-id": "F-charge-shipping",
  "proof-id": "P-free-from-100.F-charge-shipping",
  "short-id": "I-02",
  decision: "D1",
  thread: "T3",
  "code-span": "`lastro prove --features`",
  "code-block": "```\nlastro apply P-shipping-fee\n```",
  url: "https://example.com/frete?x=1",
};
const NEVER_A_TEXT = {
  slug: (p) => p.intents[0].slug + "-zx",
  quote: (p) => p.intents[0].quote,
  lsl: () =>
    JSON.stringify({
      op: "ge",
      args: [{ var: "in.subtotal" }, { const: 100 }],
    }),
};

export async function translateKeeps({ part }) {
  if (part === "words") {
    const { masked } = protect("Pedidos acima de cem.");
    return { reachesEngine: masked.includes("Pedidos"), keptAsIs: true };
  }
  if (part in IN_TEXT) {
    const token = IN_TEXT[part];
    const text = `Veja ${token} antes de aprovar.`;
    const { masked, kept } = protect(text);
    const back = restore(`«en-US» ${masked}`, kept);
    return {
      reachesEngine: masked.includes(token),
      keptAsIs: back.includes(token),
    };
  }
  // A proof's check (LSL) and an intent's slug and quote are fields of their own: the pages never pass them on.
  const lsl = NEVER_A_TEXT.lsl();
  const p = proposal({
    proofs: [
      {
        id: "P-001.PF-01",
        slug: "free",
        name: "Grátis",
        description: "Acima de 100 é grátis.",
        check: { kind: "clause", ensures: JSON.parse(lsl) },
      },
    ],
  });
  p.intents[0].slug = NEVER_A_TEXT.slug(p);
  p.prose = "Outra prosa.";
  const value = part === "lsl" ? lsl : NEVER_A_TEXT[part](p);
  const texts = Object.values(SCOPES)
    .flatMap((f) => f(p))
    .map((x) => x.text);
  const reaches = texts.some((t) => t.includes(value));
  return { reachesEngine: reaches, keptAsIs: !reaches };
}

// I-04, I-09 (the review box), and the engine-less page: what only a browser shows, evidenced by Playwright tests.
const TESTS = {
  "button-mark-original":
    /test\("the button translates a page written in another language, marks it, keeps ids, and offers the original back"/,
  "lists-and-cache":
    /test\("a page shown translated opens translated again from this browser's cache, without the engine"/,
  "review-in-translation":
    /test\("a review sent from a translated page is recorded on the original, and the proposal notes the read in translation"/,
  "no-engine":
    /test\("with no local engine the page says so and stays in the original"/,
};
export function translateUiTests({ test }) {
  return {
    present: existsSync(SPEC) && TESTS[test].test(readFileSync(SPEC, "utf8")),
  };
}

// I-05: a text is translated only when it was written in another language than the project's, into the project's
// language, in either direction; a text already in the project's language has nothing to translate.
export async function translateNeed({ from, to }) {
  return inBrowser("kept", async () => {
    const text = `Texto de ${from} para ${to}.`;
    calls.engine = 0;
    const shown = await translateTexts([{ text, from }], to);
    return {
      translated: shown.has(text),
      engineCalls: Math.min(calls.engine, 9),
    };
  });
}
