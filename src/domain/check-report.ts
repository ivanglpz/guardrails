import { eslintDiagnostic, tscDiagnostic } from "./diagnostics.js";
import type { Diagnostic, TscDiagnostic } from "./diagnostics.js";
import type { LintOutcome } from "./eslint-output.js";
import { installDevCommand } from "./profile-pure.js";
import type { Profile } from "./types.js";

export const REASON_RULE = "guardrails/require-disable-reason";
export const DIAGNOSTIC_LIMIT = 200;

export interface Skipped {
  readonly tool: string;
  readonly reason: string;
}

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

export function dependencyDiagnostics(profile: Profile, hasScript: boolean): readonly Diagnostic[] {
  if (!hasScript) return [];
  return profile.exactDeps.loose.map((entry) => ({
    file: "package.json",
    line: 0,
    column: 0,
    tool: "exact-deps" as const,
    rule: "exact-deps",
    message: `${entry} is not an exact version`,
    severity: "error" as const,
    fix: `Pin it to the exact version in the lockfile (no ^ or ~): ${installDevCommand(profile.packageManager, ["<pkg>@<exact version>"])}.`,
  }));
}

export function disableDiagnostics(findings: readonly { readonly file: string; readonly line: number; readonly hasReason: boolean }[], handled: ReadonlySet<string>): readonly Diagnostic[] {
  return findings
    .filter((found) => !found.hasReason && !handled.has(`${found.file}:${found.line}`))
    .map((found) => ({
      file: found.file,
      line: found.line,
      column: 1,
      tool: "disable-reason" as const,
      rule: "eslint-disable-without-reason",
      message: "eslint-disable without a reason",
      severity: "error" as const,
      fix: "Write `eslint-disable-next-line <rule> -- <why the rule cannot be satisfied here>`, or fix the code so no disable is needed.",
    }));
}

export function allDiagnostics(lint: LintOutcome | null, tsc: TscLike | null, extra: readonly Diagnostic[], handledFrom: readonly Diagnostic[]): readonly Diagnostic[] {
  const eslint = lint?.ran === true ? [...lint.violations, ...lint.fatal].map(eslintDiagnostic) : [];
  const types = tsc?.ran === true ? tsc.diagnostics.map(tscDiagnostic) : [];
  return [...eslint, ...types, ...extra, ...handledFrom];
}

export function summarize(diagnostics: readonly Diagnostic[]): { readonly total: number; readonly errors: number; readonly warnings: number; readonly byTool: Readonly<Record<string, number>> } {
  return {
    total: diagnostics.length,
    errors: diagnostics.filter((item) => item.severity === "error").length,
    warnings: diagnostics.filter((item) => item.severity === "warn").length,
    byTool: Object.fromEntries(["eslint", "tsc", "exact-deps", "disable-reason"].map((tool) => [tool, diagnostics.filter((item) => item.tool === tool).length])),
  };
}

export function renderCheckText(shown: readonly Diagnostic[], summary: ReturnType<typeof summarize>, truncated: boolean, skipped: readonly Skipped[]): string {
  if (summary.total === 0) return `todo bien: eslint, tsc y reglas sin violaciones${skipped.length > 0 ? ` (omitido: ${skipped.map((item) => item.tool).join(", ")})` : ""}`;
  return [
    ...shown.flatMap((item) => [`${item.file}:${item.line}:${item.column} ${item.severity} [${item.rule}] ${item.message}`, `  fix: ${item.fix}`]),
    `arregla esto: ${summary.errors} errores, ${summary.warnings} avisos${truncated ? ` (mostrando ${DIAGNOSTIC_LIMIT})` : ""}`,
  ].join("\n");
}
