import type { Ctx } from "../../../core/domain/constraint.js";
import type { Diagnostic } from "../../../core/domain/diagnostics.js";
import { BASELINE_PATH, coverageLowered, evaluateCoverage, parseBaseline } from "../../../core/domain/ratchet.js";
import { baseRef, changedFiles, readAtRef } from "../../../core/infra/changes.js";
import { readBaseline, writeBaseline } from "../../../core/infra/baseline.js";
import { exists, readText } from "../../../core/infra/fs.js";
import { testsLocation } from "../../../core/domain/config.js";
import { parseJsonc } from "../../../core/domain/json.js";
import { coverageDiagnostic, loweredDiagnostic, missingTestDiagnostic } from "../domain/pr-diagnostics.js";
import { missingTests } from "../domain/pr-tests.js";
import { measuredLines, pickTesting } from "../domain/testing.js";

function loweredAgainstBase(ctx: Ctx, ref: string | null): readonly Diagnostic[] {
  const before = ref === null ? null : readAtRef(ctx.root, ref, BASELINE_PATH);
  const previous = before === null ? undefined : parseBaseline(parseJsonc(before)).coverage;
  const current = readBaseline(ctx.root).coverage;
  return previous !== undefined && coverageLowered(previous, current) ? [loweredDiagnostic(previous, current, BASELINE_PATH)] : [];
}

function coverageStep(ctx: Ctx): readonly Diagnostic[] {
  const spec = pickTesting(ctx.packs);
  const measured = spec === null ? null : measuredLines(readText(ctx.root, spec.coverageSummary));
  const baseline = readBaseline(ctx.root);
  const result = evaluateCoverage(baseline.coverage, measured);
  if (result.next !== undefined && result.next !== baseline.coverage && ctx.readOnly !== true) writeBaseline(ctx.root, { ...baseline, coverage: result.next });
  return result.regression === null || measured === null ? [] : [coverageDiagnostic(result.regression.floor, measured, BASELINE_PATH)];
}

export function prRuleDiagnostics(ctx: Ctx, paths: readonly string[]): readonly Diagnostic[] {
  if (paths.length > 0) return [];
  const location = testsLocation(ctx.profile.config);
  const ref = baseRef(ctx.root, ctx.profile.git.baseBranch);
  const missing = ref === null ? [] : missingTests(changedFiles(ctx.root, ref), (path) => exists(ctx.root, path), (path) => readText(ctx.root, path) ?? "", location).map((file) => missingTestDiagnostic(file, location));
  return [...missing, ...loweredAgainstBase(ctx, ref), ...coverageStep(ctx)];
}
