import { DIAGNOSTIC_LIMIT, REASON_RULE, allDiagnostics, dependencyDiagnostics, disableDiagnostics, renderCheckText, skippedTools, summarize } from "../../domain/check-report.js";
import { capped } from "../../domain/diagnostics.js";
import { appError, EXIT } from "../../domain/errors.js";
import type { AppError } from "../../domain/errors.js";
import { installDevCommand } from "../../domain/profile-pure.js";
import { andThen, err, ok } from "../../domain/result.js";
import type { Result } from "../../domain/result.js";
import type { CommandOutput } from "../../domain/types.js";
import { exists } from "../../infra/fs.js";
import { analyze } from "../analysis.js";
import type { Analysis } from "../analysis.js";
import type { ParsedArgs } from "../args.js";
import { buildProfile } from "../profile.js";

export function reportCheck(analysis: Analysis, root: string): Result<CommandOutput, AppError> {
  const { lint, tsc, profile } = analysis;
  const skipped = skippedTools(lint, tsc);
  if (lint?.ran !== true && tsc?.ran !== true) {
    return err(
      appError("missing-dependency", `nothing could run: ${skipped.map((item) => `${item.tool}: ${item.reason}`).join("; ")}`, {
        file: "package.json",
        fix: `Install the tools (${installDevCommand(profile.packageManager, ["eslint", "typescript-eslint", "typescript"])}) and run \`guardrails plan\` to see which constraints to apply.`,
      }),
    );
  }
  const base = allDiagnostics(lint, tsc, dependencyDiagnostics(profile, exists(root, "scripts/check-exact-deps.mjs")), []);
  const handled = new Set(base.filter((item) => item.rule === REASON_RULE).map((item) => `${item.file}:${item.line}`));
  const diagnostics = [...base, ...disableDiagnostics(analysis.disables, handled)];
  const summary = summarize(diagnostics);
  const shown = capped(diagnostics, DIAGNOSTIC_LIMIT);
  return ok({
    exit: summary.total === 0 ? EXIT.ok : EXIT.findings,
    data: { verdict: summary.total === 0 ? "clean" : "fix", summary, skipped, truncated: shown.truncated, phasesMs: analysis.phasesMs, diagnostics: shown.items },
    text: renderCheckText(shown.items, summary, shown.truncated, skipped),
  });
}

export async function checkCommand(args: ParsedArgs): Promise<Result<CommandOutput, AppError>> {
  const profile = buildProfile(args.cwd);
  if (!profile.ok) return profile;
  return andThen(ok(await analyze(args.cwd, profile.value, args.positionals)), (analysis) => reportCheck(analysis, args.cwd));
}
