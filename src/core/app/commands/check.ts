import { DIAGNOSTIC_LIMIT, mergeAnalyses, renderCheckText, summarize } from "../../domain/check-report.js";
import { capped } from "../../domain/diagnostics.js";
import { appError, EXIT } from "../../domain/errors.js";
import type { AppError } from "../../domain/errors.js";
import type { Pack } from "../../domain/pack.js";
import { andThen, err, ok } from "../../domain/result.js";
import type { Result } from "../../domain/result.js";
import type { CommandOutput } from "../../domain/types.js";
import { analyze } from "../analysis.js";
import type { Analysis } from "../analysis.js";
import type { ParsedArgs } from "../args.js";
import { buildSession } from "../session.js";

export function reportCheck(analysis: Analysis): Result<CommandOutput, AppError> {
  const merged = mergeAnalyses(analysis.results);
  if (!merged.ran) {
    const fix = analysis.results.map((result) => result.missingFix).find((hint) => hint !== null) ?? "Install the tools the active packs need and run `guardrails plan`.";
    return err(appError("missing-dependency", `nothing could run: ${merged.skipped.map((item) => `${item.tool}: ${item.reason}`).join("; ")}`, { fix }));
  }
  const summary = summarize(merged.diagnostics);
  const shown = capped(merged.diagnostics, DIAGNOSTIC_LIMIT);
  return ok({
    exit: summary.total === 0 ? EXIT.ok : EXIT.findings,
    data: { verdict: summary.total === 0 ? "clean" : "fix", packs: analysis.profile.packs.map((pack) => pack.id), summary, skipped: merged.skipped, truncated: shown.truncated, phasesMs: analysis.phasesMs, diagnostics: shown.items },
    text: renderCheckText(shown.items, summary, shown.truncated, merged.skipped),
  });
}

export async function checkCommand(args: ParsedArgs, registry: readonly Pack[]): Promise<Result<CommandOutput, AppError>> {
  const session = buildSession(args.cwd, registry);
  if (!session.ok) return session;
  return andThen(ok(await analyze(args.cwd, session.value.profile, session.value.packs, args.positionals)), reportCheck);
}
