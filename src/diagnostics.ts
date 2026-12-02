import { fixForRule } from "./catalog/eslint-specs.js";
import type { Violation } from "./lib/eslint.js";
import type { TscDiagnostic } from "./lib/tsc.js";

export interface Diagnostic {
  file: string;
  line: number;
  column: number;
  tool: "eslint" | "tsc" | "exact-deps" | "disable-reason";
  rule: string;
  message: string;
  severity: "error" | "warn";
  fix: string;
}

const GENERIC_ESLINT_FIX = "Change the code so the rule passes. Do not add eslint-disable, @ts-ignore or any to silence it.";
const TSC_FIX = "Fix the type error at its source (correct the type or the value). Do not cast through any or use @ts-ignore.";

export function eslintDiagnostic(violation: Violation): Diagnostic {
  return {
    file: violation.file,
    line: violation.line,
    column: violation.column,
    tool: "eslint",
    rule: violation.rule,
    message: violation.message,
    severity: violation.severity,
    fix: fixForRule(violation.rule) ?? GENERIC_ESLINT_FIX,
  };
}

export function tscDiagnostic(diagnostic: TscDiagnostic): Diagnostic {
  return { file: diagnostic.file, line: diagnostic.line, column: diagnostic.column, tool: "tsc", rule: diagnostic.code, message: diagnostic.message, severity: "error", fix: TSC_FIX };
}

export function capped<T>(items: readonly T[], limit: number): { items: T[]; truncated: boolean } {
  return { items: items.slice(0, limit), truncated: items.length > limit };
}
