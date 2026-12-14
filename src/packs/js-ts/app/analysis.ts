import type { Diagnostic, Violation } from "../../../core/domain/diagnostics.js";
import type { Ctx } from "../../../core/domain/constraint.js";
import type { PackAnalysis } from "../../../core/domain/pack.js";
import { objectAt } from "../../../core/domain/json.js";
import { readRuntime } from "../../../config/runtime.js";
import { scopeItems } from "../../../core/domain/perf.js";
import { timed, timedSync } from "../../../core/app/timing.js";
import type { Timed } from "../../../core/app/timing.js";
import { readJsonRecord, exists } from "../../../core/infra/fs.js";
import { jsTs } from "../domain/data.js";
import type { JsTsData } from "../domain/data.js";
import { EXACT_DEPS_RULE, REASON_RULE, dependencyDiagnostics, disableDiagnostics, failingReasons, overrideDiagnostic, ratchetDiagnostic, rulesAt, skippedTools, toolDiagnostics, topRules, withoutIgnored } from "../domain/report.js";
import type { RuleOverride } from "../domain/report.js";
import { isDeclined, isIgnoredRule } from "../../../core/domain/config.js";
import { configOverrides } from "./overrides.js";
import { withLevel } from "../domain/eslint-state.js";
import { evaluateRatchet } from "../../../core/domain/ratchet.js";
import type { RatchetResult } from "../../../core/domain/ratchet.js";
import { readBaseline, writeBaseline } from "../../../core/infra/baseline.js";
import { missingStrictOptions } from "../domain/ts-options.js";
import type { LintOutcome } from "../domain/eslint-output.js";
import { hasEslint, lintRepoAsync, ruleSeverity } from "../infra/eslint.js";
import { CYCLE_RULE, scanCycles } from "../infra/cycles.js";
import { scanDisableDirectives, sourceRoots, walk } from "../infra/scan.js";
import type { DisableFinding } from "../infra/scan.js";
import { runTscAsync } from "../infra/tsc.js";
import type { TscOutcome } from "../infra/tsc.js";
import { fixesFor } from "./fixes.js";
import { prRuleDiagnostics } from "./pr-rules.js";
import { readState, writeState } from "./eslint-files.js";
import { installDevCommand } from "../domain/profile-pure.js";

function missingFix(data: JsTsData): string {
  return `Install the tools (${installDevCommand(data.packageManager, ["eslint", "typescript-eslint", "typescript"])}) and run \`guardrails plan\` to see which constraints to apply.`;
}

interface Runs {
  readonly lint: Timed<LintOutcome | null>;
  readonly tsc: Timed<TscOutcome | null>;
  readonly ruleMs: Readonly<Record<string, number>>;
  readonly cyclesMs: number | null;
}

interface LintResult {
  readonly outcome: LintOutcome | null;
  readonly ruleMs: Readonly<Record<string, number>>;
  readonly cyclesMs: number | null;
}

const SAMPLE_FILE = /\.[cm]?tsx?$/;

function nativeCycles(root: string, data: JsTsData, paths: readonly string[]): Timed<readonly Violation[] | null> {
  const sample = readRuntime().nativeCycles ? sourceRoots(data).flatMap((dir) => walk(root, dir)).find((file) => SAMPLE_FILE.test(file)) : undefined;
  const severity = sample === undefined ? "off" : ruleSeverity(root, sample, CYCLE_RULE);
  return timedSync(() => (severity === "off" ? null : scopeItems(scanCycles(root, sourceRoots(data), severity) ?? [], paths)));
}

async function lintAll(root: string, data: JsTsData, paths: readonly string[]): Promise<LintResult> {
  if (!hasEslint(root)) return { outcome: null, ruleMs: {}, cyclesMs: null };
  const cycles = nativeCycles(root, data, paths);
  const options = { threads: readRuntime().eslintThreads, disabledRules: cycles.value === null ? [] : [CYCLE_RULE] };
  const run = await lintRepoAsync(root, data, paths, options);
  const outcome = cycles.value === null || !run.outcome.ran ? run.outcome : { ...run.outcome, violations: [...run.outcome.violations, ...cycles.value] };
  return { outcome, ruleMs: run.ruleMs, cyclesMs: cycles.value === null ? null : cycles.ms };
}

async function runTools(root: string, data: JsTsData, paths: readonly string[], isIgnored: (rule: string) => boolean): Promise<Runs> {
  const lintTask = (): Promise<Timed<LintResult>> => timed(() => lintAll(root, data, paths));
  const tscTask = async (): Promise<Timed<TscOutcome | null>> => {
    const run = await timed(() => (data.typescript.present ? runTscAsync(root) : Promise.resolve(null)));
    return { ...run, value: run.value === null ? null : { ...run.value, diagnostics: scopeItems(run.value.diagnostics, paths).filter((item) => !isIgnored(item.code)) } };
  };
  const [lint, tsc] = await Promise.all([lintTask(), tscTask()]);
  return { lint: { value: withoutIgnored(lint.value.outcome, isIgnored), ms: lint.ms }, tsc, ruleMs: lint.value.ruleMs, cyclesMs: lint.value.cyclesMs };
}

function ruleTimings(ruleMs: Readonly<Record<string, number>>): Readonly<Record<string, number>> {
  return Object.fromEntries(Object.entries(ruleMs).map(([rule, ms]) => [`rule:${rule}`, ms]));
}

function typeMetric(root: string, runs: Runs): { readonly errors: number | null; readonly missingStrictOptions: readonly string[] } {
  const tsc = runs.tsc.value;
  const options = exists(root, "tsconfig.json") ? objectAt(readJsonRecord(root, "tsconfig.json") ?? {}, "compilerOptions") : null;
  return { errors: tsc?.ran === true ? tsc.diagnostics.length : null, missingStrictOptions: options === null ? [] : missingStrictOptions(options) };
}

function lintMetric(runs: Runs): { readonly ran: boolean; readonly errors: number; readonly warnings: number; readonly byRule: ReturnType<typeof topRules>; readonly skipped: string | null } {
  const lint = runs.lint.value;
  const violations = lint?.violations ?? [];
  const errors = violations.filter((item) => item.severity === "error").length;
  return { ran: lint?.ran === true, errors, warnings: violations.length - errors, byRule: topRules(violations), skipped: lint === null ? "eslint is not installed" : lint.error };
}

interface Ratchet {
  readonly result: RatchetResult;
  readonly counts: Readonly<Record<string, number>>;
  readonly warnRules: readonly string[];
}

export function exactDepsCount(ctx: Ctx): number {
  const data = jsTs(ctx.profile);
  return data.exactDeps.script && !isDeclined(ctx.profile.config, "exact-deps") && !isIgnoredRule(ctx.profile.config, EXACT_DEPS_RULE) ? data.exactDeps.loose.length : 0;
}

function ratchetOf(ctx: Ctx, runs: Runs): Ratchet {
  const state = readState(ctx.root);
  const baseline = readBaseline(ctx.root);
  const loose = exactDepsCount(ctx);
  const exact = loose > 0 || baseline.rules[EXACT_DEPS_RULE] !== undefined ? [EXACT_DEPS_RULE] : [];
  const warnRules = [...(state.ok ? rulesAt(state.value, "warn").filter((rule) => !isIgnoredRule(ctx.profile.config, rule)) : []), ...exact];
  const lintCounts = (runs.lint.value?.violations ?? []).reduce<Readonly<Record<string, number>>>((acc, item) => ({ ...acc, [item.rule]: (acc[item.rule] ?? 0) + 1 }), {});
  const counts = { ...lintCounts, [EXACT_DEPS_RULE]: loose };
  return { counts, warnRules, result: evaluateRatchet({ baseline, counts, warnRules }) };
}

function settle(ctx: Ctx, runs: Runs, paths: readonly string[], ratchet: Ratchet): readonly string[] {
  if (paths.length > 0 || runs.lint.value?.ran !== true) return [];
  const state = readState(ctx.root);
  const promoted = ratchet.result.promotable.filter((rule) => state.ok && state.value.rules[rule] !== undefined);
  if (state.ok && promoted.length > 0) writeState(ctx.root, promoted.reduce((next, rule) => withLevel(next, rule, "error"), state.value));
  const before = readBaseline(ctx.root);
  const changed = JSON.stringify(before.rules) !== JSON.stringify(ratchet.result.next.rules);
  if (changed && ctx.readOnly !== true) writeBaseline(ctx.root, ratchet.result.next);
  return promoted;
}

function metricsOf(ctx: Ctx, runs: Runs, scan: readonly DisableFinding[], ratchet: Ratchet, promoted: readonly string[], overrides: readonly RuleOverride[]): { readonly metrics: PackAnalysis["metrics"]; readonly failing: readonly string[]; readonly lines: readonly string[] } {
  const lint = lintMetric(runs);
  const types = typeMetric(ctx.root, runs);
  const withoutReason = scan.filter((item) => !item.hasReason);
  const debtCount = ratchet.warnRules.reduce((sum, rule) => sum + (ratchet.counts[rule] ?? 0), 0);
  const regressions = ratchet.result.regressions.map((entry) => `${entry.rule} ${String(entry.count)} > baseline ${String(entry.baseline)}`);
  return {
    failing: failingReasons({ errors: lint.errors, regressions, disablesWithoutReason: withoutReason.length, typeErrors: types.errors }),
    metrics: {
      lint,
      eslintDisables: { total: scan.length, withoutReason: withoutReason.length, locations: withoutReason.slice(0, 50).map((item) => `${item.file}:${item.line}`) },
      ratchet: { rulesAtWarn: ratchet.warnRules, debt: debtCount, regressions: ratchet.result.regressions, tolerated: ratchet.result.tolerated, promoted },
      overrides,
      types,
    },
    lines: [
      `lint: ${lint.errors} errors, ${lint.warnings} warnings`,
      `eslint-disable: ${scan.length} total, ${withoutReason.length} without reason`,
      `ratchet: ${ratchet.warnRules.length} rules at warn, ${debtCount} violations of debt${promoted.length > 0 ? `, promoted to error: ${promoted.join(", ")}` : ""}`,
      `types: ${types.errors === null ? "not checked" : `${types.errors} errors`}`,
      ...(overrides.length === 0 ? [] : [`overrides: ${overrides.map((entry) => `${entry.rule} ${entry.expected}->${entry.actual}`).join(", ")}`]),
    ],
  };
}

export async function analyzeJsTs(ctx: Ctx, paths: readonly string[]): Promise<PackAnalysis> {
  const data = jsTs(ctx.profile);
  const config = ctx.profile.config;
  const isIgnored = (rule: string): boolean => isIgnoredRule(config, rule);
  const runs = await runTools(ctx.root, data, paths, isIgnored);
  const scan = timedSync(() => scopeItems(scanDisableDirectives(ctx.root, data), paths));
  const base = toolDiagnostics(runs.lint.value, runs.tsc.value, fixesFor(ctx.packs));
  const handled = new Set(base.filter((item) => item.rule === REASON_RULE).map((item) => `${item.file}:${item.line}`));
  const ratchet = ratchetOf(ctx, runs);
  const promoted = settle(ctx, runs, paths, ratchet);
  const state = readState(ctx.root);
  const overrides = paths.length === 0 && state.ok ? configOverrides(ctx, state.value, isIgnored) : [];
  const eslintFile = data.eslint.config ?? "eslint.config.mjs";
  const tests = isDeclined(config, "tests") ? [] : prRuleDiagnostics(ctx, paths);
  const exact = isDeclined(config, "exact-deps") ? [] : scopeItems(dependencyDiagnostics(data), paths);
  const counts = Object.fromEntries(ratchet.warnRules.filter((rule) => rule !== EXACT_DEPS_RULE).map((rule) => [rule, ratchet.counts[rule] ?? 0]));
  return {
    pack: "js-ts",
    ran: runs.lint.value?.ran === true || runs.tsc.value?.ran === true,
    debt: Object.fromEntries(ratchet.warnRules.map((rule) => [rule, ratchet.counts[rule] ?? 0])),
    ratchetCounts: counts,
    diagnostics: [...base, ...ratchet.result.regressions.map(ratchetDiagnostic), ...tests, ...exact, ...disableDiagnostics(scan.value, handled), ...overrides.map((entry) => overrideDiagnostic(entry, eslintFile))].filter((item) => !isIgnored(item.rule)),
    skipped: skippedTools(runs.lint.value, runs.tsc.value),
    missingFix: missingFix(data),
    phasesMs: { eslint: runs.lint.ms, tsc: runs.tsc.ms, scan: scan.ms, ...(runs.cyclesMs === null ? {} : { cycles: runs.cyclesMs }), ...ruleTimings(runs.ruleMs) },
    ...metricsOf(ctx, runs, scan.value, ratchet, promoted, overrides),
  };
}

export function ratchetFromCounts(ctx: Ctx, counts: Readonly<Record<string, number>>): readonly Diagnostic[] {
  const state = readState(ctx.root);
  const baseline = readBaseline(ctx.root);
  const loose = exactDepsCount(ctx);
  const exact = loose > 0 || baseline.rules[EXACT_DEPS_RULE] !== undefined ? [EXACT_DEPS_RULE] : [];
  const warnRules = [...(state.ok ? rulesAt(state.value, "warn").filter((rule) => !isIgnoredRule(ctx.profile.config, rule)) : []), ...exact];
  return evaluateRatchet({ baseline, counts: { ...counts, [EXACT_DEPS_RULE]: loose }, warnRules }).regressions.map(ratchetDiagnostic);
}
