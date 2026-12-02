import type { Change, Check, Profile, Requirement } from "../types.js";
import type { Violation } from "../lib/eslint.js";

export type Layer = "claude" | "git-hook" | "ci" | "github" | "lint" | "types" | "api";

export interface Ctx {
  root: string;
  profile: Profile;
  owner?: string;
  execute?: boolean;
}

export interface InstallOutcome {
  changes: Change[];
  notes: string[];
  violations: Violation[];
  levels: Record<string, string>;
}

export interface Constraint {
  id: string;
  title: string;
  layer: Layer;
  why: string;
  notApplicable(profile: Profile): string | null;
  requires(profile: Profile): Requirement[];
  isInstalled(ctx: Ctx): boolean;
  install(ctx: Ctx): InstallOutcome;
  verify(ctx: Ctx): Check[];
}

export function outcome(changes: Change[], notes: string[] = []): InstallOutcome {
  return { changes, notes, violations: [], levels: {} };
}
