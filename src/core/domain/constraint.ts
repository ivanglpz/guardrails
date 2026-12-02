import type { AppError } from "./errors.js";
import type { Violation } from "./diagnostics.js";
import type { Pack } from "./pack.js";
import type { Result } from "./result.js";
import { ok } from "./result.js";
import type { Change, Check, Profile, Requirement } from "./types.js";

export type Layer = "claude" | "git-hook" | "ci" | "github" | "lint" | "types" | "tests" | "api";

export interface Ctx {
  readonly root: string;
  readonly profile: Profile;
  readonly packs: readonly Pack[];
  readonly owner?: string;
  readonly execute?: boolean;
  readonly gradual?: boolean;
  readonly readOnly?: boolean;
}

export interface InstallOutcome {
  readonly changes: readonly Change[];
  readonly notes: readonly string[];
  readonly violations: readonly Violation[];
  readonly levels: Readonly<Record<string, string>>;
}

export type Installed = Result<InstallOutcome, AppError>;

export interface Batch {
  readonly id: string;
  readonly payload: unknown;
  run(ctx: Ctx, payloads: readonly unknown[]): Installed;
}

export interface Constraint {
  readonly batch?: Batch;
  readonly id: string;
  readonly title: string;
  readonly layer: Layer;
  readonly why: string;
  notApplicable(profile: Profile): string | null;
  requires(profile: Profile, packs: readonly Pack[]): readonly Requirement[];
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
