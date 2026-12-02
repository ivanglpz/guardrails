import type { Diagnostic, Violation } from "../../../core/domain/diagnostics.js";

export interface TscDiagnostic {
  readonly file: string;
  readonly line: number;
  readonly column: number;
  readonly code: string;
  readonly message: string;
}

const GENERIC_ESLINT_FIX = "Change the code so the rule passes. Do not add eslint-disable, @ts-ignore or any to silence it.";
const TSC_FIX = "Fix the type error at its source (correct the type or the value). Do not cast through any or use @ts-ignore.";

export function eslintDiagnostic(violation: Violation, fixes: Readonly<Record<string, string>>): Diagnostic {
  return { ...violation, tool: "eslint", fix: fixes[violation.rule] ?? GENERIC_ESLINT_FIX };
}

export function tscDiagnostic(diagnostic: TscDiagnostic): Diagnostic {
  return { file: diagnostic.file, line: diagnostic.line, column: diagnostic.column, tool: "tsc", rule: diagnostic.code, message: diagnostic.message, severity: "error", fix: TSC_FIX };
}

const TSC_LINE = /^(.+?)\((\d+),(\d+)\): error (TS\d+): (.*)$/;

export function parseTscOutput(output: string): readonly TscDiagnostic[] {
  return output.split("\n").flatMap((raw) => {
    const match = TSC_LINE.exec(raw.trim());
    if (match === null) return [];
    return [{ file: match[1] ?? "", line: Number(match[2]), column: Number(match[3]), code: match[4] ?? "", message: match[5] ?? "" }];
  });
}
