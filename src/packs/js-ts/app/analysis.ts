import type { Ctx } from "../../../core/domain/constraint.js";
import type { PackAnalysis } from "../../../core/domain/pack.js";
import { objectAt } from "../../../core/domain/json.js";
import { timed, timedSync } from "../../../core/app/timing.js";
import type { Timed } from "../../../core/app/timing.js";
import { readJsonRecord, exists } from "../../../core/infra/fs.js";
import { jsTs } from "../domain/data.js";
import type { JsTsData } from "../domain/data.js";
import { REASON_RULE, dependencyDiagnostics, disableDiagnostics, failingReasons, rulesAt, skippedTools, toolDiagnostics, topRules } from "../domain/report.js";
import { missingStrictOptions } from "../domain/ts-options.js";
import type { LintOutcome } from "../domain/eslint-output.js";
import { hasEslint, lintRepoAsync } from "../infra/eslint.js";
import { scanDisableDirectives } from "../infra/scan.js";
import type { DisableFinding } from "../infra/scan.js";
import { runTscAsync } from "../infra/tsc.js";
import type { TscOutcome } from "../infra/tsc.js";
import { fixesFor } from "./fixes.js";
import { readState } from "./eslint-files.js";
import { installDevCommand } from "../domain/profile-pure.js";

function missingFix(data: JsTsData): string {
  return `Install the tools (${installDevCommand(data.packageManager, ["eslint", "typescript-eslint", "typescript"])}) and run \`guardrails plan\` to see which constraints to apply.`;
}

interface Runs {
  readonly lint: Timed<LintOutcome | null>;
  readonly tsc: Timed<TscOutcome | null>;
}

async function runTools(root: string, data: JsTsData, paths: readonly string[]): Promise<Runs> {
  const runs = await timed(async () => {
    const lint = timed(() => (hasEslint(root) ? lintRepoAsync(root, data, paths) : Promise.resolve(null)));
    const tsc = timed(() => (data.typescript.present ? runTscAsync(root) : Promise.resolve(null)));
    return Promise.all([lint, tsc]);
  });
  const [lint, tsc] = runs.value;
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

function metricsOf(ctx: Ctx, runs: Runs, scan: readonly DisableFinding[]): { readonly metrics: PackAnalysis["metrics"]; readonly failing: readonly string[]; readonly lines: readonly string[] } {
  const lint = lintMetric(runs);
  const types = typeMetric(ctx.root, runs);
  const withoutReason = scan.filter((item) => !item.hasReason);
  const state = readState(ctx.root);
  const warnRules = state.ok ? rulesAt(state.value, "warn") : [];
  return {
    failing: failingReasons({ errors: lint.errors, warnings: lint.warnings, disablesWithoutReason: withoutReason.length, warnRules, typeErrors: types.errors }),
    metrics: {
      lint,
      eslintDisables: { total: scan.length, withoutReason: withoutReason.length, locations: withoutReason.slice(0, 50).map((item) => `${item.file}:${item.line}`) },
      rulesAtWarn: warnRules,
      rulesOff: state.ok ? rulesAt(state.value, "off") : [],
      types,
    },
    lines: [
      `lint: ${lint.errors} errors, ${lint.warnings} warnings`,
      `eslint-disable: ${scan.length} total, ${withoutReason.length} without reason`,
      `rules at warn: ${warnRules.length === 0 ? "none" : warnRules.join(", ")}`,
      `types: ${types.errors === null ? "not checked" : `${types.errors} errors`}`,
    ],
  };
}

export async function analyzeJsTs(ctx: Ctx, paths: readonly string[]): Promise<PackAnalysis> {
  const data = jsTs(ctx.profile);
  const runs = await runTools(ctx.root, data, paths);
  const scan = timedSync(() => scanDisableDirectives(ctx.root, data));
  const base = toolDiagnostics(runs.lint.value, runs.tsc.value, fixesFor(ctx.packs));
  const handled = new Set(base.filter((item) => item.rule === REASON_RULE).map((item) => `${item.file}:${item.line}`));
  return {
    pack: "js-ts",
    ran: runs.lint.value?.ran === true || runs.tsc.value?.ran === true,
    diagnostics: [...base, ...dependencyDiagnostics(data), ...disableDiagnostics(scan.value, handled)],
    skipped: skippedTools(runs.lint.value, runs.tsc.value),
    missingFix: missingFix(data),
    phasesMs: { eslint: runs.lint.ms, tsc: runs.tsc.ms, scan: scan.ms },
    ...metricsOf(ctx, runs, scan.value),
  };
}
