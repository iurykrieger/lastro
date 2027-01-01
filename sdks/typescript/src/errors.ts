/** The errors of the engine's functions, each class told by how its message starts. */

/** An LSL expression that has no value. */
export class LslError extends Error {}

export class ArtifactError extends Error {
  constructor(public readonly problems: string[]) {
    super(`Invalid intent artifact:\n - ${problems.join("\n - ")}`);
  }
}

export class PlanError extends Error {
  constructor(public readonly errors: string[]) {
    super(`Invalid proof plan:\n - ${errors.join("\n - ")}`);
  }
}

export class ProposalError extends Error {
  constructor(public readonly problems: string[]) {
    super(`Invalid proposal:\n - ${problems.join("\n - ")}`);
  }
}

/** The features' links do not make a map: an unknown feature, a bad surface or a cycle. */
export class FeatureMapError extends Error {
  /** The features of the dependency cycle, in cycle order from the smallest slug; empty when there is none. */
  readonly cycle: string[];
  constructor(message: string) {
    super(message);
    this.cycle = message.match(/dependency cycle: (\S+(?: -> \S+)*)/)?.[1]!.split(" -> ").slice(0, -1) ?? [];
  }
}

const LISTS: [string, new (problems: string[]) => Error][] = [
  ["Invalid intent artifact:", ArtifactError],
  ["Invalid proof plan:", PlanError],
  ["Invalid proposal:", ProposalError],
];

export function errorOf(message: string): Error {
  for (const [start, Of] of LISTS) if (message.startsWith(`${start}\n - `)) return new Of(message.slice(start.length + 4).split("\n - "));
  return message.startsWith("LSL: ") ? new LslError(message) : new Error(message);
}
