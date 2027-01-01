// Every proposal of a repository in one list, on its persistent server (P62), as subjects Lastro can prove: the real
// server over throwaway git repositories, asked once for all the cases of a model. The models are docs/models/M-op_*.json.
import { mkdirSync, utimesSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { git, withRepo } from "./hub.mjs";
import { serve } from "./server.mjs";
import { SHOWN, inState } from "../../../apps/review/src/lib/all.ts";

const RECORDS = ["none", "draft", "open", "changes-requested", "approved", "proving", "proved", "applied", "closed"];
const MAINS = ["absent", "document", "applied"];

const proposal = (slug, status, over = {}) => ({
  lastro: "proposal/v1", slug, name: `Proposal ${slug}`, status, submittedBy: "ana", description: "d", problem: "p", prose: "The prose.", policy: { approvals: 1, submitterCanApprove: true },
  intents: [{ id: `${slug}.I1`, name: "One", description: "long", status: "proposed", approvals: [] }], features: [], decisions: [], threads: [], notPromised: [], proofs: [{ slug: "x" }], revisions: [{ n: 1 }], snapshots: {}, ...over,
});
const document = (slug, applied) => `# Title of ${slug}\n\nProse.\n\n<!-- lastro: generated below from the proposal; edit the prose above -->\n\n## Intents\n\n- **I1** add \`f\` (approved): text\n${applied ? "\n## Applied\n\n- add `f`\n" : ""}`;

function write(file, text, seconds) {
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, text);
  if (seconds) utimesSync(file, seconds, seconds);
}
const record = (tree, slug) => join(tree, ".lastro", "proposals", `${slug}.json`);
const put = (tree, p, seconds = 1_700_000_000) => write(record(tree, p.slug), JSON.stringify(p), seconds);
function onMain(r, docs) {
  for (const [slug, applied] of docs) write(join(r.main, "docs", "proposals", `${slug}.md`), document(slug, applied));
  git(r.main, "add", "docs");
  git(r.main, "commit", "-q", "-m", "docs");
}

async function start(r) {
  const s = await serve({ hub: true, dir: join(r.main, ".lastro") });
  r.stop.push(() => s.close());
  const at = `http://127.0.0.1:${s.port}/`;
  return { at, list: async () => { const res = await fetch(`${at}api/proposals`); return { status: res.status, ...(await res.json()) }; } };
}

/** What `read` gives, read once for this process: every case of a model comes from one answer of one server. */
const once = (read) => {
  let kept;
  return () => (kept ??= read());
};

// I1: both the server's own page and a worktree's are the app, and neither is a list of links.
const homes = once(() =>
  withRepo({ wt: true }, async (r) => {
    put(join(r.root, "wt"), proposal("open-one", "open"));
    const { at } = await start(r);
    const page = async (p) => (await fetch(at + p)).text();
    return { home: await page(""), worktree: await page("w/wt/") };
  }),
);
export async function opHome({ page }) {
  const html = (await homes())[page];
  return { app: html.includes("<title>Lastro review</title>") && html.includes('name="lastro-hub"') === (page === "home"), worktreeLinks: /<a |data-worktree/.test(html) };
}

// I3: the state of a proposal, from its newest record and from what main says; the filter is the app's own.
const states = once(() =>
  withRepo({ old: false }, async (r) => {
    const cases = RECORDS.flatMap((rec) => MAINS.map((main) => ({ rec, main, slug: `${rec}-${main}` })));
    onMain(r, cases.filter((c) => c.main !== "absent").map((c) => [c.slug, c.main === "applied"]));
    for (const c of cases.filter((c) => c.rec !== "none")) put(join(r.root, "old"), proposal(c.slug, c.rec));
    const hub = await start(r);
    const list = await hub.list();
    const docs = {};
    for (const p of list.proposals.filter((p) => !p.at)) docs[p.slug] = (await fetch(`${hub.at}api/document?proposal=${p.slug}`)).status === 200;
    return { list, docs };
  }),
);
export async function opState({ record: rec, main }) {
  const { list, docs } = await states();
  const row = list.proposals.find((p) => p.slug === `${rec}-${main}`);
  const [byDefault, inDone, inAll] = SHOWN.map((s) => !!row && inState(row, s));
  return { state: row?.state ?? "none", byDefault, inDone, inAll, opens: !row ? "nothing" : row.at ? "worktree" : docs[row.slug] ? "document" : "nothing" };
}

// I2: which worktrees are served, and whose proposals are in the list as it opens.
const kinds = once(() =>
  withRepo({}, async (r) => {
    const names = [];
    for (const config of [true, false])
      for (const records of ["none", "open", "closed"]) {
        const name = `wt-${config}-${records}`;
        const tree = await r.add(name, config);
        if (records !== "none") put(tree, proposal(`of-${name}`, records));
        names.push(name);
      }
    const hub = await start(r);
    const served = {};
    for (const n of names) served[n] = (await fetch(`${hub.at}w/${n}/api/health`)).status === 200;
    return { served, rows: (await hub.list()).proposals.filter((p) => inState(p, SHOWN[0])) };
  }),
);
export async function opWorktrees({ config, records }) {
  const name = `wt-${config}-${records}`;
  const { served, rows } = await kinds();
  return { served: served[name], listed: rows.some((p) => p.slug === `of-${name}`), appears: JSON.stringify(rows).includes(`"${name}"`) };
}

// I4, I5: one row for a proposal with copies, from the newest; its worktrees only while it is not on main.
const NAMES = { false: ["one", "two", "three"], true: ["x/same", "y/same", "z/same"] };
const copied = once(() =>
  withRepo({}, async (r) => {
    for (const n of [...NAMES.false, ...NAMES.true]) await r.add(n, false);
    const docs = [];
    for (const sameFolder of [false, true])
      for (const main of [false, true])
        for (const copies of [1, 2, 3])
          for (let newest = 0; newest < copies; newest++) {
            const slug = `c${copies}-n${newest}-${main}-${sameFolder}`;
            if (main) docs.push([slug, false]);
            for (let i = 0; i < copies; i++) put(join(r.root, NAMES[sameFolder][i]), proposal(slug, i === newest ? "approved" : "open", { name: `copy ${i}` }), 1_700_000_000 + (i === newest ? 1000 : i));
          }
    onMain(r, docs);
    const hub = await start(r);
    const list = await hub.list();
    // Where each address leads: the workspace it serves.
    const dirs = {};
    for (const at of new Set(list.proposals.flatMap((p) => [p.at, ...p.worktrees.map((w) => w.at)]))) dirs[at] = (await (await fetch(`${hub.at}${at}api/health`)).json()).dir;
    return { list, dirs, root: r.root };
  }),
);
export async function opCopies({ copies, newest, onMain: main, sameFolder }) {
  const { list, dirs, root } = await copied();
  const rows = list.proposals.filter((p) => p.slug === `c${copies}-n${newest}-${main}-${sameFolder}`);
  const row = rows[0];
  if (!row) return { rows: 0, newestState: false, opensNewest: false, pill: false, others: 0, menuAll: false, distinct: false };
  const dirOf = (i) => join(root, NAMES[sameFolder][i], ".lastro");
  const ends = (at, i) => dirs[at].toLowerCase().endsWith(dirOf(i).slice(root.length).toLowerCase());
  const order = [newest, ...[0, 1, 2].slice(0, copies).filter((i) => i !== newest).sort((a, b) => b - a)];
  const times = row.worktrees.map((w) => Date.parse(w.changedAt));
  return {
    rows: rows.length,
    newestState: row.status === "approved" && row.name === `copy ${newest}`,
    opensNewest: ends(row.at, newest),
    pill: row.worktrees.length > 0,
    others: Math.max(0, row.worktrees.length - 1),
    menuAll: row.worktrees.length === copies && order.every((i, k) => ends(row.worktrees[k].at, i)) && times.every((t, k) => t > 0 && (k === 0 || times[k - 1] >= t)),
    distinct: new Set(row.worktrees.map((w) => w.name)).size === row.worktrees.length,
  };
}

// I8: what the list gets of a proposal.
const sent = once(() =>
  withRepo({}, async (r) => {
    put(r.main, proposal("light", "open"));
    return (await (await start(r)).list()).proposals[0];
  }),
);
export const opLight = async ({ field }) => ({ sent: field in (await sent()) });

// I8: the open pages are told when something of the list changed, and only then.
export async function opLive({ change }) {
  return withRepo({ wt: true }, async (r) => {
    const wt = join(r.root, "wt");
    put(wt, proposal("one", "open"));
    const { at } = await start(r);
    const ac = new AbortController();
    const reader = (await fetch(`${at}api/events`, { signal: ac.signal })).body.getReader();
    await reader.read();
    if (change === "proposal") put(wt, proposal("one", "approved"), 1_700_000_500);
    if (change === "worktree-created") await r.add("late", false).then((t) => put(t, proposal("two", "open")));
    if (change === "worktree-removed") git(r.main, "worktree", "remove", "--force", wt);
    const told = reader.read().then((c) => new TextDecoder().decode(c.value).includes("event: change"), () => false);
    // Ten looks: enough for a change to show, and for nothing to show when there was none.
    const quiet = new Promise((ok) => setTimeout(() => ok(false), change === "none" ? 2500 : 20_000));
    const out = { told: await Promise.race([told, quiet]) };
    ac.abort();
    return out;
  });
}

// I9: a record that cannot be read names its worktree, and the others' proposals stay.
export async function opBroken({ broken }) {
  return withRepo({ bad: true, good: true }, async (r) => {
    put(join(r.root, "good"), proposal("good-one", "open"));
    if (broken !== "none") write(record(join(r.root, "bad"), "bad-one"), broken === "bad-json" ? "{ not json" : "");
    const list = await (await start(r)).list();
    return { answers: list.status === 200, others: list.proposals.some((p) => p.slug === "good-one"), named: list.errors.some((e) => e.name === "bad" && e.error !== "") };
  });
}
