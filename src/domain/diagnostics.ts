import { fixForRule } from "./catalog-specs.js";

export interface Violation {
  readonly file: string;
  readonly line: number;
  readonly column: number;
  readonly rule: string;
  readonly message: string;
  readonly severity: "error" | "warn";
}

export interface TscDiagnostic {
  readonly file: string;
  readonly line: number;
  readonly column: number;
  readonly code: string;
  readonly message: string;
}

export interface Diagnostic extends Violation {
  readonly tool: "eslint" | "tsc" | "exact-deps" | "disable-reason";
  readonly fix: string;
}

const GENERIC_ESLINT_FIX = "Change the code so the rule passes. Do not add eslint-disable, @ts-ignore or any to silence it.";
const TSC_FIX = "Fix the type error at its source (correct the type or the value). Do not cast through any or use @ts-ignore.";

export function eslintDiagnostic(violation: Violation): Diagnostic {
  return { ...violation, tool: "eslint", fix: fixForRule(violation.rule) ?? GENERIC_ESLINT_FIX };
}

export function tscDiagnostic(diagnostic: TscDiagnostic): Diagnostic {
  return { file: diagnostic.file, line: diagnostic.line, column: diagnostic.column, tool: "tsc", rule: diagnostic.code, message: diagnostic.message, severity: "error", fix: TSC_FIX };
}

export function capped<T>(items: readonly T[], limit: number): { readonly items: readonly T[]; readonly truncated: boolean } {
  return { items: items.slice(0, limit), truncated: items.length > limit };
}

const LINT_LINE = /^(.+?)\((\d+),(\d+)\): error (TS\d+): (.*)$/;

export function parseTscOutput(output: string): readonly TscDiagnostic[] {
  return output.split("\n").flatMap((raw) => {
    const match = LINT_LINE.exec(raw.trim());
    if (match === null) return [];
    return [{ file: match[1] ?? "", line: Number(match[2]), column: Number(match[3]), code: match[4] ?? "", message: match[5] ?? "" }];
  });
}
