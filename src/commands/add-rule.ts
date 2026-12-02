import { join } from "node:path";
import type { ParsedArgs } from "../args.js";
import { flagBool, flagString } from "../args.js";
import { OWN_PREFIX, PLUGIN_DIR, readState, wireEslintConfig, writeIndexAndConfig, writeState } from "../catalog/eslint-infra.js";
import type { RuleEntry } from "../catalog/eslint-infra.js";
import { eslintDiagnostic, capped } from "../diagnostics.js";
import { GuardrailsError } from "../errors.js";
import type { Change, CommandResult } from "../types.js";
import { EXIT } from "../types.js";
import { readAsset } from "../lib/assets.js";
import { hasEslint, lintRepo, violationsOf } from "../lib/eslint.js";
import { run } from "../lib/exec.js";
import { exists, readText, writeManaged } from "../lib/fs.js";
import { buildProfile } from "../profile/detect.js";
import { mergeChanges } from "./apply.js";

const NAME_PATTERN = /^[a-z][a-z0-9]*(-[a-z0-9]+)*$/;
const UNIMPLEMENTED_MARKER = "IMPLEMENTED = false";
const VIOLATION_LIMIT = 100;

export interface RuleSpec {
  name: string;
  message: string;
  selector: string | null;
  bad: string | null;
  good: string | null;
}

export function renderRule(spec: RuleSpec): string {
  const message = JSON.stringify(spec.message);
  if (spec.selector === null) {
    return [
      "const IMPLEMENTED = false;",
      "",
      "export const rule = {",
      '  meta: { type: "problem", schema: [], messages: { violation: ' + message + " } },",
      "  create() {",
      "    return IMPLEMENTED ? {} : {};",
      "  },",
      "};",
      "",
    ].join("\n");
  }
  return [
    "export const rule = {",
    '  meta: { type: "problem", schema: [], messages: { violation: ' + message + " } },",
    "  create(context) {",
    "    return {",
    `      ${JSON.stringify(spec.selector)}: (node) => context.report({ node, messageId: "violation" }),`,
    "    };",
    "  },",
    "};",
    "",
  ].join("\n");
}

export function renderRuleTest(spec: RuleSpec): string {
  const valid = JSON.stringify(spec.good ?? "export const ok = 1;\n");
  const invalid = spec.bad === null ? "" : `\n    { code: ${JSON.stringify(spec.bad)}, errors: [{ messageId: "violation" }] },\n  `;
  return [
    'import { rule } from "./' + spec.name + '.mjs";',
    'import { makeTester } from "./_rule-tester.mjs";',
    "",
    "const tester = await makeTester();",
    "",
    `tester.run(${JSON.stringify(spec.name)}, rule, {`,
    `  valid: [{ code: ${valid} }],`,
    `  invalid: [${invalid}],`,
    "});",
    "",
  ].join("\n");
}

function readSpec(args: ParsedArgs, name: string): RuleSpec {
  const message = flagString(args, "message") ?? flagString(args, "from");
  if (message === undefined) {
    throw new GuardrailsError("usage", "add-rule needs --message <how to fix> (or --from <the correction you were given>)", {
      rule: name,
      fix: 'Example: guardrails add-rule no-fetch-in-components --selector "CallExpression[callee.name=\'fetch\']" --message "Call the API through the service layer" --bad "fetch(url);" --good "getUser(id);"',
    });
  }
  return { name, message, selector: flagString(args, "selector") ?? null, bad: flagString(args, "bad") ?? null, good: flagString(args, "good") ?? null };
}

function requireEslint(root: string): void {
  if (!hasEslint(root)) {
    throw new GuardrailsError("missing-dependency", "eslint is not installed in node_modules", { file: "package.json", fix: "Install eslint and typescript-eslint as exact devDependencies, then run add-rule again." });
  }
}

function runRuleTest(root: string, name: string): { ok: boolean; output: string } {
  const result = run("node", ["--test", join(PLUGIN_DIR, "rules", `${name}.test.mjs`)], root);
  return { ok: result.status === 0, output: `${result.stdout}${result.stderr}`.trim().split("\n").slice(-25).join("\n") };
}

function finish(root: string, name: string, changes: Change[], level: RuleEntry["level"], extra: Record<string, unknown>): CommandResult {
  const profile = buildProfile(root);
  const lint = lintRepo(root, profile);
  if (!lint.ran) {
    throw new GuardrailsError("verify-failed", `eslint could not run: ${lint.error ?? "unknown error"}`, { file: profile.eslint.config ?? "eslint.config.mjs", rule: `${OWN_PREFIX}${name}`, fix: "Fix the ESLint error above, then run add-rule again." });
  }
  const violations = violationsOf(lint, `${OWN_PREFIX}${name}`).map(eslintDiagnostic);
  const shown = capped(violations, VIOLATION_LIMIT);
  const state = readState(root);
  const entry = state.rules[`${OWN_PREFIX}${name}`];
  const final: RuleEntry["level"] = entry === undefined ? level : level === "off" ? "off" : violations.length === 0 ? "error" : "warn";
  const written = entry === undefined ? [] : [writeState(root, { ...state, rules: { ...state.rules, [`${OWN_PREFIX}${name}`]: { ...entry, level: final } } })];
  const data = {
    rule: `${OWN_PREFIX}${name}`,
    level: final,
    changes: mergeChanges([...changes, ...written]),
    violations: { count: violations.length, truncated: shown.truncated, items: shown.items },
    ...extra,
    next: violations.length > 0 ? `Fix the ${violations.length} violations, then run \`guardrails add-rule ${name} --promote\`.` : "guardrails check --json",
  };
  const text = [`${OWN_PREFIX}${name}: level ${final}, ${violations.length} existing violations`, ...shown.items.slice(0, 10).map((item) => `  ${item.file}:${item.line} ${item.message}`)].join("\n");
  return { exit: violations.length > 0 ? EXIT.findings : EXIT.ok, data, text };
}

function promote(root: string, name: string): CommandResult {
  requireEslint(root);
  const key = `${OWN_PREFIX}${name}`;
  const state = readState(root);
  const entry = state.rules[key];
  if (entry === undefined) {
    throw new GuardrailsError("unknown-constraint", `${key} is not installed`, { rule: key, fix: `Create it first: guardrails add-rule ${name} --message "<how to fix>" --selector "<esquery>"` });
  }
  const source = readText(root, `${PLUGIN_DIR}/rules/${name}.mjs`) ?? "";
  if (source.includes(UNIMPLEMENTED_MARKER)) {
    throw new GuardrailsError("not-applicable", `${key} is still a skeleton`, { file: `${PLUGIN_DIR}/rules/${name}.mjs`, rule: key, fix: "Implement create() (and set IMPLEMENTED aside) or pass --selector when creating it; then add --bad/--good cases to its test." });
  }
  const test = runRuleTest(root, name);
  if (!test.ok) {
    throw new GuardrailsError("verify-failed", `the rule test for ${key} fails`, { file: `${PLUGIN_DIR}/rules/${name}.test.mjs`, rule: key, fix: `Fix the rule or its test until \`node --test ${PLUGIN_DIR}/rules/${name}.test.mjs\` passes.\n${test.output}` });
  }
  const warnState = { ...state, rules: { ...state.rules, [key]: { ...entry, level: "warn" as const } } };
  writeState(root, warnState);
  return finish(root, name, [], "warn", { ruleTest: { ok: true } });
}

export function addRuleCommand(args: ParsedArgs): CommandResult {
  const root = args.cwd;
  const [name] = args.positionals;
  if (name === undefined || !NAME_PATTERN.test(name)) {
    throw new GuardrailsError("invalid-name", `rule name "${name ?? ""}" must be kebab-case`, { fix: "Pass a kebab-case name, e.g. `guardrails add-rule no-fetch-in-components --message ...`." });
  }
  if (flagBool(args, "promote")) return promote(root, name);
  requireEslint(root);
  const profile = buildProfile(root);
  const ruleFile = `${PLUGIN_DIR}/rules/${name}.mjs`;
  if (exists(root, ruleFile)) {
    throw new GuardrailsError("conflict", `${ruleFile} already exists`, { file: ruleFile, rule: `${OWN_PREFIX}${name}`, fix: `Edit the rule in place, or run \`guardrails add-rule ${name} --promote\` to re-check and promote it. guardrails never overwrites a rule.` });
  }
  const spec = readSpec(args, name);
  const files = (flagString(args, "files") ?? "").split(",").map((glob) => glob.trim()).filter((glob) => glob !== "");
  const changes = [
    writeManaged(root, ruleFile, renderRule(spec)),
    writeManaged(root, `${PLUGIN_DIR}/rules/${name}.test.mjs`, renderRuleTest(spec)),
    writeManaged(root, `${PLUGIN_DIR}/rules/_rule-tester.mjs`, readAsset("eslint-rules/_rule-tester.mjs")),
  ];
  const state = readState(root);
  const entry: RuleEntry = { level: spec.selector === null ? "off" : "warn", files: files.length > 0 ? files : profile.paths.sourceGlobs };
  writeState(root, { ...state, rules: { ...state.rules, [`${OWN_PREFIX}${name}`]: entry } });
  changes.push(...writeIndexAndConfig(root), ...wireEslintConfig(root, profile));
  const test = runRuleTest(root, name);
  if (!test.ok) {
    throw new GuardrailsError("verify-failed", `the generated rule test fails: ${PLUGIN_DIR}/rules/${name}.test.mjs`, {
      file: `${PLUGIN_DIR}/rules/${name}.test.mjs`,
      rule: `${OWN_PREFIX}${name}`,
      fix: `Make --selector match the --bad snippet and not the --good one, then edit the rule or its test.\n${test.output}`,
    });
  }
  const skeleton = spec.selector === null;
  return finish(root, name, changes, entry.level, {
    status: skeleton ? "skeleton" : "created",
    ruleTest: { ok: true },
    needs: skeleton ? [`Implement create() in ${ruleFile} (pass --selector to generate it), then add --bad/--good cases to its test.`] : [],
  });
}
