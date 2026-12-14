// Who reviews (P-014, UC "identify-the-reviewer") as subjects Lastro can prove: the real findReviewer and ghLogin, the
// review server (its snapshot and its review route over HTTP), and the three CLIs' `whoami`, each on a throwaway
// machine: a fake GitHub CLI first on PATH and a git config of its own, written from the model's inputs.
import { spawnSync } from "node:child_process";
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { delimiter, join } from "node:path";
import { fileURLToPath } from "node:url";
import { main } from "../dist/src/cli.js";
import { findOnWindowsPath, findReviewer, ghLogin } from "../dist/src/reviewer.js";
import { createReviewApi, createReviewHandler } from "../dist/src/ui/server.js";

const CLI = fileURLToPath(new URL("../dist/src/cli.js", import.meta.url));
const REPO = join(fileURLToPath(new URL("..", import.meta.url)), "..", "..");
const TOKEN = "ghp_NEVER_SHOWN";
const EMAIL = "iury@example.com";
const AVATAR = "https://github.com/iurykrieger.png";
const PATH_KEY = Object.keys(process.env).find((k) => k.toUpperCase() === "PATH") ?? "PATH";

/** What a GitHub CLI prints for `gh auth status`, by state; every run is logged, so a request for a token shows. */
const GH = {
  // Signed in to two accounts, the second active (gh 2.40+: --json hosts).
  "json-active": { json: { hosts: { "github.com": [{ login: "other-account", active: false }, { login: "iurykrieger", active: true }] } } },
  // One account, no active flag.
  "json-first": { json: { hosts: { "github.com": [{ login: "iurykrieger" }] } } },
  // An older GitHub CLI: no --json, the text names the account.
  "old-text": { text: "github.com\n  ✓ Logged in to github.com account iurykrieger (keyring)\n  - Active account: true\n" },
  // An expired token: exit 1, but the account is still printed.
  "token-invalid": { json: { hosts: { "github.com": [{ login: "iurykrieger", active: true, state: "error" }] } }, exit: 1 },
  "signed-out": { error: "You are not logged into any GitHub hosts. To log in, run: gh auth login" },
};

/**
 * A throwaway machine: a fake `gh` (state from GH) first on PATH, and a git config holding `gitName` (with an email
 * beside it, which must never come out). Returns the process variables and whether a token was asked for.
 */
export function fakeMachine(root, { gh, gitName = "" }) {
  const bin = join(root, "bin");
  mkdirSync(bin, { recursive: true });
  const log = join(root, "gh.log");
  {
    const s = GH[gh];
    writeFileSync(join(bin, "gh.js"), `const a = process.argv.slice(2);
require("node:fs").appendFileSync(${JSON.stringify(log)}, a.join(" ") + "\\n");
if (a.includes("--show-token") || (a[0] === "auth" && a[1] === "token")) { console.log(${JSON.stringify(TOKEN)}); process.exit(0); }
const s = ${JSON.stringify(s)};
if (s.error) { console.error(s.error); process.exit(1); }
if (a.includes("--json")) { if (!s.json) { console.error("unknown flag: --json"); process.exit(1); } console.log(JSON.stringify(s.json)); process.exit(s.exit ?? 0); }
console.log(s.text ?? "github.com\\n  ✓ Logged in to github.com account " + s.json.hosts["github.com"][0].login); process.exit(s.exit ?? 0);
`);
    writeFileSync(join(bin, "package.json"), `{"type":"commonjs"}`);
    if (process.platform === "win32") writeFileSync(join(bin, "gh.cmd"), `@"${process.execPath}" "${join(bin, "gh.js")}" %*\r\n`);
    else {
      writeFileSync(join(bin, "gh"), `#!/bin/sh\nexec "${process.execPath}" "${join(bin, "gh.js")}" "$@"\n`);
      chmodSync(join(bin, "gh"), 0o755);
    }
  }
  writeFileSync(join(root, ".gitconfig"), gitName ? `[user]\n\tname = ${gitName}\n\temail = ${EMAIL}\n` : "");
  const vars = {
    HOME: root, USERPROFILE: root, [PATH_KEY]: `${bin}${delimiter}${process.env[PATH_KEY] ?? ""}`,
    GIT_CONFIG_GLOBAL: join(root, ".gitconfig"), GIT_CONFIG_NOSYSTEM: "1", GIT_DIR: join(root, "no-repository"), LASTRO_REVIEWER: undefined,
  };
  return { vars, askedToken: () => existsSync(log) && /--show-token|^auth token/m.test(readFileSync(log, "utf8")) };
}

/** Runs f (sync or async) with these process variables (undefined unsets one) and the working folder, then restores them. */
async function withProcess(vars, cwd, f) {
  const saved = Object.fromEntries(Object.keys(vars).map((k) => [k, process.env[k]]));
  const wd = process.cwd();
  for (const [k, v] of Object.entries(vars)) v === undefined ? delete process.env[k] : (process.env[k] = v);
  process.chdir(cwd);
  try {
    return await f();
  } finally {
    process.chdir(wd);
    for (const [k, v] of Object.entries(saved)) v === undefined ? delete process.env[k] : (process.env[k] = v);
  }
}

async function withRoot(f) {
  const root = mkdtempSync(join(tmpdir(), "lastro-reviewer-"));
  try {
    return await f(root);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
}

const leaks = (x) => {
  const text = JSON.stringify(x);
  return [TOKEN, EMAIL, "@", "example.com"].some((s) => text.includes(s));
};
const avatarOf = (a) => (a === AVATAR ? "github" : a === "" ? "initials" : "other");

const ENV = { unset: undefined, empty: " ", Ana: "Ana", claude: "claude" };
const GIT = { none: "", "Iury K": "Iury K", email: EMAIL, claude: "claude" };

// I-01, I-03, I-05: LASTRO_REVIEWER over the GitHub CLI's login over git's user.name; never an email; agents as given.
export function reviewerOrder({ env, gh, git }) {
  const r = findReviewer({ env: env === "unset" ? {} : { LASTRO_REVIEWER: ENV[env] }, githubLogin: () => (gh === "none" ? "" : gh), gitName: () => GIT[git] });
  return { reviewer: r.reviewer || "(none)", avatar: avatarOf(r.avatar), source: r.source, leaked: leaks(r) };
}

// I-02, I-05: the active github.com account from `gh auth status`, on any GitHub CLI, and never a token.
export function ghAccount({ gh }) {
  return withRoot((root) => {
    const m = fakeMachine(root, { gh });
    return withProcess(m.vars, root, () => {
      const login = ghLogin();
      return { login: login || "(none)", askedToken: m.askedToken() };
    });
  });
}

// P-find-gh-like-the-shell I-01: on Windows, the gh the shell would run, over two folders A then B on PATH.
const LAYOUTS = {
  "cmd-then-exe": { A: ["gh.cmd"], B: ["gh.exe"] },
  "custom-pathext": { A: ["gh.exe", "gh.cmd"], B: [], PATHEXT: ".CMD;.EXE" },
  "no-pathext": { A: ["gh.exe", "gh.cmd"], B: [], PATHEXT: undefined },
  "quoted-and-empty": { A: ["gh.cmd"], B: [], quoted: true },
  "dir-named-exe": { A: ["gh.exe/"], B: ["gh.exe"] },
  none: { A: [], B: [] },
};
export function ghResolution({ layout }) {
  return withRoot((root) => {
    const l = LAYOUTS[layout];
    const dirs = { A: join(root, "A"), B: join(root, "B") };
    for (const k of ["A", "B"]) {
      mkdirSync(dirs[k], { recursive: true });
      for (const n of l[k]) n.endsWith("/") ? mkdirSync(join(dirs[k], n.slice(0, -1))) : writeFileSync(join(dirs[k], n), "");
    }
    const env = { Path: l.quoted ? `;"${dirs.A}";;${dirs.B}` : `${dirs.A};${dirs.B}`, PATHEXT: "PATHEXT" in l ? l.PATHEXT : ".COM;.EXE;.BAT;.CMD" };
    const file = findOnWindowsPath("gh", env);
    if (!file) return { picked: "none" };
    const k = file.startsWith(dirs.A) ? "A" : "B";
    const ext = file.slice(file.lastIndexOf(".") + 1);
    const picked = `${k}-${ext}`;
    return { picked: ["A-cmd", "A-exe", "B-exe"].includes(picked) ? picked : "other" };
  });
}

// P-find-gh-like-the-shell I-02: the gh Lastro runs (on Windows a gh.cmd) gets only the fixed arguments of
// `gh auth status`, and is never asked for a token.
const FIXED = new Set(["auth status --hostname github.com --json hosts", "auth status --hostname github.com"]);
export function ghCmdArgs({ gh }) {
  return withRoot((root) => {
    const m = fakeMachine(root, { gh });
    return withProcess(m.vars, root, () => {
      ghLogin();
      const log = join(root, "gh.log");
      const lines = existsSync(log) ? readFileSync(log, "utf8").split("\n").filter(Boolean) : [];
      return { argsFixed: lines.length > 0 && lines.every((l) => FIXED.has(l)), askedToken: m.askedToken() };
    });
  });
}

const MACHINES = {
  env: { gh: "json-active", gitName: "Iury K", reviewer: "Ana" },
  github: { gh: "json-active", gitName: "Iury K" },
  git: { gh: "signed-out", gitName: "Iury K" },
  email: { gh: "signed-out", gitName: EMAIL },
  agent: { gh: "signed-out", gitName: "claude" },
  none: { gh: "signed-out" },
};
const onMachine = (machine, f) =>
  withRoot((root) => {
    const m = fakeMachine(root, MACHINES[machine]);
    return withProcess({ ...m.vars, LASTRO_REVIEWER: MACHINES[machine].reviewer }, root, () => f(root, m));
  });

// I-04, I-05, I-07: the review server gives the page the reviewer, its avatar and its source, and nothing else of them.
export function reviewerSnapshot({ machine }) {
  return onMachine(machine, (root) => {
    const lastro = join(root, "work", ".lastro");
    mkdirSync(join(lastro, "proposals"), { recursive: true });
    mkdirSync(join(lastro, "features"), { recursive: true });
    const snap = createReviewApi(lastro).snapshot();
    return {
      reviewer: snap.reviewer || "(none)",
      avatar: avatarOf(snap.reviewerAvatar),
      source: snap.reviewerSource,
      leaked: leaks(snap),
      exposes: Object.keys(snap).filter((k) => /reviewer/i.test(k)).sort().join(",") === "reviewer,reviewerAvatar,reviewerSource",
    };
  });
}

const MODEL = { name: "toy", inputs: { x: { type: "int", min: 0, max: 9 } }, outputs: { y: { type: "int", min: 0, max: 9 } } };
const EXTRACTION = {
  name: "Echo", slug: "echo", description: "The code echoes its input.", decisions: [], notPromised: [],
  intents: [{ slug: "echo-input", name: "Echo the input", description: "y is always x.", change: "add", feature: "echo", provability: "formal", beyondProofReason: "none", quote: "Return the input unchanged.", replaces: [], views: [] }],
  features: [{ slug: "echo", change: "add", name: "Echo", after: "The code returns its input unchanged." }],
};

// I-04, I-06, I-07: a review action through the server's route is recorded as the reviewer the server found, whatever
// name the page sends; refused (400, how to sign in) with no reviewer, and (403) under an agent's name.
export function reviewerAction({ machine, sends }) {
  return onMachine(machine, async (root) => {
    const lastro = join(root, "work", ".lastro");
    writeFileSync(join(root, "model.json"), JSON.stringify(MODEL));
    writeFileSync(join(root, "prose.md"), "Return the input unchanged.\n");
    await main(["init", "--model", join(root, "model.json"), "--dir", lastro]);
    const first = await main(["propose", join(root, "prose.md"), "--as", "ana", "--dir", lastro, "--llm", "handoff"]);
    writeFileSync(first.body.answer, JSON.stringify(EXTRACTION));
    await main(["propose", join(root, "prose.md"), "--as", "ana", "--dir", lastro, "--llm", "handoff"]);
    const handler = createReviewHandler(lastro);
    const server = createServer((req, res) => void handler.handle(req, res));
    await new Promise((ok) => server.listen(0, "127.0.0.1", ok));
    try {
      const body = { action: { type: "comment", on: "prose", text: "Looks right." }, ...(sends === "nothing" ? {} : { as: sends }) };
      const res = await fetch(`http://127.0.0.1:${server.address().port}/api/proposals/P-echo/review`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
      const out = await res.json();
      const by = res.ok ? out.proposal.threads.at(-1)?.by ?? "(none)" : "(refused)";
      return { status: res.status, recordedAs: by, saysSignIn: !res.ok && String(out.error).includes("gh auth login") };
    } finally {
      server.close();
      handler.close();
    }
  });
}

let goBinary;
function cliCommand(cli) {
  if (cli === "ts") return [process.execPath, [CLI]];
  if (cli === "go") {
    if (!goBinary) {
      goBinary = join(mkdtempSync(join(tmpdir(), "lastro-go-")), process.platform === "win32" ? "lastro-go.exe" : "lastro-go");
      const b = spawnSync("go", ["build", "-o", goBinary, "./cmd/lastro-go"], { cwd: join(REPO, "sdks", "go"), encoding: "utf8" });
      if (b.status !== 0) throw new Error(`go build failed: ${b.stderr}`);
    }
    return [goBinary, []];
  }
  const dll = join(REPO, "sdks", "dotnet", "src", "Lastro.Cli", "bin", "Debug", "net8.0", "Lastro.Cli.dll");
  if (!existsSync(dll)) {
    const b = spawnSync("dotnet", ["build", join(REPO, "sdks", "dotnet", "src", "Lastro.Cli")], { encoding: "utf8" });
    if (b.status !== 0) throw new Error(`dotnet build failed: ${b.stdout}`);
  }
  return ["dotnet", [dll]];
}

// I-09: `whoami` in the TS, Go and .NET CLIs prints the reviewer, its avatar and its source as JSON, as the SDK finds them.
export function whoami({ cli, machine }) {
  const [exe, pre] = cliCommand(cli);
  return onMachine(machine, (root) => {
    const r = spawnSync(exe, [...pre, "whoami"], { cwd: root, encoding: "utf8", env: { ...process.env } });
    let body;
    try {
      body = JSON.parse(r.stdout);
    } catch {
      return { json: false, same: false, leaked: leaks(r.stdout) };
    }
    const sdk = findReviewer();
    return {
      json: r.status === 0 && Object.keys(body).sort().join(",") === "avatar,reviewer,source",
      same: body.reviewer === sdk.reviewer && body.avatar === sdk.avatar && body.source === sdk.source,
      leaked: leaks(body),
    };
  });
}

// I-04, I-07: the review app's own Playwright tests (apps/review/e2e/reviewer.spec.ts) check the header on each machine.
const REVIEWER_SPEC = join(REPO, "apps", "review", "e2e", "reviewer.spec.ts");
const HEADER_TESTS = {
  // The header shows the GitHub avatar and login, and nothing else: no "Reviewing as", no source, no control.
  "github-header": /GitHub CLI account, the header shows its avatar and login[\s\S]*Reviewing as\/\)\)\.toHaveCount\(0\)[\s\S]*button, input, a"\)\)\.toHaveCount\(0\)/,
  // git's user.name with the initials, never the email.
  "git-initials": /git's user\.name with its initials[\s\S]*reviewer-avatar"\)\)\.toHaveCount\(0\)[\s\S]*not\.toContain\("iury@example\.com"\)/,
  // An action is recorded as the server's reviewer, whatever the page sends.
  "server-records": /recorded as the server's reviewer, whatever the page sends[\s\S]*as: "mallory"[\s\S]*toBe\("Iury K"\)/,
  // With no reviewer, the header says how to sign in and actions are refused.
  "no-reviewer": /no reviewer on the machine[\s\S]*no-reviewer"\)\)\.toContainText\("gh auth login"\)[\s\S]*toBeDisabled\(\)[\s\S]*toBe\(400\)/,
};
export function reviewerHeaderTests({ test }) {
  return { present: existsSync(REVIEWER_SPEC) && HEADER_TESTS[test].test(readFileSync(REVIEWER_SPEC, "utf8")) };
}
