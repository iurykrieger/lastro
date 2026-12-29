/**
 * The feature map: how a user or client reaches each feature (its surfaces) and which features it needs (dependsOn).
 *
 * A surface has a kind (screen, route, command or api), a name in the user's words and a locator the driver
 * understands (a URL path, a CLI command, an HTTP method and path, a selector). Both lists are optional on a feature
 * file, so files written before them stay valid. The map is deterministic: features in slug order, every list sorted.
 */
import { call } from "./engine.js";
import { FeatureMapError } from "./errors.js";
import type { Feature } from "./proposal.js";

export type SurfaceKind = "screen" | "route" | "command" | "api";
export const SURFACE_KINDS: readonly SurfaceKind[] = ["screen", "route", "command", "api"];

export interface Surface {
  kind: SurfaceKind;
  /** In the user's words: "the left sidebar's chat list". */
  name: string;
  /** What the driver understands: "/chats", "lastro map", "GET /api/chats", "[data-test=chat-list]". */
  locator: string;
}

/** The surfaces and dependencies a feature may carry. */
export interface FeatureLinks {
  surfaces?: Surface[];
  dependsOn?: string[];
}

export { FeatureMapError } from "./errors.js";

/** Problems with one feature's surfaces; empty when they are valid. */
export function surfaceProblems(f: { slug: string } & FeatureLinks): string[] {
  return call("surfaceProblems", f);
}

export interface MapEntry {
  id?: string;
  slug: string;
  name: string;
  surfaces: Surface[];
  /** False when the feature has no surface: the driver cannot reach it. */
  reachable: boolean;
  dependsOn: string[];
  /** The features that depend on this one directly. */
  dependents: string[];
}

export interface FeatureMap {
  features: MapEntry[];
}

type Linked = Pick<Feature, "id" | "slug" | "name"> & FeatureLinks;

/**
 * Build the map. Throws FeatureMapError when a surface is malformed, when a feature depends on a feature that does
 * not exist (or that `removed` lists), or when the dependencies form a cycle, naming the features in it.
 */
export function featureMap(features: Linked[], removed: string[] = []): FeatureMap {
  return mapped(() => call("featureMap", features, removed));
}

/** Every feature that depends, directly or through others, on one of `changed`; the changed ones are not listed. */
export function affectedBy(map: FeatureMap, changed: string[]): string[] {
  return call("affectedBy", map, changed);
}

/** The map as text, the output of `lastro map`. */
export function renderFeatureMap(map: FeatureMap, affected: string[] = []): string {
  return call("renderFeatureMap", map, affected);
}

/**
 * The surfaces and dependencies of a modified feature: the ones it has, plus the ones added, minus the ones removed.
 * Removing one it does not have is refused, so a modify can never drop the surfaces it did not mention.
 */
export function mergeLinks(existing: FeatureLinks, change: { addSurfaces?: Surface[]; removeSurfaces?: string[]; addDependsOn?: string[]; removeDependsOn?: string[] }): FeatureLinks {
  return mapped(() => call("mergeLinks", existing, change));
}

function mapped<T>(make: () => T): T {
  try {
    return make();
  } catch (e) {
    throw new FeatureMapError((e as Error).message);
  }
}
