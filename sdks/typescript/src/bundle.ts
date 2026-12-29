/**
 * A proposal's bundle (P-carry-proposal-between-machines): everything local to one open proposal (its record, runs,
 * stages, summary and snapshots, all under `.lastro/`) in one canonical JSON file, so a proposal reviewed on one
 * machine can be proved and applied on another. The bundle checks itself; it proves integrity, not who approved.
 */
import { call } from "./engine.js";
import { type Feature, type Proposal } from "./proposal.js";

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

/** The bundle file's name: `<slug>.lastro-bundle.json`. */
export const bundleFileName = (slug: string) => `${slug}.lastro-bundle.json`;

/** The files of a proposal inside the workspace folder: its record and logs, and its snapshot folder. */
export const proposalFileOf = (slug: string, path: string) =>
  [".json", ".runs.jsonl", ".stages.jsonl", ".summary.md"].some((ext) => path === `proposals/${slug}${ext}`) || path.startsWith(`docs/${slug}/`);

export function bundleHash(b: Omit<ProposalBundle, "sha256">): string {
  return call("bundleHash", b);
}

/** The bundle as it is written to disk: canonical JSON, so the same content gives the same bytes in every SDK. */
export const bundleText = (b: ProposalBundle): string => call("bundleText", b);

/**
 * Bundle a proposal's local files. Refuses when a snapshot the proposal records is missing or does not match its
 * recorded sha256, naming the file.
 */
export function buildBundle(p: Proposal, files: LocalFile[]): ProposalBundle {
  return call("buildBundle", p, files.map((f) => ({ path: f.path, base64: toBase64(f.bytes) })));
}

/**
 * Check a bundle before anything is written: its hash and every file's, its paths, the proposal's approval and
 * baseline against the local features, and a different local copy of the same proposal (unless `force`). Every
 * problem is reported at once.
 */
export function checkBundle(b: ProposalBundle, features: Feature[], local?: Proposal, force = false): { proposal: Proposal; files: LocalFile[] } {
  const out = call<{ proposal: Proposal; files: { path: string; base64: string }[] }>("checkBundle", b, features, local, force);
  return { proposal: out.proposal, files: out.files.map((f) => ({ path: f.path, bytes: fromBase64(f.base64) })) };
}

export function toBase64(bytes: Uint8Array): string {
  let text = "";
  for (let i = 0; i < bytes.length; i += 0x8000) text += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(text);
}

export function fromBase64(text: string): Uint8Array {
  return Uint8Array.from(atob(text), (c) => c.charCodeAt(0));
}
