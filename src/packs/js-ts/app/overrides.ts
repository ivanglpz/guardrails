import type { Ctx } from "../../../core/domain/constraint.js";
import { sampleFile } from "../domain/catalog-specs.js";
import { jsTs } from "../domain/data.js";
import { severityOf } from "../domain/eslint-output.js";
import type { RulesState } from "../domain/eslint-state.js";
import { findOverrides } from "../domain/report.js";
import type { RuleOverride } from "../domain/report.js";
import { hasEslint, printConfigRules } from "../infra/eslint.js";

function probeFor(ctx: Ctx, files: readonly string[]): string {
  const first = files[0] ?? jsTs(ctx.profile).paths.sourceGlobs[0];
  return first === undefined ? "__guardrails_probe__.ts" : sampleFile(first);
}

export function configOverrides(ctx: Ctx, state: RulesState, isIgnored: (rule: string) => boolean): readonly RuleOverride[] {
  if (!hasEslint(ctx.root)) return [];
  const active = Object.entries(state.rules).filter(([name, entry]) => entry.level !== "off" && !isIgnored(name));
  const files = [...new Set(active.map(([, entry]) => probeFor(ctx, entry.files)))];
  return files.flatMap((file) => {
    const rules = active.filter(([, entry]) => probeFor(ctx, entry.files) === file);
    const resolved = printConfigRules(ctx.root, file);
    if (resolved === null) return [];
    const levels = Object.fromEntries(rules.flatMap(([name]) => (name in resolved ? [[name, severityOf(resolved[name])] as const] : [])));
    return findOverrides(Object.fromEntries(rules.map(([name, entry]) => [name, entry.level])), levels);
  });
}
