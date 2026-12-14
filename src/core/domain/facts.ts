import { CONFIG_PATH } from "./config.js";
import type { GuardrailsConfig } from "./config.js";
import type { JsonObject } from "./types.js";

export interface Probe {
  readonly paths: readonly string[];
  readonly json: readonly string[];
  readonly text: readonly string[];
  readonly tree: readonly { readonly root: string; readonly depth: number }[];
}

export interface GitFacts {
  readonly isRepo: boolean;
  readonly hooksPath: string | null;
  readonly baseBranch: string;
  readonly originUrl: string | null;
}

export interface Facts {
  readonly rootName: string;
  readonly topLevel: readonly string[];
  readonly present: readonly string[];
  readonly json: Readonly<Record<string, JsonObject>>;
  readonly text: Readonly<Record<string, string>>;
  readonly tree: readonly string[];
  readonly workflows: readonly string[];
  readonly git: GitFacts;
  readonly config: GuardrailsConfig;
  readonly codeDirs: readonly string[];
}

export const CORE_PROBE: Probe = {
  paths: [".claude", ".claude/settings.json", "AGENTS.md"],
  json: [CONFIG_PATH],
  text: [],
  tree: [],
};

export function mergeProbes(probes: readonly Probe[]): Probe {
  const union = (pick: (probe: Probe) => readonly string[]): readonly string[] => [...new Set(probes.flatMap(pick))];
  return {
    paths: union((probe) => probe.paths),
    json: union((probe) => probe.json),
    text: union((probe) => probe.text),
    tree: probes.flatMap((probe) => probe.tree),
  };
}

export function hasPath(facts: Facts, path: string): boolean {
  return facts.present.includes(path);
}
