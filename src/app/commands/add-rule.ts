import { OWN_PREFIX } from "../../domain/catalog-specs.js";
import { capped, eslintDiagnostic } from "../../domain/diagnostics.js";
import { violationsOf } from "../../domain/eslint-output.js";
import { PLUGIN_DIR, withLevel, withRule } from "../../domain/eslint-state.js";
import type { RuleEntry } from "../../domain/eslint-state.js";
import { appError, EXIT } from "../../domain/errors.js";
import type { AppError } from "../../domain/errors.js";
import { mergeChanges } from "../../domain/changes.js";
import { UNIMPLEMENTED_MARKER, renderRule, renderRuleTest } from "../../domain/rule-templates.js";
import type { RuleSpec } from "../../domain/rule-templates.js";
import { andThen, err, ok } from "../../domain/result.js";
import type { Result } from "../../domain/result.js";
import type { Change, CommandOutput, Profile } from "../../domain/types.js";
import { readAsset } from "../../infra/assets.js";
import { hasEslint, lintRepo } from "../../infra/eslint.js";
import { exists, readText, writeManaged } from "../../infra/fs.js";
import { runNodeTest } from "../../infra/hooks.js";
import { flagBool, flagString } from "../args.js";
import type { ParsedArgs } from "../args.js";
import { readState, wireEslintConfig, writeIndexAndConfig, writeState } from "../eslint-files.js";
import { buildProfile } from "../profile.js";

const NAME_PATTERN = /^[a-z][a-z0-9]*(-[a-z0-9]+)*$/;
const VIOLATION_LIMIT = 100;

function requireEslint(root: string): AppError | null {
  return hasEslint(root) ? null : appError("missing-dependency", "eslint is not installed in node_modules", { file: "package.json", fix: "Install eslint and typescript-eslint as exact devDependencies, then run add-rule again." });
}

function readSpec(args: ParsedArgs, name: string): Result<RuleSpec, AppError> {
  const message = flagString(args, "message") ?? flagString(args, "from");
  if (message === undefined) {
    return err(
      appError("usage", "add-rule needs --message <how to fix> (or --from <the correction you were given>)", {
        rule: name,
        fix: 'Example: guardrails add-rule no-fetch-in-components --selector "CallExpression[callee.name=\'fetch\']" --message "Call the API through the service layer" --bad "fetch(url);" --good "getUser(id);"',
      }),
    );
  }
  return ok({ name, message, selector: flagString(args, "selector") ?? null, bad: flagString(args, "bad") ?? null, good: flagString(args, "good") ?? null });
}

function finish(root: string, name: string, changes: readonly Change[], level: RuleEntry["level"], extra: Readonly<Record<string, unknown>>): Result<CommandOutput, AppError> {
  const key = `${OWN_PREFIX}${name}`;
  return andThen(buildProfile(root), (profile) => {
    const lint = lintRepo(root, profile);
    if (!lint.ran) return err(appError("verify-failed", `eslint could not run: ${lint.error ?? "unknown error"}`, { file: profile.eslint.config ?? "eslint.config.mjs", rule: key, fix: "Fix the ESLint error above, then run add-rule again." }));
    return andThen(readState(root), (state) => {
      const violations = violationsOf(lint, key).map(eslintDiagnostic);
      const final: RuleEntry["level"] = state.rules[key] === undefined || level === "off" ? level : violations.length === 0 ? "error" : "warn";
      const written = state.rules[key] === undefined ? [] : [writeState(root, withLevel(state, key, final))];
      const shown = capped(violations, VIOLATION_LIMIT);
      return ok({
        exit: violations.length > 0 ? EXIT.findings : EXIT.ok,
        data: {
          rule: key,
          level: final,
          changes: mergeChanges([...changes, ...written]),
          violations: { count: violations.length, truncated: shown.truncated, items: shown.items },
          ...extra,
          next: violations.length > 0 ? `Fix the ${violations.length} violations, then run \`guardrails add-rule ${name} --promote\`.` : "guardrails check --json",
        },
        text: [`${key}: level ${final}, ${violations.length} existing violations`, ...shown.items.slice(0, 10).map((item) => `  ${item.file}:${item.line} ${item.message}`)].join("\n"),
      });
    });
  });
}

function promote(root: string, name: string): Result<CommandOutput, AppError> {
  const key = `${OWN_PREFIX}${name}`;
  const missing = requireEslint(root);
  if (missing !== null) return err(missing);
  return andThen(readState(root), (state) => {
    if (state.rules[key] === undefined) return err(appError("unknown-constraint", `${key} is not installed`, { rule: key, fix: `Create it first: guardrails add-rule ${name} --message "<how to fix>" --selector "<esquery>"` }));
    if ((readText(root, `${PLUGIN_DIR}/rules/${name}.mjs`) ?? "").includes(UNIMPLEMENTED_MARKER)) {
      return err(appError("not-applicable", `${key} is still a skeleton`, { file: `${PLUGIN_DIR}/rules/${name}.mjs`, rule: key, fix: "Implement create() or pass --selector when creating it; then add --bad/--good cases to its test." }));
    }
    const test = runNodeTest(root, `${PLUGIN_DIR}/rules/${name}.test.mjs`);
    if (!test.ok) return err(appError("verify-failed", `the rule test for ${key} fails`, { file: `${PLUGIN_DIR}/rules/${name}.test.mjs`, rule: key, fix: `Fix the rule or its test until \`node --test ${PLUGIN_DIR}/rules/${name}.test.mjs\` passes.\n${test.output}` }));
    writeState(root, withLevel(state, key, "warn"));
    return finish(root, name, [], "warn", { ruleTest: { ok: true } });
  });
}

function create(args: ParsedArgs, name: string, profile: Profile): Result<CommandOutput, AppError> {
  const root = args.cwd;
  const ruleFile = `${PLUGIN_DIR}/rules/${name}.mjs`;
  const key = `${OWN_PREFIX}${name}`;
  if (exists(root, ruleFile)) {
    return err(appError("conflict", `${ruleFile} already exists`, { file: ruleFile, rule: key, fix: `Edit the rule in place, or run \`guardrails add-rule ${name} --promote\` to re-check and promote it. guardrails never overwrites a rule.` }));
  }
  return andThen(readSpec(args, name), (spec) =>
    andThen(readState(root), (state) => {
      const files = (flagString(args, "files") ?? "").split(",").map((glob) => glob.trim()).filter((glob) => glob !== "");
      const entry: RuleEntry = { level: spec.selector === null ? "off" : "warn", files: files.length > 0 ? files : profile.paths.sourceGlobs };
      const written = [
        writeManaged(root, ruleFile, renderRule(spec)),
        writeManaged(root, `${PLUGIN_DIR}/rules/${name}.test.mjs`, renderRuleTest(spec)),
        writeManaged(root, `${PLUGIN_DIR}/rules/_rule-tester.mjs`, readAsset("eslint-rules/_rule-tester.mjs")),
        writeState(root, withRule(state, key, entry)),
        ...writeIndexAndConfig(root),
      ];
      return andThen(wireEslintConfig({ root, profile }), (wiring) => {
        const test = runNodeTest(root, `${PLUGIN_DIR}/rules/${name}.test.mjs`);
        if (!test.ok) {
          return err(appError("verify-failed", `the generated rule test fails: ${PLUGIN_DIR}/rules/${name}.test.mjs`, { file: `${PLUGIN_DIR}/rules/${name}.test.mjs`, rule: key, fix: `Make --selector match the --bad snippet and not the --good one, then edit the rule or its test.\n${test.output}` }));
        }
        const skeleton = spec.selector === null;
        return finish(root, name, [...written, ...wiring], entry.level, {
          status: skeleton ? "skeleton" : "created",
          ruleTest: { ok: true },
          needs: skeleton ? [`Implement create() in ${ruleFile} (pass --selector to generate it), then add --bad/--good cases to its test.`] : [],
        });
      });
    }),
  );
}

export function addRuleCommand(args: ParsedArgs): Result<CommandOutput, AppError> {
  const [name] = args.positionals;
  if (name === undefined || !NAME_PATTERN.test(name)) {
    return err(appError("invalid-name", `rule name "${name ?? ""}" must be kebab-case`, { fix: "Pass a kebab-case name, e.g. `guardrails add-rule no-fetch-in-components --message ...`." }));
  }
  if (flagBool(args, "promote")) return promote(args.cwd, name);
  const missing = requireEslint(args.cwd);
  if (missing !== null) return err(missing);
  return andThen(buildProfile(args.cwd), (profile) => create(args, name, profile));
}
