import { failingReasons } from "../../domain/audit-report.js";
import { EXIT } from "../../domain/errors.js";
import type { AppError } from "../../domain/errors.js";
import type { Pack } from "../../domain/pack.js";
import { protectionUnknown } from "../../domain/protection.js";
import { andThen, ok } from "../../domain/result.js";
import type { Result } from "../../domain/result.js";
import type { CommandOutput } from "../../domain/types.js";
import { checkProtection } from "../../infra/gh.js";
import { analyze, optionsFrom } from "../analysis.js";
import type { Analysis } from "../analysis.js";
import { flagBool } from "../args.js";
import type { ParsedArgs } from "../args.js";
import { catalogOf } from "../catalog.js";
import { buildSession } from "../session.js";

const LAYER_CONSTRAINTS = { claudeHook: "claude-check-on-edit", preCommit: "git-pre-commit", commitMsg: "git-commit-msg", ci: "ci-workflow", branchProtectionFiles: "branch-protection" } as const;

export function reportAudit(analysis: Analysis, offline: boolean): Result<CommandOutput, AppError> {
  const { root, profile, packs } = analysis;
  const ctx = { root, profile, packs };
  const applicable = catalogOf(packs).filter((entry) => entry.constraint.notApplicable(profile) === null && !(entry.constraint.id in profile.config.declined));
  const installed = applicable.filter((entry) => entry.constraint.isInstalled(ctx));
  const protection = offline ? protectionUnknown("offline: --offline skips the GitHub query") : checkProtection(root, profile.git.remote, profile.git.baseBranch);
  const failing = failingReasons({ packFailing: analysis.results.flatMap((result) => result.failing), protection, notInstalled: applicable.length - installed.length });
  const layers = Object.fromEntries(Object.entries(LAYER_CONSTRAINTS).map(([key, id]) => [key, catalogOf(packs).find((entry) => entry.constraint.id === id)?.constraint.isInstalled(ctx) ?? false]));
  const metrics = {
    packs: Object.fromEntries(analysis.results.map((result) => [result.pack, result.metrics])),
    catalog: { applicable: applicable.length, installed: installed.length, gaps: applicable.filter((entry) => !installed.includes(entry)).map((entry) => entry.constraint.id) },
    layers,
    branchProtection: { baseBranch: profile.git.baseBranch, status: protection.status, source: protection.source, missing: protection.missing, reason: protection.reason },
  };
  const text = [
    ...analysis.results.flatMap((result) => result.lines),
    `catalog: ${installed.length}/${applicable.length} applicable constraints installed`,
    `branch protection (${profile.git.baseBranch}): ${protection.status}${protection.reason === null ? "" : ` (${protection.reason})`}`,
    failing.length === 0 ? "audit clean" : `fix: ${failing.join("; ")}`,
  ].join("\n");
  return ok({ exit: failing.length === 0 ? EXIT.ok : EXIT.findings, data: { metrics, failing, cached: analysis.cached, phasesMs: analysis.phasesMs }, text });
}

export async function auditCommand(args: ParsedArgs, registry: readonly Pack[]): Promise<Result<CommandOutput, AppError>> {
  const session = buildSession(args.cwd, registry);
  if (!session.ok) return session;
  return andThen(await analyze(args.cwd, session.value.profile, session.value.packs, [], optionsFrom(args)), (analysis) => reportAudit(analysis, flagBool(args, "offline")));
}
