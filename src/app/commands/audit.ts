import { failingReasons, rulesAt, topRules } from "../../domain/audit-report.js";
import { EXIT } from "../../domain/errors.js";
import type { AppError } from "../../domain/errors.js";
import { objectAt } from "../../domain/json.js";
import { andThen, map, ok } from "../../domain/result.js";
import type { Result } from "../../domain/result.js";
import { missingStrictOptions } from "../../domain/ts-options.js";
import type { CommandOutput, Profile } from "../../domain/types.js";
import { readJsonRecord } from "../../infra/fs.js";
import { protectionUnknown } from "../../domain/protection.js";
import { checkProtection } from "../../infra/gh.js";
import { analyze } from "../analysis.js";
import type { Analysis } from "../analysis.js";
import { flagBool } from "../args.js";
import type { ParsedArgs } from "../args.js";
import { CATALOG } from "../catalog.js";
import type { Constraint } from "../constraint.js";
import { readState } from "../eslint-files.js";
import { buildProfile } from "../profile.js";

const LAYER_CONSTRAINTS = { claudeHook: "claude-check-on-edit", preCommit: "git-pre-commit", commitMsg: "git-commit-msg", ci: "ci-workflow", branchProtectionFiles: "branch-protection" } as const;

function lintCounts(analysis: Analysis): { readonly errors: number; readonly warnings: number } {
  const violations = analysis.lint?.violations ?? [];
  const errors = violations.filter((item) => item.severity === "error").length;
  return { errors, warnings: violations.length - errors };
}

function catalogState(root: string, profile: Profile): { readonly applicable: readonly Constraint[]; readonly installed: readonly Constraint[] } {
  const applicable = CATALOG.filter((constraint) => constraint.notApplicable(profile) === null);
  return { applicable, installed: applicable.filter((constraint) => constraint.isInstalled({ root, profile })) };
}

function lintMetric(analysis: Analysis, counts: ReturnType<typeof lintCounts>): Readonly<Record<string, unknown>> {
  const { lint } = analysis;
  return { ran: lint?.ran ?? false, ...counts, byRule: topRules(lint?.violations ?? []), skipped: lint === null ? "eslint is not installed" : lint.error };
}

function layerStatus(root: string, profile: Profile): Readonly<Record<string, boolean>> {
  return Object.fromEntries(Object.entries(LAYER_CONSTRAINTS).map(([key, id]) => [key, CATALOG.find((constraint) => constraint.id === id)?.isInstalled({ root, profile }) ?? false]));
}

function auditText(lines: { readonly counts: ReturnType<typeof lintCounts>; readonly disables: number; readonly withoutReason: number; readonly warnRules: readonly string[]; readonly typeErrors: number | null; readonly catalog: string; readonly protection: string; readonly failing: readonly string[] }): string {
  return [
    `lint: ${lines.counts.errors} errors, ${lines.counts.warnings} warnings`,
    `eslint-disable: ${lines.disables} total, ${lines.withoutReason} without reason`,
    `rules at warn: ${lines.warnRules.length === 0 ? "none" : lines.warnRules.join(", ")}`,
    `types: ${lines.typeErrors === null ? "not checked" : `${lines.typeErrors} errors`}`,
    lines.catalog,
    lines.protection,
    lines.failing.length === 0 ? "audit clean" : `fix: ${lines.failing.join("; ")}`,
  ].join("\n");
}

export function reportAudit(analysis: Analysis, root: string, offline: boolean): Result<CommandOutput, AppError> {
  const { profile, tsc, disables } = analysis;
  return map(readState(root), (state) => {
    const counts = lintCounts(analysis);
    const withoutReason = disables.filter((item) => !item.hasReason);
    const warnRules = rulesAt(state, "warn");
    const { applicable, installed } = catalogState(root, profile);
    const protection = offline ? protectionUnknown("offline: --offline skips the GitHub query") : checkProtection(root, profile.git.remote, profile.git.baseBranch);
    const typeErrors = tsc?.ran === true ? tsc.diagnostics.length : null;
    const failing = failingReasons({ ...counts, disablesWithoutReason: withoutReason.length, warnRules, typeErrors, protection, notInstalled: applicable.length - installed.length });
    const metrics = {
      lint: lintMetric(analysis, counts),
      eslintDisables: { total: disables.length, withoutReason: withoutReason.length, locations: withoutReason.slice(0, 50).map((item) => `${item.file}:${item.line}`) },
      rulesAtWarn: warnRules,
      rulesOff: rulesAt(state, "off"),
      types: { errors: typeErrors, missingStrictOptions: missingStrictOptions(objectAt(readJsonRecord(root, "tsconfig.json") ?? {}, "compilerOptions")) },
      catalog: { applicable: applicable.length, installed: installed.length, gaps: applicable.filter((constraint) => !installed.includes(constraint)).map((constraint) => constraint.id) },
      layers: layerStatus(root, profile),
      branchProtection: { baseBranch: profile.git.baseBranch, status: protection.status, source: protection.source, missing: protection.missing, reason: protection.reason },
    };
    const text = auditText({
      counts,
      disables: disables.length,
      withoutReason: withoutReason.length,
      warnRules,
      typeErrors,
      catalog: `catalog: ${installed.length}/${applicable.length} applicable constraints installed`,
      protection: `branch protection (${profile.git.baseBranch}): ${protection.status}${protection.reason === null ? "" : ` (${protection.reason})`}`,
      failing,
    });
    return { exit: failing.length === 0 ? EXIT.ok : EXIT.findings, data: { metrics, failing, phasesMs: analysis.phasesMs }, text };
  });
}

export async function auditCommand(args: ParsedArgs): Promise<Result<CommandOutput, AppError>> {
  const profile = buildProfile(args.cwd);
  if (!profile.ok) return profile;
  return andThen(ok(await analyze(args.cwd, profile.value, [])), (analysis) => reportAudit(analysis, args.cwd, flagBool(args, "offline")));
}
