import { DIAGNOSTIC_LIMIT, mergeAnalyses, renderCheckText, summarize } from "../../domain/check-report.js";
import { capped } from "../../domain/diagnostics.js";
import { appError, EXIT } from "../../domain/errors.js";
import type { AppError } from "../../domain/errors.js";
import type { Pack } from "../../domain/pack.js";
import { andThen, err, ok } from "../../domain/result.js";
import type { Result } from "../../domain/result.js";
import type { CommandOutput } from "../../domain/types.js";
import { analyze, optionsFrom } from "../analysis.js";
import type { Analysis } from "../analysis.js";
import type { ParsedArgs } from "../args.js";
import { recordHistory } from "../../infra/learn-sources.js";
import { buildSession } from "../session.js";

function countByRule(diagnostics: readonly { readonly rule: string }[]): Readonly<Record<string, number>> {
  return diagnostics.reduce<Readonly<Record<string, number>>>((acc, item) => ({ ...acc, [item.rule]: (acc[item.rule] ?? 0) + 1 }), {});
}

export function reportCheck(analysis: Analysis): Result<CommandOutput, AppError> {
  const merged = mergeAnalyses(analysis.results);
  if (merged.ran && analysis.full) recordHistory(analysis.root, { at: new Date().toISOString(), rules: countByRule(merged.diagnostics) });
  if (!merged.ran) {
    const fix = analysis.results.map((result) => result.missingFix).find((hint) => hint !== null) ?? "Install the tools the active packs need and run `guardrails plan`.";
    return err(appError("missing-dependency", `nothing could run: ${merged.skipped.map((item) => `${item.tool}: ${item.reason}`).join("; ")}`, { fix }));
  }
  const summary = summarize(merged.diagnostics);
  const shown = capped(merged.diagnostics, DIAGNOSTIC_LIMIT);
  const verdict = summary.errors > 0 ? "fix" : summary.warnings > 0 ? "debt" : "clean";
  return ok({
    exit: summary.errors > 0 ? EXIT.findings : EXIT.ok,
    data: { verdict, cached: analysis.cached, packs: analysis.profile.packs.map((pack) => pack.id), summary, skipped: merged.skipped, truncated: shown.truncated, phasesMs: analysis.phasesMs, diagnostics: shown.items },
    text: renderCheckText(shown.items, summary, shown.truncated, merged.skipped),
  });
}

export async function checkCommand(args: ParsedArgs, registry: readonly Pack[]): Promise<Result<CommandOutput, AppError>> {
  const session = buildSession(args.cwd, registry);
  if (!session.ok) return session;
  return andThen(await analyze(args.cwd, session.value.profile, session.value.packs, args.positionals, optionsFrom(args)), reportCheck);
}
