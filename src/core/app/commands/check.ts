import { DIAGNOSTIC_LIMIT, mergeAnalyses, prioritize, renderCheckText, summarize } from "../../domain/check-report.js";
import { appError, EXIT } from "../../domain/errors.js";
import type { AppError } from "../../domain/errors.js";
import type { Pack } from "../../domain/pack.js";
import { andThen, err, ok } from "../../domain/result.js";
import type { Result } from "../../domain/result.js";
import type { CommandOutput } from "../../domain/types.js";
import { analyze, optionsFrom } from "../analysis.js";
import type { Analysis } from "../analysis.js";
import { flagString } from "../args.js";
import type { ParsedArgs } from "../args.js";
import { parseShard, pickShard, shardFile } from "../../domain/shard.js";
import type { Shard } from "../../domain/shard.js";
import { writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { mkdirSync } from "node:fs";
import { trackedSourceFiles } from "../../infra/tracked.js";
import { recordHistory } from "../../infra/learn-sources.js";
import { buildSession } from "../session.js";

function countByRule(diagnostics: readonly { readonly rule: string }[]): Readonly<Record<string, number>> {
  return diagnostics.reduce<Readonly<Record<string, number>>>((acc, item) => ({ ...acc, [item.rule]: (acc[item.rule] ?? 0) + 1 }), {});
}

const RULE_PHASE = /^[^.]+\.rule:/;
const TOP_RULES = 8;

function timingsOf(phasesMs: Readonly<Record<string, number>>): { readonly ruleMs: Readonly<Record<string, number>>; readonly phasesMs: Readonly<Record<string, number>> } {
  const entries = Object.entries(phasesMs);
  const rules = entries.filter(([name]) => RULE_PHASE.test(name)).map(([name, ms]) => [name.replace(RULE_PHASE, ""), ms] as const);
  return {
    ruleMs: Object.fromEntries(rules.toSorted((a, b) => b[1] - a[1]).slice(0, TOP_RULES)),
    phasesMs: Object.fromEntries(entries.filter(([name]) => !RULE_PHASE.test(name))),
  };
}

export function reportCheck(analysis: Analysis): Result<CommandOutput, AppError> {
  const merged = mergeAnalyses(analysis.results);
  if (merged.ran && analysis.full && !analysis.cached) recordHistory(analysis.root, { at: new Date().toISOString(), rules: countByRule(merged.diagnostics), ...timingsOf(analysis.phasesMs) });
  if (!merged.ran) {
    const fix = analysis.results.map((result) => result.missingFix).find((hint) => hint !== null) ?? "Install the tools the active packs need and run `guardrails plan`.";
    return err(appError("missing-dependency", `nothing could run: ${merged.skipped.map((item) => `${item.tool}: ${item.reason}`).join("; ")}`, { fix }));
  }
  const summary = summarize(merged.diagnostics);
  const shown = prioritize(merged.diagnostics, DIAGNOSTIC_LIMIT);
  const verdict = summary.errors > 0 ? "fix" : summary.warnings > 0 ? "debt" : "clean";
  return ok({
    exit: summary.errors > 0 ? EXIT.findings : EXIT.ok,
    data: { verdict, cached: analysis.cached, packs: analysis.profile.packs.map((pack) => pack.id), summary, skipped: merged.skipped, truncated: shown.truncated, phasesMs: analysis.phasesMs, diagnostics: shown.items },
    text: renderCheckText(shown.items, summary, shown.truncated, merged.skipped),
  });
}

interface Scope {
  readonly paths: readonly string[];
  readonly shard: Shard | null;
}

function scopeOf(args: ParsedArgs): Result<Scope, AppError> {
  const raw = flagString(args, "shard");
  if (raw === undefined) return ok({ paths: args.positionals, shard: null });
  const shard = parseShard(raw);
  return shard === null ? err(appError("usage", `--shard expects <index>/<count> with index < count, got "${raw}"`, { fix: "Use for example --shard 0/3, --shard 1/3, --shard 2/3 in a CI matrix." })) : ok({ paths: pickShard(trackedSourceFiles(args.cwd), shard), shard });
}

function writeCounts(args: ParsedArgs, scope: Scope, analysis: Analysis): void {
  const out = flagString(args, "counts-out");
  if (out === undefined || scope.shard === null) return;
  const file = resolve(args.cwd, out);
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, `${JSON.stringify(shardFile(scope.shard, analysis.results))}\n`);
}

export async function checkCommand(args: ParsedArgs, registry: readonly Pack[]): Promise<Result<CommandOutput, AppError>> {
  const session = buildSession(args.cwd, registry);
  if (!session.ok) return session;
  const scope = scopeOf(args);
  if (!scope.ok) return scope;
  const analysis = await analyze(args.cwd, session.value.profile, session.value.packs, scope.value.paths, optionsFrom(args));
  if (analysis.ok) writeCounts(args, scope.value, analysis.value);
  return andThen(analysis, reportCheck);
}
