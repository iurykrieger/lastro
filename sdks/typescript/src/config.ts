/** What a person decides about the project, `.lastro.yaml` at the root. The engine reads and checks the file (see workspace.ts). */
export const CONFIG_FILE = ".lastro.yaml";

export const ENFORCEMENT_LEVELS = ["required", "warn", "none"] as const;
export type EnforcementLevel = (typeof ENFORCEMENT_LEVELS)[number];

export interface PluginOptions {
  enabled?: boolean;
  cli?: string;
  dir?: string;
  build?: string;
  prove?: string;
  allow?: string[];
  maxIterations?: number;
  ui?: boolean;
  browser?: string;
}

/** `.lastro.yaml` as read, validated, before defaults. */
export interface ProjectConfig {
  language?: string;
  review?: { approvals?: number; submitterCanApprove?: boolean };
  proofs?: { enforcement?: EnforcementLevel; jobs?: number };
  docs?: string;
  demonstrations?: { guides?: string };
  drivers?: Record<string, unknown>;
  plugin?: PluginOptions;
}

