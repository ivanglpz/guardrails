import { EXIT } from "../../domain/errors.js";
import type { AppError } from "../../domain/errors.js";
import { parseLog } from "../../domain/log-parse.js";
import type { Pack } from "../../domain/pack.js";
import { renderComment } from "../../domain/pr-comment.js";
import type { PrReport } from "../../domain/pr-comment.js";
import { attemptsOf, clearPr, failedShas, nextStep, recordFailure, verdictOf } from "../../domain/pr-loop.js";
import type { Actionable, FailingCheck, LoopState, PrInfo, Verdict } from "../../domain/pr-loop.js";
import { ok } from "../../domain/result.js";
import type { Result } from "../../domain/result.js";
import type { CommandOutput } from "../../domain/types.js";
import { jobLog, readLoopState, readPr, upsertComment, waitForChecks, writeLoopState } from "../../infra/pr.js";
import { flagBool, flagString } from "../args.js";
import type { ParsedArgs } from "../args.js";
import { DEFAULT_CONFIG, isIgnoredRule } from "../../domain/config.js";
import type { GuardrailsConfig } from "../../domain/config.js";
import { buildSession } from "../session.js";

type Fixes = Readonly<Record<string, string>>;

const fixesOf = (packs: readonly Pack[]): Fixes => packs.reduce<Fixes>((all, pack) => ({ ...all, ...pack.fixes }), {});

const withFix = (fixes: Fixes, entry: Actionable): Actionable => {
  const known = entry.rule === null ? undefined : fixes[entry.rule];
  return known === undefined ? entry : { ...entry, fix: known };
};

async function failingChecks(root: string, pr: PrInfo, ignore: readonly string[], fixes: Fixes, config: GuardrailsConfig): Promise<readonly FailingCheck[]> {
  const all = await Promise.all(
    pr.checks
      .filter((check) => check.state === "fail" && !ignore.includes(check.name))
      .map(async (check) => ({ check: check.name, url: check.url, diagnostics: parseLog(check.name, check.jobId === null ? "" : await jobLog(root, check.jobId)).map((entry) => withFix(fixes, entry)) })),
  );
  return all.flatMap((check) => {
    const kept = check.diagnostics.filter((entry) => entry.rule === null || !isIgnoredRule(config, entry.rule));
    return kept.length === 0 && check.diagnostics.length > 0 ? [] : [{ ...check, diagnostics: kept }];
  });
}

function settle(root: string, pr: PrInfo, base: Exclude<Verdict, "escalate">, record: boolean): { readonly verdict: Verdict; readonly report: Pick<PrReport, "attempts"> } {
  const state: LoopState = readLoopState(root);
  const next = base === "fix" ? recordFailure(state, pr.number, pr.head) : base === "green" ? clearPr(state, pr.number) : state;
  if (record && next !== state) writeLoopState(root, next);
  const attempts = attemptsOf(failedShas(next, pr.number));
  return { verdict: base === "fix" && attempts.left === 0 ? "escalate" : base, report: { attempts } };
}

async function build(root: string, pr: PrInfo, args: ParsedArgs, fixes: Fixes, config: GuardrailsConfig, record: boolean): Promise<PrReport> {
  const ignore = (flagString(args, "ignore") ?? "").split(",").filter((name) => name !== "");
  const base = verdictOf(pr.checks, ignore, flagBool(args, "ignore-pending"));
  const settled = settle(root, pr, base, record);
  return {
    verdict: settled.verdict,
    pr: { number: pr.number, url: pr.url, head: pr.head, branch: pr.branch, base: pr.base },
    attempts: settled.report.attempts,
    checks: pr.checks.map(({ name, state, url }) => ({ name, state, url })),
    failing: base === "fix" ? await failingChecks(root, pr, ignore, fixes, config) : [],
    next: nextStep(settled.verdict, settled.report.attempts),
  };
}

function textOf(report: PrReport): string {
  const rows = report.failing.flatMap((failing) => [`${failing.check}: ${String(failing.diagnostics.length)} to fix`, ...failing.diagnostics.map((entry) => `  ${entry.file}${entry.line > 0 ? `:${String(entry.line)}` : ""} [${entry.rule ?? entry.test ?? "-"}] ${entry.message}\n    fix: ${entry.fix}`)]);
  return [`PR #${String(report.pr.number)}: ${report.verdict}`, ...rows, report.next].join("\n");
}

function output(report: PrReport, commented: boolean | null): CommandOutput {
  const exit = report.verdict === "green" ? EXIT.ok : report.verdict === "escalate" ? EXIT.precondition : EXIT.findings;
  return { exit, data: { ...report, commented }, text: textOf(report) };
}

async function load(args: ParsedArgs): Promise<Result<PrInfo, AppError>> {
  const number = flagString(args, "pr");
  const first = readPr(args.cwd, number);
  if (!first.ok || !flagBool(args, "wait")) return first;
  await waitForChecks(args.cwd, first.value.number);
  return readPr(args.cwd, String(first.value.number));
}

async function run(args: ParsedArgs, registry: readonly Pack[], record: boolean): Promise<Result<CommandOutput, AppError>> {
  const session = buildSession(args.cwd, registry);
  const fixes = session.ok ? fixesOf(session.value.packs) : {};
  const config = session.ok ? session.value.profile.config : DEFAULT_CONFIG;
  const loaded = await load(args);
  if (!loaded.ok) return loaded;
  const report = await build(args.cwd, loaded.value, args, fixes, config, record);
  const commented = flagBool(args, "comment") ? upsertComment(args.cwd, loaded.value.number, renderComment(report)) : null;
  return ok(output(report, commented));
}

export const prStatusCommand = (args: ParsedArgs, registry: readonly Pack[]): Promise<Result<CommandOutput, AppError>> => run(args, registry, false);

export const prRepairCommand = (args: ParsedArgs, registry: readonly Pack[]): Promise<Result<CommandOutput, AppError>> => run(args, registry, true);
