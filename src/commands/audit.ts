import type { ParsedArgs } from "../args.js";
import { CATALOG } from "../catalog/index.js";
import { readState } from "../catalog/eslint-infra.js";
import type { CommandResult } from "../types.js";
import { EXIT } from "../types.js";
import { hasEslint, lintRepo } from "../lib/eslint.js";
import { checkProtection } from "../lib/protection.js";
import { scanDisableDirectives } from "../lib/scan.js";
import { runTsc } from "../lib/tsc.js";
import { buildProfile } from "../profile/detect.js";
import { missingStrictOptions } from "../catalog/project.js";
import { readJsonRecord } from "../lib/fs.js";
import { objectAt } from "../lib/json-edit.js";

const LAYER_CONSTRAINTS = {
  claudeHook: "claude-check-on-edit",
  preCommit: "git-pre-commit",
  commitMsg: "git-commit-msg",
  ci: "ci-workflow",
  branchProtectionFiles: "branch-protection",
} as const;

function topRules(counts: Map<string, number>): { rule: string; count: number }[] {
  return [...counts.entries()].sort((a, b) => b[1] - a[1]).slice(0, 15).map(([rule, count]) => ({ rule, count }));
}

export function auditCommand(args: ParsedArgs): CommandResult {
  const root = args.cwd;
  const profile = buildProfile(root);
  const lint = hasEslint(root) ? lintRepo(root, profile) : null;
  const counts = new Map<string, number>();
  for (const violation of lint?.violations ?? []) counts.set(violation.rule, (counts.get(violation.rule) ?? 0) + 1);
  const errors = lint?.violations.filter((item) => item.severity === "error").length ?? 0;
  const warnings = lint?.violations.filter((item) => item.severity === "warn").length ?? 0;

  const disables = scanDisableDirectives(root, profile);
  const withoutReason = disables.filter((item) => !item.hasReason);
  const state = readState(root);
  const warnRules = Object.entries(state.rules).filter(([, entry]) => entry.level === "warn").map(([name]) => name);
  const off = Object.entries(state.rules).filter(([, entry]) => entry.level === "off").map(([name]) => name);
  const tsc = profile.typescript.present ? runTsc(root) : null;
  const options = objectAt(readJsonRecord(root, "tsconfig.json") ?? {}, "compilerOptions");

  const applicable = CATALOG.filter((constraint) => constraint.notApplicable(profile) === null);
  const installed = applicable.filter((constraint) => constraint.isInstalled({ root, profile }));
  const layers = Object.fromEntries(Object.entries(LAYER_CONSTRAINTS).map(([key, id]) => [key, CATALOG.find((constraint) => constraint.id === id)?.isInstalled({ root, profile }) ?? false]));
  const protection = checkProtection(root, profile.git.remote, profile.git.baseBranch);

  const failing = [
    ...(errors + warnings > 0 ? [`${errors + warnings} lint violations`] : []),
    ...(withoutReason.length > 0 ? [`${withoutReason.length} eslint-disable without a reason`] : []),
    ...(warnRules.length > 0 ? [`${warnRules.length} rules still at warn: ${warnRules.join(", ")}`] : []),
    ...(tsc?.ran === true && tsc.diagnostics.length > 0 ? [`${tsc.diagnostics.length} type errors`] : []),
    ...(protection.status === "missing" ? [`base branch protection incomplete: ${protection.missing.join(", ")}`] : []),
    ...(applicable.length > installed.length ? [`${applicable.length - installed.length} constraints not installed (guardrails plan)`] : []),
  ];
  const metrics = {
    lint: { ran: lint?.ran ?? false, errors, warnings, byRule: topRules(counts), skipped: lint === null ? "eslint is not installed" : lint.error },
    eslintDisables: { total: disables.length, withoutReason: withoutReason.length, locations: withoutReason.slice(0, 50).map((item) => `${item.file}:${item.line}`) },
    rulesAtWarn: warnRules,
    rulesOff: off,
    types: { errors: tsc?.ran === true ? tsc.diagnostics.length : null, missingStrictOptions: missingStrictOptions(options) },
    catalog: { applicable: applicable.length, installed: installed.length, gaps: applicable.filter((constraint) => !installed.includes(constraint)).map((constraint) => constraint.id) },
    layers,
    branchProtection: { baseBranch: profile.git.baseBranch, status: protection.status, source: protection.source, missing: protection.missing, reason: protection.reason },
  };
  const text = [
    `lint: ${errors} errors, ${warnings} warnings`,
    `eslint-disable: ${disables.length} total, ${withoutReason.length} without reason`,
    `rules at warn: ${warnRules.length === 0 ? "none" : warnRules.join(", ")}`,
    `types: ${tsc?.ran === true ? `${tsc.diagnostics.length} errors` : "not checked"}`,
    `catalog: ${installed.length}/${applicable.length} applicable constraints installed`,
    `branch protection (${profile.git.baseBranch}): ${protection.status}${protection.reason === null ? "" : ` (${protection.reason})`}`,
    failing.length === 0 ? "audit clean" : `fix: ${failing.join("; ")}`,
  ].join("\n");
  return { exit: failing.length === 0 ? EXIT.ok : EXIT.findings, data: { metrics, failing }, text };
}
