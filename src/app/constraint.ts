import type { AppError } from "../domain/errors.js";
import type { Violation } from "../domain/diagnostics.js";
import type { Result } from "../domain/result.js";
import { ok } from "../domain/result.js";
import type { Change, Check, Profile, Requirement } from "../domain/types.js";

export type Layer = "claude" | "git-hook" | "ci" | "github" | "lint" | "types" | "api";

export interface Ctx {
  readonly root: string;
  readonly profile: Profile;
  readonly owner?: string;
  readonly execute?: boolean;
}

export interface InstallOutcome {
  readonly changes: readonly Change[];
  readonly notes: readonly string[];
  readonly violations: readonly Violation[];
  readonly levels: Readonly<Record<string, string>>;
}

export type Installed = Result<InstallOutcome, AppError>;

export interface Constraint {
  readonly id: string;
  readonly title: string;
  readonly layer: Layer;
  readonly why: string;
  notApplicable(profile: Profile): string | null;
  requires(profile: Profile): readonly Requirement[];
  isInstalled(ctx: Ctx): boolean;
  install(ctx: Ctx): Installed;
  verify(ctx: Ctx): readonly Check[];
}

export function outcome(changes: readonly Change[], notes: readonly string[] = []): InstallOutcome {
  return { changes, notes, violations: [], levels: {} };
}

export function installed(changes: readonly Change[], notes: readonly string[] = []): Installed {
  return ok(outcome(changes, notes));
}
