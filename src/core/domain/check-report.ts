import type { Diagnostic } from "./diagnostics.js";
import type { PackAnalysis, Skipped } from "./pack.js";

export const DIAGNOSTIC_LIMIT = 200;

const mustShow = (item: Diagnostic): boolean => item.severity === "error" || item.tool === "ratchet";

export function selectShown(diagnostics: readonly Diagnostic[], limit: number): { readonly items: readonly Diagnostic[]; readonly truncated: boolean } {
  const priority = diagnostics.filter(mustShow);
  const rest = diagnostics.filter((item) => !mustShow(item));
  const room = Math.max(0, limit - priority.length);
  return { items: [...priority, ...rest.slice(0, room)], truncated: rest.length > room };
}

const ratchetLines = (shown: readonly Diagnostic[]): readonly string[] => shown.filter((item) => item.tool === "ratchet").map((item) => `ratchet: ${item.message.split(". ")[0] ?? item.message}`);

export function summarize(diagnostics: readonly Diagnostic[]): { readonly total: number; readonly errors: number; readonly warnings: number; readonly byTool: Readonly<Record<string, number>> } {
  const byTool = diagnostics.reduce<Readonly<Record<string, number>>>((acc, item) => ({ ...acc, [item.tool]: (acc[item.tool] ?? 0) + 1 }), {});
  return {
    total: diagnostics.length,
    errors: diagnostics.filter((item) => item.severity === "error").length,
    warnings: diagnostics.filter((item) => item.severity === "warn").length,
    byTool,
  };
}

export function mergeAnalyses(analyses: readonly PackAnalysis[]): { readonly diagnostics: readonly Diagnostic[]; readonly skipped: readonly Skipped[]; readonly ran: boolean } {
  return { diagnostics: analyses.flatMap((item) => item.diagnostics), skipped: analyses.flatMap((item) => item.skipped), ran: analyses.some((item) => item.ran) };
}

export function renderCheckText(shown: readonly Diagnostic[], summary: ReturnType<typeof summarize>, truncated: boolean, skipped: readonly Skipped[]): string {
  if (summary.errors === 0 && summary.total > 0) return [...shown.map((item) => `${item.file}:${item.line}:${item.column} warn [${item.rule}] ${item.message}`), `deuda dentro del baseline: ${summary.warnings} avisos; no pueden aumentar`].join("\n");
  if (summary.total === 0) return `todo bien: sin violaciones${skipped.length > 0 ? ` (omitido: ${skipped.map((item) => item.tool).join(", ")})` : ""}`;
  return [
    ...ratchetLines(shown),
    ...shown.flatMap((item) => [`${item.file}:${item.line}:${item.column} ${item.severity} [${item.rule}] ${item.message}`, `  fix: ${item.fix}`]),
    `arregla esto: ${summary.errors} errores, ${summary.warnings} avisos${truncated ? ` (mostrando ${shown.length}; errores y ratchet siempre completos)` : ""}`,
  ].join("\n");
}
