import { GuardrailsError } from "../errors.js";
import type { Check, Profile, Requirement } from "../types.js";
import { UNUSED_DIRECTIVE_RULE, hasEslint, lintRepo, printConfigRules, probeRules, severityOf, violationsOf } from "../lib/eslint.js";
import { exists } from "../lib/fs.js";
import {
  OWN_PREFIX,
  PLUGIN_DIR,
  copyOwnRule,
  readState,
  userConfigHasTypedParser,
  wireEslintConfig,
  writeIndexAndConfig,
  writeState,
} from "./eslint-infra.js";
import type { RuleEntry } from "./eslint-infra.js";
import type { Constraint, Ctx, InstallOutcome } from "./types.js";

export interface RuleDef {
  name: string;
  fix: string;
  options?: (profile: Profile) => unknown[];
  typed?: boolean;
  ignores?: (profile: Profile) => string[];
  probe?: string;
}

export interface EslintSpec {
  id: string;
  title: string;
  why: string;
  rules: RuleDef[];
  applies?: (profile: Profile) => string | null;
}

export const own = (id: string): string => `${OWN_PREFIX}${id}`;

function isOwn(name: string): boolean {
  return name.startsWith(OWN_PREFIX);
}

function baseNotApplicable(profile: Profile): string | null {
  if (!profile.typescript.present) return "TypeScript not detected";
  if (profile.eslint.config !== null && !profile.eslint.flat) return "legacy .eslintrc config; guardrails needs ESLint flat config (eslint.config.*)";
  return null;
}

function probeFilename(profile: Profile): string {
  const first = profile.paths.sourceGlobs[0];
  const dir = first === undefined ? "." : first.split("/**")[0];
  return `${dir ?? "."}/__guardrails_probe__.ts`;
}

function requirements(profile: Profile, usesTypescriptEslintRules: boolean): Requirement[] {
  const missing: Requirement[] = [];
  if (!profile.eslint.installed) missing.push({ pkg: "eslint", reason: "guardrails rules run through ESLint" });
  const needsPlugin = usesTypescriptEslintRules ? !profile.eslint.typescriptPlugin : profile.eslint.config === null && !profile.eslint.typescriptEslintPackage;
  if (needsPlugin) missing.push({ pkg: "typescript-eslint", reason: "TypeScript parser and @typescript-eslint rules" });
  return missing;
}

function entryFor(def: RuleDef, profile: Profile, level: RuleEntry["level"]): RuleEntry {
  const options = def.options?.(profile);
  const ignores = def.ignores?.(profile);
  return {
    level,
    files: profile.paths.sourceGlobs,
    ...(ignores === undefined || ignores.length === 0 ? {} : { ignores }),
    ...(options === undefined ? {} : { options }),
    ...(def.typed === true ? { typed: true } : {}),
  };
}

function ruleKey(def: RuleDef): string {
  return def.name;
}

function ownId(def: RuleDef): string {
  return def.name.slice(OWN_PREFIX.length);
}

export function installEslintRules(ctx: Ctx, defs: readonly RuleDef[], linterWarn: boolean): InstallOutcome {
  const { root, profile } = ctx;
  if (!hasEslint(root)) {
    throw new GuardrailsError("missing-dependency", "eslint is not installed in node_modules", {
      file: "package.json",
      fix: "Install eslint (and typescript-eslint) as exact devDependencies with the package manager, then run apply again.",
    });
  }
  const changes = defs.filter((def) => isOwn(def.name)).flatMap((def) => copyOwnRule(root, ownId(def)));
  const state = readState(root);
  const typedParser = state.typedParser || (defs.some((def) => def.typed === true) && !userConfigHasTypedParser(root, profile));
  const nextRules = { ...state.rules };
  for (const def of defs) {
    const existing = state.rules[ruleKey(def)];
    nextRules[ruleKey(def)] = entryFor(def, profile, existing?.level === "error" ? "error" : "warn");
  }
  const withUnused = linterWarn && state.linterOptions.reportUnusedDisableDirectives === undefined
    ? { reportUnusedDisableDirectives: "warn" as const }
    : state.linterOptions;
  const warnState = { ...state, typedParser, rules: nextRules, linterOptions: withUnused };
  changes.push(writeState(root, warnState), ...writeIndexAndConfig(root), ...wireEslintConfig(root, profile));

  const lint = lintRepo(root, profile);
  if (!lint.ran) {
    throw new GuardrailsError("verify-failed", `eslint could not run after installing the rules: ${lint.error ?? "unknown error"}`, {
      file: profile.eslint.config ?? "eslint.config.mjs",
      fix: "Fix the ESLint configuration error above (missing plugin or parser is the usual cause), then run apply again. Files written so far were kept.",
    });
  }
  const violations = defs.flatMap((def) => violationsOf(lint, ruleKey(def)));
  const levels: Record<string, string> = {};
  const promoted = { ...nextRules };
  for (const def of defs) {
    const count = violationsOf(lint, ruleKey(def)).length;
    const level = count === 0 ? "error" : "warn";
    promoted[ruleKey(def)] = entryFor(def, profile, level);
    levels[ruleKey(def)] = level;
  }
  const unusedCount = violationsOf(lint, UNUSED_DIRECTIVE_RULE).length;
  const linterOptions = linterWarn
    ? { reportUnusedDisableDirectives: unusedCount === 0 ? ("error" as const) : ("warn" as const) }
    : withUnused;
  changes.push(writeState(root, { ...warnState, rules: promoted, linterOptions }));
  const pending = defs.filter((def) => levels[ruleKey(def)] === "warn").map((def) => ruleKey(def));
  const notes = pending.length === 0 ? [] : [`${pending.join(", ")} stay at warn until violations reach 0: fix them (guardrails check), then run the same apply again to promote them to error.`];
  return { changes, notes, violations, levels };
}

export function verifyEslintRules(ctx: Ctx, defs: readonly RuleDef[]): Check[] {
  const { root, profile } = ctx;
  const state = readState(root);
  const filename = probeFilename(profile);
  const configured = hasEslint(root) ? printConfigRules(root, filename) : null;
  return defs.flatMap((def): Check[] => {
    const entry = state.rules[ruleKey(def)];
    const checks: Check[] = [{ name: `${def.name} registered`, ok: entry !== undefined, detail: entry === undefined ? `missing from ${PLUGIN_DIR}/rules.json` : `level ${entry.level}` }];
    if (isOwn(def.name)) {
      const test = exists(root, `${PLUGIN_DIR}/rules/${ownId(def)}.test.mjs`);
      checks.push({ name: `${def.name} has a rule test`, ok: test, detail: test ? `${PLUGIN_DIR}/rules/${ownId(def)}.test.mjs` : "rule test file missing" });
    }
    const severity = configured === null ? null : severityOf(configured[def.name]);
    checks.push({
      name: `${def.name} active in ESLint`,
      ok: severity !== null && severity !== "off",
      detail: severity === null ? "eslint --print-config failed; fix the ESLint config" : `eslint resolves it as ${severity}`,
    });
    if (def.probe !== undefined && hasEslint(root)) {
      const probe = probeRules(root, filename, def.probe);
      if (probe.usable) checks.push({ name: `${def.name} fires on a violating snippet`, ok: probe.rules.has(def.name), detail: probe.rules.has(def.name) ? "probe reported the rule" : "probe did not report the rule" });
    }
    return checks;
  });
}

export function eslintConstraint(spec: EslintSpec): Constraint {
  const usesTs = spec.rules.some((def) => !isOwn(def.name) && def.name.startsWith("@typescript-eslint/"));
  return {
    id: spec.id,
    title: spec.title,
    layer: "lint",
    why: spec.why,
    notApplicable: (profile) => baseNotApplicable(profile) ?? spec.applies?.(profile) ?? null,
    requires: (profile) => requirements(profile, usesTs),
    isInstalled: ({ root }) => {
      const state = readState(root);
      return spec.rules.every((def) => state.rules[ruleKey(def)]?.level === "error" || state.rules[ruleKey(def)]?.level === "warn");
    },
    install: (ctx) => installEslintRules(ctx, spec.rules, false),
    verify: (ctx) => verifyEslintRules(ctx, spec.rules),
  };
}

export const unusedDisableDirectives: Constraint = {
  id: "unused-disable-directives",
  title: "Unused eslint-disable directives fail the lint",
  layer: "lint",
  why: "A disable that no longer suppresses anything hides that the code was fixed; the directive should be deleted.",
  notApplicable: baseNotApplicable,
  requires: (profile) => requirements(profile, false),
  isInstalled: ({ root }) => readState(root).linterOptions.reportUnusedDisableDirectives !== undefined,
  install: (ctx) => installEslintRules(ctx, [], true),
  verify: ({ root }) => {
    const level = readState(root).linterOptions.reportUnusedDisableDirectives;
    return [{ name: "reportUnusedDisableDirectives set", ok: level !== undefined, detail: level ?? `missing from ${PLUGIN_DIR}/rules.json` }];
  },
};
