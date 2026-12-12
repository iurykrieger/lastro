// Intent kinds (P-025) as library calls: the demonstrations an intent's kinds require, and the guides
// `lastro demonstrate` hands the agent with them, read from the repository's guides folder.
import { DEFAULT_GUIDES_FOLDER, demonstrateTargets, demonstrationGuides, requiredDemonstrations, type Proposal } from "lastro";

/** What an intent with these kinds must be demonstrated with: the union of what each kind requires. */
export const requiredFor = (kinds: string[]) => requiredDemonstrations(kinds);

/** The guide of each required demonstration, as the next `lastro demonstrate` round hands it over. */
export function guidesFor(p: Proposal, read: (path: string) => string | undefined, folder = DEFAULT_GUIDES_FOLDER) {
  const targets = demonstrateTargets(p, { proposal: p.id, demonstrations: [] });
  return demonstrationGuides(targets, folder, read).map(({ kind, path, missing }) => ({ kind, path, missing: !!missing }));
}
