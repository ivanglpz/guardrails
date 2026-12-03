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
import { EXACT_DEPS_RULE, REASON_RULE, dependencyDiagnostics, disableDiagnostics, failingReasons, ratchetDiagnostic, rulesAt, skippedTools, toolDiagnostics, topRules } from "../domain/report.js";
import { withLevel } from "../domain/eslint-state.js";
import { evaluateRatchet } from "../../../core/domain/ratchet.js";
import type { RatchetResult } from "../../../core/domain/ratchet.js";
import { readBaseline, writeBaseline } from "../../../core/infra/baseline.js";
import { missingStrictOptions } from "../domain/ts-options.js";
import type { LintOutcome } from "../domain/eslint-output.js";
import { hasEslint, lintRepoAsync } from "../infra/eslint.js";
import { scanDisableDirectives } from "../infra/scan.js";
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
}

async function runTools(root: string, data: JsTsData, paths: readonly string[]): Promise<Runs> {
  const lintTask = (): Promise<Timed<LintOutcome | null>> => timed(() => (hasEslint(root) ? lintRepoAsync(root, data, paths) : Promise.resolve(null)));
  const tscTask = async (): Promise<Timed<TscOutcome | null>> => {
    const run = await timed(() => (data.typescript.present ? runTscAsync(root) : Promise.resolve(null)));
    return { ...run, value: run.value === null ? null : { ...run.value, diagnostics: scopeItems(run.value.diagnostics, paths) } };
  };
  if (readRuntime().maxJobs >= 2) {
    const [lint, tsc] = await Promise.all([lintTask(), tscTask()]);
    return { lint, tsc };
  }
  const lint = await lintTask();
  const tsc = await tscTask();
  return { lint, tsc };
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

function ratchetOf(ctx: Ctx, runs: Runs): Ratchet {
  const state = readState(ctx.root);
  const data = jsTs(ctx.profile);
  const baseline = readBaseline(ctx.root);
  const loose = data.exactDeps.script ? data.exactDeps.loose.length : 0;
  const exact = loose > 0 || baseline.rules[EXACT_DEPS_RULE] !== undefined ? [EXACT_DEPS_RULE] : [];
  const warnRules = [...(state.ok ? rulesAt(state.value, "warn") : []), ...exact];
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

function metricsOf(ctx: Ctx, runs: Runs, scan: readonly DisableFinding[], ratchet: Ratchet, promoted: readonly string[]): { readonly metrics: PackAnalysis["metrics"]; readonly failing: readonly string[]; readonly lines: readonly string[] } {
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
      types,
    },
    lines: [
      `lint: ${lint.errors} errors, ${lint.warnings} warnings`,
      `eslint-disable: ${scan.length} total, ${withoutReason.length} without reason`,
      `ratchet: ${ratchet.warnRules.length} rules at warn, ${debtCount} violations of debt${promoted.length > 0 ? `, promoted to error: ${promoted.join(", ")}` : ""}`,
      `types: ${types.errors === null ? "not checked" : `${types.errors} errors`}`,
    ],
  };
}

export async function analyzeJsTs(ctx: Ctx, paths: readonly string[]): Promise<PackAnalysis> {
  const data = jsTs(ctx.profile);
  const runs = await runTools(ctx.root, data, paths);
  const scan = timedSync(() => scopeItems(scanDisableDirectives(ctx.root, data), paths));
  const base = toolDiagnostics(runs.lint.value, runs.tsc.value, fixesFor(ctx.packs));
  const handled = new Set(base.filter((item) => item.rule === REASON_RULE).map((item) => `${item.file}:${item.line}`));
  const ratchet = ratchetOf(ctx, runs);
  const promoted = settle(ctx, runs, paths, ratchet);
  return {
    pack: "js-ts",
    ran: runs.lint.value?.ran === true || runs.tsc.value?.ran === true,
    debt: Object.fromEntries(ratchet.warnRules.map((rule) => [rule, ratchet.counts[rule] ?? 0])),
    diagnostics: [...base, ...ratchet.result.regressions.map(ratchetDiagnostic), ...prRuleDiagnostics(ctx, paths), ...scopeItems(dependencyDiagnostics(data), paths), ...disableDiagnostics(scan.value, handled)],
    skipped: skippedTools(runs.lint.value, runs.tsc.value),
    missingFix: missingFix(data),
    phasesMs: { eslint: runs.lint.ms, tsc: runs.tsc.ms, scan: scan.ms },
    ...metricsOf(ctx, runs, scan.value, ratchet, promoted),
  };
}
