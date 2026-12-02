import type { LintOutcome } from "./eslint-output.js";
import type { Protection } from "./protection.js";
import type { RulesState } from "./eslint-state.js";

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
  readonly protection: Protection;
  readonly notInstalled: number;
}

export function failingReasons(input: FailingInput): readonly string[] {
  return [
    ...(input.errors + input.warnings > 0 ? [`${input.errors + input.warnings} lint violations`] : []),
    ...(input.disablesWithoutReason > 0 ? [`${input.disablesWithoutReason} eslint-disable without a reason`] : []),
    ...(input.warnRules.length > 0 ? [`${input.warnRules.length} rules still at warn: ${input.warnRules.join(", ")}`] : []),
    ...(input.typeErrors !== null && input.typeErrors > 0 ? [`${input.typeErrors} type errors`] : []),
    ...(input.protection.status === "missing" ? [`base branch protection incomplete: ${input.protection.missing.join(", ")}`] : []),
    ...(input.notInstalled > 0 ? [`${input.notInstalled} constraints not installed (guardrails plan)`] : []),
  ];
}
