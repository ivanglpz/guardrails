import { OWN_PREFIX, sampleFile } from "../domain/catalog-specs.js";
import type { EslintSpec, RuleDef } from "../domain/catalog-specs.js";
import { UNUSED_DIRECTIVE_RULE, severityOf, violationsOf } from "../domain/eslint-output.js";
import type { LintOutcome } from "../domain/eslint-output.js";
import { RULES_JSON, userConfigHasTypedParser, withRule } from "../domain/eslint-state.js";
import type { RuleEntry, RulesState } from "../domain/eslint-state.js";
import { appError } from "../../../core/domain/errors.js";
import { isRecord } from "../../../core/domain/json.js";
import { andThen, err, ok } from "../../../core/domain/result.js";
import type { Change, Check, Profile, Requirement } from "../../../core/domain/types.js";
import { jsTs } from "../domain/data.js";
import { hasEslint, lintRepo, printConfigRules, probeRules } from "../infra/eslint.js";
import { readText } from "../../../core/infra/fs.js";
import type { Batch, Constraint, Ctx, Installed } from "../../../core/domain/constraint.js";
import { copyOwnRule, readState, wireEslintConfig, writeIndexAndConfig, writeState } from "./eslint-files.js";

const isOwn = (name: string): boolean => name.startsWith(OWN_PREFIX);
const ownId = (def: RuleDef): string => def.name.slice(OWN_PREFIX.length);

function baseNotApplicable(profile: Profile): string | null {
  if (!jsTs(profile).typescript.present) return "TypeScript not detected";
  return jsTs(profile).eslint.config !== null && !jsTs(profile).eslint.flat ? "legacy .eslintrc config; guardrails needs ESLint flat config (eslint.config.*)" : null;
}

function probeFilename(profile: Profile, def?: RuleDef): string {
  const scoped = def?.files?.(profile)[0];
  if (scoped !== undefined) return sampleFile(scoped);
  const first = jsTs(profile).paths.sourceGlobs[0];
  return `${first === undefined ? "." : (first.split("/**")[0] ?? ".")}/__guardrails_probe__.ts`;
}

function requirements(profile: Profile, usesTypescriptEslint: boolean): readonly Requirement[] {
  const { eslint } = jsTs(profile);
  const needsPlugin = usesTypescriptEslint ? !eslint.typescriptPlugin : eslint.config === null && !eslint.typescriptEslintPackage;
  return [
    ...(eslint.installed ? [] : [{ pkg: "eslint", reason: "guardrails rules run through ESLint" }]),
    ...(needsPlugin ? [{ pkg: "typescript-eslint", reason: "TypeScript parser and @typescript-eslint rules" }] : []),
  ];
}

function entryFor(def: RuleDef, profile: Profile, level: RuleEntry["level"]): RuleEntry {
  const options = def.options?.(profile);
  const ignores = def.ignores?.(profile);
  return {
    level,
    files: def.files?.(profile) ?? jsTs(profile).paths.sourceGlobs,
    ...(ignores === undefined || ignores.length === 0 ? {} : { ignores }),
    ...(options === undefined ? {} : { options }),
    ...(def.typed === true ? { typed: true } : {}),
  };
}

export function inScope(entry: RuleEntry | undefined, def: RuleDef, profile: Profile): boolean {
  if (entry === undefined) return false;
  const expected = entryFor(def, profile, entry.level);
  return JSON.stringify(entry.files) === JSON.stringify(expected.files) && JSON.stringify(entry.ignores ?? []) === JSON.stringify(expected.ignores ?? []);
}

function warnState(ctx: Ctx, current: RulesState, defs: readonly RuleDef[], linterWarn: boolean): RulesState {
  const config = jsTs(ctx.profile).eslint.config;
  const configText = config === null ? "" : (readText(ctx.root, config) ?? "");
  const typedParser = current.typedParser || (defs.some((def) => def.typed === true) && !userConfigHasTypedParser(configText));
  const rules = defs.reduce((state, def) => withRule(state, def.name, entryFor(def, ctx.profile, current.rules[def.name]?.level === "error" ? "error" : "warn")), { ...current, typedParser });
  const unused = linterWarn && current.linterOptions.reportUnusedDisableDirectives === undefined ? ({ reportUnusedDisableDirectives: "warn" } as const) : current.linterOptions;
  return { ...rules, linterOptions: unused };
}

function promote(ctx: Ctx, defs: readonly RuleDef[], linterWarn: boolean, base: RulesState, lint: LintOutcome): { readonly state: RulesState; readonly levels: Readonly<Record<string, string>> } {
  const levels = Object.fromEntries(defs.map((def) => [def.name, violationsOf(lint, def.name).length === 0 ? "error" : "warn"]));
  const withLevels = defs.reduce((state, def) => withRule(state, def.name, entryFor(def, ctx.profile, levels[def.name] === "error" ? "error" : "warn")), base);
  const unusedClean = violationsOf(lint, UNUSED_DIRECTIVE_RULE).length === 0;
  const linterOptions = linterWarn ? { reportUnusedDisableDirectives: unusedClean ? ("error" as const) : ("warn" as const) } : withLevels.linterOptions;
  return { state: { ...withLevels, linterOptions }, levels };
}

export function installEslintRules(ctx: Ctx, defs: readonly RuleDef[], linterWarn: boolean): Installed {
  const { root } = ctx;
  if (!hasEslint(root)) {
    return err(appError("missing-dependency", "eslint is not installed in node_modules", { file: "package.json", fix: "Install eslint (and typescript-eslint) as exact devDependencies with the package manager, then run apply again." }));
  }
  return andThen(readState(root), (current) => {
    const base = warnState(ctx, current, defs, linterWarn);
    const written = [...defs.filter((def) => isOwn(def.name)).flatMap((def) => copyOwnRule(root, ownId(def))), writeState(root, base), ...writeIndexAndConfig(root)];
    return andThen(wireEslintConfig(ctx), (wiring) => finalize(ctx, defs, linterWarn, base, [...written, ...wiring]));
  });
}

function finalize(ctx: Ctx, defs: readonly RuleDef[], linterWarn: boolean, base: RulesState, changes: readonly Change[]): Installed {
  const lint = lintRepo(ctx.root, jsTs(ctx.profile));
  if (!lint.ran) {
    return err(appError("verify-failed", `eslint could not run after installing the rules: ${lint.error ?? "unknown error"}`, { file: jsTs(ctx.profile).eslint.config ?? "eslint.config.mjs", fix: "Fix the ESLint configuration error above (missing plugin or parser is the usual cause), then run apply again. Files written so far were kept." }));
  }
  const promoted = promote(ctx, defs, linterWarn, base, lint);
  const pending = defs.filter((def) => promoted.levels[def.name] === "warn").map((def) => def.name);
  return ok({
    changes: [...changes, writeState(ctx.root, promoted.state)],
    notes: pending.length === 0 ? [] : [`${pending.join(", ")} stay at warn until violations reach 0: fix them (guardrails check), then run the same apply again to promote them to error.`],
    violations: defs.flatMap((def) => violationsOf(lint, def.name)),
    levels: promoted.levels,
  });
}

function registeredCheck(def: RuleDef, state: RulesState): Check {
  const entry = state.rules[def.name];
  return { name: `${def.name} registered`, ok: entry !== undefined, detail: entry === undefined ? `missing from ${RULES_JSON}` : `level ${entry.level}` };
}

function activeCheck(def: RuleDef, configured: Readonly<Record<string, unknown>> | null): Check {
  const severity = configured === null ? null : severityOf(configured[def.name]);
  return { name: `${def.name} active in ESLint`, ok: severity !== null && severity !== "off", detail: severity === null ? "eslint --print-config failed; fix the ESLint config" : `eslint resolves it as ${severity}` };
}

function probeCheck(ctx: Ctx, def: RuleDef): readonly Check[] {
  if (def.probe === undefined || ctx.gradual === true || !hasEslint(ctx.root)) return [];
  const probe = probeRules(ctx.root, probeFilename(ctx.profile, def), def.probe);
  if (!probe.usable) return [];
  return [{ name: `${def.name} fires on a violating snippet`, ok: probe.rules.has(def.name), detail: probe.rules.has(def.name) ? "probe reported the rule" : "probe did not report the rule" }];
}

function ruleChecks(ctx: Ctx, def: RuleDef, state: RulesState, configured: Readonly<Record<string, unknown>> | null): readonly Check[] {
  return [registeredCheck(def, state), activeCheck(def, configured), ...probeCheck(ctx, def)];
}

export function verifyEslintRules(ctx: Ctx, defs: readonly RuleDef[]): readonly Check[] {
  const state = readState(ctx.root);
  if (!state.ok) return [{ name: RULES_JSON, ok: false, detail: state.error.message }];
  const files = [...new Set(defs.map((def) => probeFilename(ctx.profile, def)))];
  const configs = Object.fromEntries(files.map((file) => [file, hasEslint(ctx.root) ? printConfigRules(ctx.root, file) : null]));
  return defs.flatMap((def) => ruleChecks(ctx, def, state.value, configs[probeFilename(ctx.profile, def)] ?? null));
}

interface BatchPayload {
  readonly defs: readonly RuleDef[];
  readonly linterWarn: boolean;
}

function isBatchPayload(value: unknown): value is BatchPayload {
  return isRecord(value) && Array.isArray(value["defs"]) && typeof value["linterWarn"] === "boolean";
}

function runBatch(ctx: Ctx, payloads: readonly unknown[]): Installed {
  const items = payloads.filter(isBatchPayload);
  return installEslintRules(ctx, items.flatMap((item) => item.defs), items.some((item) => item.linterWarn));
}

const batchOf = (payload: BatchPayload): Batch => ({ id: "eslint", payload, run: runBatch });

export function eslintConstraint(spec: EslintSpec): Constraint {
  const usesTs = spec.rules.some((def) => def.name.startsWith("@typescript-eslint/"));
  return {
    batch: batchOf({ defs: spec.rules, linterWarn: false }),
    id: spec.id,
    title: spec.title,
    layer: "lint",
    why: spec.why,
    notApplicable: (profile) => baseNotApplicable(profile) ?? spec.applies?.(profile) ?? null,
    requires: (profile) => requirements(profile, usesTs),
    isInstalled: ({ root, profile }) => {
      const state = readState(root);
      return state.ok && spec.rules.every((def) => inScope(state.value.rules[def.name], def, profile));
    },
    install: (ctx) => installEslintRules(ctx, spec.rules, false),
    verify: (ctx) => verifyEslintRules(ctx, spec.rules),
  };
}

export const unusedDisableDirectives: Constraint = {
  batch: batchOf({ defs: [], linterWarn: true }),
  id: "unused-disable-directives",
  title: "Unused eslint-disable directives fail the lint",
  layer: "lint",
  why: "A disable that no longer suppresses anything hides that the code was fixed; the directive should be deleted.",
  notApplicable: baseNotApplicable,
  requires: (profile) => requirements(profile, false),
  isInstalled: ({ root }) => {
    const state = readState(root);
    return state.ok && state.value.linterOptions.reportUnusedDisableDirectives !== undefined;
  },
  install: (ctx) => installEslintRules(ctx, [], true),
  verify: ({ root }) => {
    const state = readState(root);
    const level = state.ok ? state.value.linterOptions.reportUnusedDisableDirectives : undefined;
    return [{ name: "reportUnusedDisableDirectives set", ok: level !== undefined, detail: level ?? `missing from ${RULES_JSON}` }];
  },
};
