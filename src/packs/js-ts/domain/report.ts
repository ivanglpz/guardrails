import type { Diagnostic } from "../../../core/domain/diagnostics.js";
import type { Skipped } from "../../../core/domain/pack.js";
import type { JsTsData } from "./data.js";
import { eslintDiagnostic, tscDiagnostic } from "./diagnostics-js.js";
import type { TscDiagnostic } from "./diagnostics-js.js";
import type { LintOutcome } from "./eslint-output.js";
import type { RulesState } from "./eslint-state.js";
import { installDevCommand } from "./profile-pure.js";

export const EXACT_DEPS_RULE = "exact-deps";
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
    rule: EXACT_DEPS_RULE,
    message: `${entry} is not an exact version`,
    severity: "warn" as const,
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
  readonly regressions: readonly string[];
  readonly disablesWithoutReason: number;
  readonly typeErrors: number | null;
}

export function failingReasons(input: FailingInput): readonly string[] {
  return [
    ...(input.errors > 0 ? [`${input.errors} lint errors`] : []),
    ...input.regressions.map((entry) => `ratchet: ${entry}`),
    ...(input.disablesWithoutReason > 0 ? [`${input.disablesWithoutReason} eslint-disable without a reason`] : []),
    ...(input.typeErrors !== null && input.typeErrors > 0 ? [`${input.typeErrors} type errors`] : []),
  ];
}

export function ratchetDiagnostic(entry: { readonly rule: string; readonly count: number; readonly baseline: number }): Diagnostic {
  return {
    file: "eslint/guardrails/rules.json",
    line: 0,
    column: 0,
    tool: "ratchet",
    rule: `ratchet/${entry.rule}`,
    message: `${entry.rule} ${String(entry.count)} > baseline ${String(entry.baseline)}. Violations of a rule at warn can only go down.`,
    severity: "error",
    fix: `Fix the new ${entry.rule} violations listed above (they are the warnings for this rule). When the count reaches 0 the rule is promoted to error by itself.`,
  };
}

export function withoutIgnored(lint: LintOutcome | null, isIgnored: (rule: string) => boolean): LintOutcome | null {
  return lint === null ? null : { ...lint, violations: lint.violations.filter((item) => !isIgnored(item.rule)), fatal: lint.fatal.filter((item) => !isIgnored(item.rule)) };
}

const RANK: Readonly<Record<string, number>> = { off: 0, warn: 1, error: 2 };

export interface RuleOverride {
  readonly rule: string;
  readonly expected: string;
  readonly actual: string;
}

export function findOverrides(expected: Readonly<Record<string, string>>, resolved: Readonly<Record<string, string>>): readonly RuleOverride[] {
  return Object.entries(expected)
    .filter(([rule, level]) => resolved[rule] !== undefined && (RANK[resolved[rule] ?? "error"] ?? 2) < (RANK[level] ?? 0))
    .map(([rule, level]) => ({ rule, expected: level, actual: resolved[rule] ?? "off" }));
}

export function overrideDiagnostic(entry: RuleOverride, file: string): Diagnostic {
  return {
    file,
    line: 0,
    column: 0,
    tool: "override",
    rule: `override/${entry.rule}`,
    message: `${file} lowers ${entry.rule} to ${entry.actual} after guardrailsConfig; guardrails registers it at ${entry.expected}.`,
    severity: "warn",
    fix: `Delete the override of ${entry.rule} in ${file}. If the repo still has violations, keep the rule at warn in eslint/guardrails/rules.json so the ratchet counts them and moves it to error at 0.`,
  };
}
