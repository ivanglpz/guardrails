import type { Constraint, Ctx } from "./constraint.js";
import type { Diagnostic } from "./diagnostics.js";
import type { AppError } from "./errors.js";
import type { Facts, Probe } from "./facts.js";
import type { Signal } from "./learn.js";
import type { Result } from "./result.js";
import type { Change, CommandOutput, JsonObject, Profile, Requirement } from "./types.js";

export interface Detection {
  readonly confidence: number;
  readonly evidence: readonly string[];
}

export interface Commands {
  installDev(profile: Profile, packages: readonly string[]): string;
  exec(profile: Profile, bin: string, args: string): string;
  cliRequirement(profile: Profile): readonly Requirement[];
}

export interface ToolAdapter {
  readonly id: string;
  command(profile: Profile): string | null;
}

export interface Tools {
  readonly linter: ToolAdapter | null;
  readonly typecheck: ToolAdapter | null;
  readonly formatter: ToolAdapter | null;
  readonly test: ToolAdapter | null;
}

export interface CiContribution {
  setup(profile: Profile): readonly string[];
  steps(profile: Profile): readonly string[];
  ciSteps?(profile: Profile): readonly string[];
  dependabot(profile: Profile): readonly { readonly ecosystem: string; readonly directory: string }[];
  preflight(profile: Profile): AppError | null;
}

export interface HookBootstrap {
  active(ctx: Ctx): boolean;
  ensure(ctx: Ctx): Result<readonly Change[], AppError>;
}

export interface HookFragments {
  readonly editPatterns: readonly string[];
  readonly bootstrap: HookBootstrap | null;
  preCommit(profile: Profile): string;
  claudeEdit(profile: Profile): string;
}

export interface TestingSpec {
  readonly runner: "vitest" | "jest";
  readonly packages: readonly string[];
  readonly configFile: string;
  readonly script: string;
  readonly coverageSummary: string;
  config(profile: Profile): string;
}

export interface Skipped {
  readonly tool: string;
  readonly reason: string;
}

export interface PackAnalysis {
  readonly pack: string;
  readonly ran: boolean;
  readonly diagnostics: readonly Diagnostic[];
  readonly skipped: readonly Skipped[];
  readonly metrics: JsonObject;
  readonly failing: readonly string[];
  readonly debt: Readonly<Record<string, number>>;
  readonly lines: readonly string[];
  readonly missingFix: string | null;
  readonly phasesMs: Readonly<Record<string, number>>;
  readonly ratchetCounts?: Readonly<Record<string, number>>;
}

export interface RuleRequest {
  readonly name: string;
  readonly message: string;
  readonly selector: string;
  readonly bad: string;
  readonly good: string;
  readonly files: readonly string[];
  readonly promote: boolean;
  readonly from: string | undefined;
}

export interface Pack {
  readonly id: string;
  readonly title: string;
  readonly extends: readonly string[];
  readonly probe: Probe;
  detect(facts: Facts): Detection;
  profile(facts: Facts): JsonObject;
  readonly constraints: readonly Constraint[];
  readonly fixes: Readonly<Record<string, string>>;
  readonly signals?: readonly Signal[];
  readonly testing?: TestingSpec;
  readonly tools: Tools;
  readonly commands: Commands | null;
  readonly ci: CiContribution | null;
  readonly hooks: HookFragments | null;
  analyze(ctx: Ctx, paths: readonly string[]): Promise<PackAnalysis>;
  addRule?(ctx: Ctx, request: RuleRequest): Result<CommandOutput, AppError>;
  ratchet?(ctx: Ctx, counts: Readonly<Record<string, number>>): readonly Diagnostic[];
  describe(profile: Profile): readonly string[];
}
