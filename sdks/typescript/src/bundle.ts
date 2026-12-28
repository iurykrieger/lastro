/**
 * A proposal's bundle (P-carry-proposal-between-machines): everything local to one open proposal (its record, runs,
 * stages, summary and snapshots, all under `.lastro/`) in one canonical JSON file, so a proposal reviewed on one
 * machine can be proved and applied on another. The bundle checks itself; it proves integrity, not who approved.
 */
import { canonicalJson } from "./artifact.js";
import { sha256Hex } from "./sha256.js";
import { ProposalError, baselineOf, isProposalApproved, type Feature, type Proposal } from "./proposal.js";

export const BUNDLE_FORMAT = "bundle/1";

/** One file of the bundle: its path inside the workspace folder (with `/`), its sha256 and its bytes in base64. */
export interface BundleFile {
  path: string;
  sha256: string;
  base64: string;
}

export interface ProposalBundle {
  lastro: typeof BUNDLE_FORMAT;
  proposal: string;
  baseline: string;
  files: BundleFile[];
  /** sha256 over the canonical JSON of every other field. */
  sha256: string;
}

export interface LocalFile {
  path: string;
  bytes: Uint8Array;
}

/** The bundle file's name: `P-<slug>.lastro-bundle.json`. */
export const bundleFileName = (id: string) => `${id}.lastro-bundle.json`;

/** The receipt that bundles exported before the summary existed carry: accepted, and not written. */
const isOldReceipt = (id: string, path: string) => path === `proposals/${id}.receipt.md`;

/** The files of a proposal inside the workspace folder: its record and logs, and its snapshot folder. */
export const proposalFileOf = (id: string, path: string) =>
  [".json", ".runs.jsonl", ".stages.jsonl", ".summary.md"].some((ext) => path === `proposals/${id}${ext}`) || path.startsWith(`docs/${id}/`);

export function bundleHash(b: Omit<ProposalBundle, "sha256">): string {
  return sha256Hex(canonicalJson({ lastro: b.lastro, proposal: b.proposal, baseline: b.baseline, files: b.files }));
}

/** The bundle as it is written to disk: canonical JSON, so the same content gives the same bytes in every SDK. */
export const bundleText = (b: ProposalBundle) => canonicalJson(b) + "\n";

/**
 * Bundle a proposal's local files. Refuses when a snapshot the proposal records is missing or does not match its
 * recorded sha256, naming the file.
 */
export function buildBundle(p: Proposal, files: LocalFile[]): ProposalBundle {
  const byPath = new Map(files.map((f) => [f.path, f]));
  const problems: string[] = [];
  for (const s of p.snapshots ?? []) {
    const f = byPath.get(s.path);
    if (!f) problems.push(`snapshot ${s.path} is missing`);
    else if (sha256Hex(f.bytes) !== s.sha256) problems.push(`snapshot ${s.path} does not match its recorded sha256`);
  }
  if (problems.length) throw new ProposalError(problems);
  const out = [...files]
    .sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0))
    .map((f) => ({ path: f.path, sha256: sha256Hex(f.bytes), base64: toBase64(f.bytes) }));
  const body = { lastro: BUNDLE_FORMAT, proposal: p.id, baseline: p.baseline, files: out } as const;
  return { ...body, sha256: bundleHash(body) };
}

/** Why a path may not be written: it leaves the workspace or is not one of the proposal's files. */
function pathProblem(id: string, path: string): string | undefined {
  if (path.includes("\\")) return `${path}: a bundle path uses / only`;
  if (path.startsWith("/") || /^[A-Za-z]:/.test(path)) return `${path}: a bundle path is relative to the workspace`;
  if (path.split("/").some((s) => s === ".." || s === "." || s === "")) return `${path}: a bundle path cannot leave the workspace`;
  if (!proposalFileOf(id, path) && !isOldReceipt(id, path)) return `${path} is not one of ${id}'s files`;
  return undefined;
}

/**
 * Check a bundle before anything is written: its hash and every file's, its paths, the proposal's approval and
 * baseline against the local features, and a different local copy of the same proposal (unless `force`). Every
 * problem is reported at once.
 */
export function checkBundle(b: ProposalBundle, features: Feature[], local?: Proposal, force = false): { proposal: Proposal; files: LocalFile[] } {
  const problems: string[] = [];
  if (b.lastro !== BUNDLE_FORMAT) throw new ProposalError([`not a Lastro bundle (${String(b.lastro)})`]);
  const id = b.proposal;
  if (bundleHash(b) !== b.sha256) problems.push(`the bundle's sha256 does not match its content`);
  const files: LocalFile[] = [];
  for (const f of b.files) {
    const bad = pathProblem(id, f.path);
    if (bad) problems.push(bad);
    const bytes = fromBase64(f.base64);
    if (sha256Hex(bytes) !== f.sha256) problems.push(`${f.path} does not match its sha256`);
    else if (!bad && !isOldReceipt(id, f.path)) files.push({ path: f.path, bytes });
  }
  const record = files.find((f) => f.path === `proposals/${id}.json`);
  let proposal: Proposal | undefined;
  if (!record) problems.push(`the bundle has no proposals/${id}.json`);
  else {
    try {
      proposal = JSON.parse(new TextDecoder().decode(record.bytes)) as Proposal;
    } catch {
      problems.push(`proposals/${id}.json is not JSON`);
    }
  }
  if (proposal) {
    if (proposal.id !== id) problems.push(`the bundle names ${id} but holds ${proposal.id}`);
    if (proposal.hash && !isProposalApproved(proposal)) problems.push(`${id}'s approval does not match its review`);
    if (proposal.baseline !== b.baseline || baselineOf(features) !== b.baseline) problems.push(`the features changed since ${id} was extracted: check out the commit it was reviewed on`);
    if (local && !force && canonicalJson(local) !== canonicalJson(proposal)) problems.push(`${id} already exists here with other content: import with --force to replace it`);
  }
  if (problems.length || !proposal) throw new ProposalError(problems);
  return { proposal, files };
}

const B64 = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";

export function toBase64(bytes: Uint8Array): string {
  let out = "";
  for (let i = 0; i < bytes.length; i += 3) {
    const n = (bytes[i]! << 16) | ((bytes[i + 1] ?? 0) << 8) | (bytes[i + 2] ?? 0);
    out += B64[(n >> 18) & 63]! + B64[(n >> 12) & 63]! + (i + 1 < bytes.length ? B64[(n >> 6) & 63]! : "=") + (i + 2 < bytes.length ? B64[n & 63]! : "=");
  }
  return out;
}

export function fromBase64(text: string): Uint8Array {
  const clean = text.replace(/=+$/, "");
  const out = new Uint8Array(Math.floor((clean.length * 3) / 4));
  let bits = 0;
  let acc = 0;
  let k = 0;
  for (const ch of clean) {
    const v = B64.indexOf(ch);
    if (v < 0) return new Uint8Array(0);
    acc = (acc << 6) | v;
    bits += 6;
    if (bits >= 8) {
      bits -= 8;
      out[k++] = (acc >> bits) & 255;
    }
  }
  return out.subarray(0, k);
}
