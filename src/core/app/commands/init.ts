import type { Constraint, Ctx, InstallOutcome } from "../../domain/constraint.js";
import { EXIT } from "../../domain/errors.js";
import type { AppError } from "../../domain/errors.js";
import { debtTotal, nextSteps, renderInitText } from "../../domain/init-report.js";
import type { Applied, Blocked, InitSummary } from "../../domain/init-report.js";
import { stringifyJson } from "../../domain/json.js";
import type { Pack } from "../../domain/pack.js";
import { baselineFromCounts } from "../../domain/ratchet.js";
import { ok } from "../../domain/result.js";
import type { Result } from "../../domain/result.js";
import type { CommandOutput } from "../../domain/types.js";
import { writeBaseline } from "../../infra/baseline.js";
import { backupFiles, ensureLines, runShellSync } from "../../infra/backup.js";
import { writeManaged } from "../../infra/fs.js";
import { analyze, optionsFrom } from "../analysis.js";
import { flagBool, flagString } from "../args.js";
import type { ParsedArgs } from "../args.js";
import { catalogOf } from "../catalog.js";
import type { Entry } from "../catalog.js";
import { commandsOf } from "../ci-plan.js";
import { PROFILE_PATH, buildSession } from "../session.js";
import type { Session } from "../session.js";
import { agentsMdCommand } from "./agents-md.js";
import { preflight } from "./apply.js";

const EDITED_FILES: readonly string[] = ["package.json", "tsconfig.json", "eslint.config.mjs", "eslint.config.js", ".claude/settings.json", "AGENTS.md", ".gitignore"];
const IGNORED: readonly string[] = [".guardrails/profile.json", ".guardrails/backup/", ".guardrails/history.jsonl"];

interface Triage {
  readonly gaps: readonly Entry[];
  readonly blocked: readonly Blocked[];
  readonly installed: number;
  readonly notApplicable: number;
  readonly missing: readonly string[];
}

function ownerOf(args: ParsedArgs, session: Session): string | undefined {
  const flag = flagString(args, "owner");
  const remote = session.profile.git.remote;
  return flag ?? (remote === null ? undefined : `@${remote.owner}`);
}

function ctxOf(args: ParsedArgs, session: Session): Ctx {
  const owner = ownerOf(args, session);
  return { root: args.cwd, profile: session.profile, packs: session.packs, gradual: true, ...(owner === undefined ? {} : { owner }) };
}

function triage(session: Session, ctx: Ctx): Triage {
  const entries = catalogOf(session.packs);
  const applicable = entries.filter((entry) => entry.constraint.notApplicable(session.profile) === null && !(entry.constraint.id in session.profile.config.declined));
  const pending = applicable.filter((entry) => !entry.constraint.isInstalled(ctx));
  const checked = pending.map((entry) => ({ entry, error: preflight(entry.constraint, session) }));
  return {
    gaps: checked.filter((item) => item.error === null).map((item) => item.entry),
    blocked: checked.flatMap((item) => (item.error === null ? [] : [{ id: item.entry.constraint.id, reason: item.error.message, fix: item.error.fix }])),
    installed: applicable.length - pending.length,
    notApplicable: entries.length - applicable.length,
    missing: [...new Set(pending.flatMap((entry) => entry.constraint.requires(session.profile, session.packs).map((requirement) => requirement.pkg)))],
  };
}

interface Outcome {
  readonly id: string;
  readonly result: Result<InstallOutcome, AppError>;
}

function installGroup(ctx: Ctx, group: readonly Constraint[]): readonly Outcome[] {
  const first = group[0]?.batch;
  if (first === undefined) return [];
  const result = first.run(ctx, group.flatMap((constraint) => (constraint.batch === undefined ? [] : [constraint.batch.payload])));
  return group.map((constraint) => ({ id: constraint.id, result }));
}

function installAll(ctx: Ctx, gaps: readonly Entry[]): readonly Outcome[] {
  const constraints = gaps.map((entry) => entry.constraint);
  const batchIds = [...new Set(constraints.flatMap((constraint) => (constraint.batch === undefined ? [] : [constraint.batch.id])))];
  const batched = batchIds.flatMap((id) => installGroup(ctx, constraints.filter((constraint) => constraint.batch?.id === id)));
  const single = constraints.filter((constraint) => constraint.batch === undefined).map((constraint) => ({ id: constraint.id, result: constraint.install(ctx) }));
  return [...batched, ...single];
}

function summarizeOutcomes(outcomes: readonly Outcome[]): { readonly applied: readonly Applied[]; readonly deferred: readonly Applied[]; readonly failed: readonly Blocked[]; readonly changes: InstallOutcome["changes"] } {
  const done = outcomes.flatMap((item) => (item.result.ok ? [{ id: item.id, outcome: item.result.value }] : []));
  const rows = done.map((item) => ({ id: item.id, level: Object.values(item.outcome.levels).includes("deferred") ? "deferred" : "installed", notes: item.outcome.notes }));
  return {
    applied: rows.filter((row) => row.level !== "deferred"),
    deferred: rows.filter((row) => row.level === "deferred"),
    failed: outcomes.flatMap((item) => (item.result.ok ? [] : [{ id: item.id, reason: item.result.error.message, fix: item.result.error.fix }])),
    changes: done.flatMap((item) => item.outcome.changes),
  };
}

function dryRun(args: ParsedArgs, session: Session, found: Triage): Result<CommandOutput, AppError> {
  const install = found.missing.length === 0 ? null : (commandsOf(session.packs)?.installDev(session.profile, found.missing) ?? null);
  const ids = found.gaps.map((entry) => entry.constraint.id);
  return ok({
    exit: EXIT.ok,
    data: { dryRun: true, packs: session.profile.packs.map((pack) => pack.id), wouldApply: ids, blocked: found.blocked, alreadyInstalled: found.installed, notApplicable: found.notApplicable, install, wouldBackUp: EDITED_FILES },
    text: [`dry run in ${args.cwd}`, `packs: ${session.profile.packs.map((pack) => pack.id).join(", ")}`, `would apply ${String(ids.length)}: ${ids.join(", ")}`, ...found.blocked.map((item) => `blocked: ${item.id}: ${item.reason}`), ...(install === null ? [] : [`install first: ${install}`])].join("\n"),
  });
}

function tryInstall(args: ParsedArgs, session: Session, found: Triage): string | null {
  const command = found.missing.length === 0 ? null : (commandsOf(session.packs)?.installDev(session.profile, found.missing) ?? null);
  if (command !== null && flagBool(args, "install")) runShellSync(args.cwd, command);
  return command;
}

export async function initCommand(args: ParsedArgs, registry: readonly Pack[]): Promise<Result<CommandOutput, AppError>> {
  const first = buildSession(args.cwd, registry);
  if (!first.ok) return first;
  const found = triage(first.value, ctxOf(args, first.value));
  if (flagBool(args, "dry-run")) return dryRun(args, first.value, found);
  const command = tryInstall(args, first.value, found);
  const session = flagBool(args, "install") && command !== null ? buildSession(args.cwd, registry) : first;
  if (!session.ok) return session;
  return finishInit(args, session.value, registry, command);
}

async function finishInit(args: ParsedArgs, session: Session, registry: readonly Pack[], command: string | null): Promise<Result<CommandOutput, AppError>> {
  const ctx = ctxOf(args, session);
  const found = triage(session, ctx);
  const stillMissing = flagBool(args, "install") ? [] : found.missing;
  const backups = backupFiles(args.cwd, EDITED_FILES);
  const gitignore = ensureLines(args.cwd, ".gitignore", IGNORED);
  const done = summarizeOutcomes(installAll(ctx, found.gaps));
  const fresh = buildSession(args.cwd, registry);
  if (!fresh.ok) return fresh;
  const analyzed = await analyze(args.cwd, fresh.value.profile, fresh.value.packs, [], optionsFrom(args));
  if (!analyzed.ok) return analyzed;
  const analysis = analyzed.value;
  const debt = analysis.results.reduce<Readonly<Record<string, number>>>((all, result) => ({ ...all, ...result.debt }), {});
  const baseline = writeBaseline(args.cwd, baselineFromCounts(debt));
  const agents = agentsMdCommand(args.cwd, registry);
  const profile = writeManaged(args.cwd, PROFILE_PATH, stringifyJson(fresh.value.profile));
  const errors = analysis.results.flatMap((result) => result.diagnostics).filter((item) => item.severity === "error" && item.tool !== "ratchet").length;
  const summary: InitSummary = {
    packs: fresh.value.profile.packs.map((pack) => pack.id),
    applied: done.applied,
    alreadyInstalled: found.installed,
    notApplicable: found.notApplicable,
    blocked: [...found.blocked, ...done.failed],
    deferred: done.deferred,
    debt,
    errors,
    install: stillMissing.length === 0 ? null : command,
    changes: [...done.changes, gitignore, baseline, profile, ...(agents.ok ? [{ path: "AGENTS.md", action: "updated" as const }] : [])],
    backups,
  };
  const steps = nextSteps(summary);
  const clean = summary.blocked.length === 0 && errors === 0 && summary.install === null;
  return ok({ exit: clean ? EXIT.ok : EXIT.findings, data: { ...summary, debtTotal: debtTotal(debt), phasesMs: analysis.phasesMs, next: steps }, text: renderInitText(summary, steps) });
}
