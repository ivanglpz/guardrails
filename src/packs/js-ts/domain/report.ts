import type { Diagnostic } from "../../../core/domain/diagnostics.js";
import type { Skipped } from "../../../core/domain/pack.js";
import type { JsTsData } from "./data.js";
import { eslintDiagnostic, tscDiagnostic } from "./diagnostics-js.js";
import type { TscDiagnostic } from "./diagnostics-js.js";
import type { LintOutcome } from "./eslint-output.js";
import type { RulesState } from "./eslint-state.js";
import { installDevCommand } from "./profile-pure.js";

export const REASON_RULE = "guardrails/require-disable-reason";

export interface TscLike {
  readonly ran: boolean;
  readonly diagnostics: readonly TscDiagnostic[];
  readonly error: string | null;
}

export function skippedTools(lint: LintOutcome | null, tsc: TscLike | null): readonly Skipped[] {
  const eslint = lint === null ? [{ tool: "eslint", reason: "eslint is not installed" }] : lint.ran ? [] : [{ tool: "eslint", reason: lint.error ?? "eslint failed to run" }];
  const types = tsc === null ? [{ tool: "tsc", reason: "TypeScript not detected" }] : tsc.ran ? [] : [{ tool: "tsc", reason: tsc.error ?? "tsc failed to run" }];
  return [...eslint, ...types];
}

export function dependencyDiagnostics(data: JsTsData): readonly Diagnostic[] {
  if (!data.exactDeps.script) return [];
  return data.exactDeps.loose.map((entry) => ({
    file: "package.json",
    line: 0,
    column: 0,
    tool: "exact-deps",
    rule: "exact-deps",
    message: `${entry} is not an exact version`,
    severity: "error" as const,
    fix: `Pin it to the exact version in the lockfile (no ^ or ~): ${installDevCommand(data.packageManager, ["<pkg>@<exact version>"])}.`,
  }));
}

export function disableDiagnostics(findings: readonly { readonly file: string; readonly line: number; readonly hasReason: boolean }[], handled: ReadonlySet<string>): readonly Diagnostic[] {
  return findings
    .filter((found) => !found.hasReason && !handled.has(`${found.file}:${found.line}`))
    .map((found) => ({
      file: found.file,
      line: found.line,
      column: 1,
      tool: "disable-reason",
      rule: "eslint-disable-without-reason",
      message: "eslint-disable without a reason",
      severity: "error" as const,
      fix: "Write `eslint-disable-next-line <rule> -- <why the rule cannot be satisfied here>`, or fix the code so no disable is needed.",
    }));
}

export function toolDiagnostics(lint: LintOutcome | null, tsc: TscLike | null, fixes: Readonly<Record<string, string>>): readonly Diagnostic[] {
  const eslint = lint?.ran === true ? [...lint.violations, ...lint.fatal].map((violation) => eslintDiagnostic(violation, fixes)) : [];
  const types = tsc?.ran === true ? tsc.diagnostics.map(tscDiagnostic) : [];
  return [...eslint, ...types];
}

export function topRules(violations: LintOutcome["violations"]): readonly { readonly rule: string; readonly count: number }[] {
  const counts = violations.reduce<Readonly<Record<string, number>>>((acc, violation) => ({ ...acc, [violation.rule]: (acc[violation.rule] ?? 0) + 1 }), {});
  return Object.entries(counts)
    .toSorted((a, b) => b[1] - a[1])
    .slice(0, 15)
    .map(([rule, count]) => ({ rule, count }));
}

export function rulesAt(state: RulesState, level: "warn" | "off"): readonly string[] {
  return Object.entries(state.rules)
    .filter(([, entry]) => entry.level === level)
    .map(([name]) => name);
}

export interface FailingInput {
  readonly errors: number;
  readonly warnings: number;
  readonly disablesWithoutReason: number;
  readonly warnRules: readonly string[];
  readonly typeErrors: number | null;
}

export function failingReasons(input: FailingInput): readonly string[] {
  return [
    ...(input.errors + input.warnings > 0 ? [`${input.errors + input.warnings} lint violations`] : []),
    ...(input.disablesWithoutReason > 0 ? [`${input.disablesWithoutReason} eslint-disable without a reason`] : []),
    ...(input.warnRules.length > 0 ? [`${input.warnRules.length} rules still at warn: ${input.warnRules.join(", ")}`] : []),
    ...(input.typeErrors !== null && input.typeErrors > 0 ? [`${input.typeErrors} type errors`] : []),
  ];
}

