import { OWN_PREFIX } from "../domain/catalog-specs.js";
import { capped } from "../../../core/domain/diagnostics.js";
import { eslintDiagnostic } from "../domain/diagnostics-js.js";
import { violationsOf } from "../domain/eslint-output.js";
import { PLUGIN_DIR, withLevel, withRule } from "../domain/eslint-state.js";
import type { RuleEntry } from "../domain/eslint-state.js";
import { appError, EXIT } from "../../../core/domain/errors.js";
import type { AppError } from "../../../core/domain/errors.js";
import { mergeChanges } from "../../../core/domain/changes.js";
import { UNIMPLEMENTED_MARKER, renderRule, renderRuleTest } from "../domain/rule-templates.js";
import type { RuleSpec } from "../domain/rule-templates.js";
import { andThen, err, ok } from "../../../core/domain/result.js";
import type { Result } from "../../../core/domain/result.js";
import type { Change, CommandOutput } from "../../../core/domain/types.js";
import { readAsset } from "../../../core/infra/assets.js";
import { hasEslint, lintRepo } from "../infra/eslint.js";
import { exists, readText, writeManaged } from "../../../core/infra/fs.js";
import { runNodeTest } from "../../../core/infra/hooks.js";
import type { Ctx } from "../../../core/domain/constraint.js";
import type { RuleRequest } from "../../../core/domain/pack.js";
import { jsTs } from "../domain/data.js";
import { fixesFor } from "./fixes.js";
import { readState, wireEslintConfig, writeIndexAndConfig, writeState } from "./eslint-files.js";

const VIOLATION_LIMIT = 100;

function requireEslint(root: string): AppError | null {
  return hasEslint(root) ? null : appError("missing-dependency", "eslint is not installed in node_modules", { file: "package.json", fix: "Install eslint and typescript-eslint as exact devDependencies, then run add-rule again." });
}

function readSpec(request: RuleRequest): Result<RuleSpec, AppError> {
  const { name } = request;
  const message = request.message === "" ? request.from : request.message;
  if (message === undefined || message === "") {
    return err(
      appError("usage", "add-rule needs --message <how to fix> (or --from <the correction you were given>)", {
        rule: name,
        fix: 'Example: guardrails add-rule no-fetch-in-components --selector "CallExpression[callee.name=\'fetch\']" --message "Call the API through the service layer" --bad "fetch(url);" --good "getUser(id);"',
      }),
    );
  }
  const orNull = (value: string): string | null => (value === "" ? null : value);
  return ok({ name, message, selector: orNull(request.selector), bad: orNull(request.bad), good: orNull(request.good) });
}

function finish(ctx: Ctx, name: string, changes: readonly Change[], level: RuleEntry["level"], extra: Readonly<Record<string, unknown>>): Result<CommandOutput, AppError> {
  const key = `${OWN_PREFIX}${name}`;
  const { root, profile } = ctx;
  return andThen(ok(profile), () => {
    const lint = lintRepo(root, jsTs(profile));
    if (!lint.ran) return err(appError("verify-failed", `eslint could not run: ${lint.error ?? "unknown error"}`, { file: jsTs(profile).eslint.config ?? "eslint.config.mjs", rule: key, fix: "Fix the ESLint error above, then run add-rule again." }));
    return andThen(readState(root), (state) => {
      const violations = violationsOf(lint, key).map((violation) => eslintDiagnostic(violation, fixesFor(ctx.packs)));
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

function promote(ctx: Ctx, name: string): Result<CommandOutput, AppError> {
  const { root } = ctx;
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
    return finish(ctx, name, [], "warn", { ruleTest: { ok: true } });
  });
}

function create(ctx: Ctx, request: RuleRequest): Result<CommandOutput, AppError> {
  const { root, profile } = ctx;
  const { name } = request;
  const ruleFile = `${PLUGIN_DIR}/rules/${name}.mjs`;
  const key = `${OWN_PREFIX}${name}`;
  if (exists(root, ruleFile)) {
    return err(appError("conflict", `${ruleFile} already exists`, { file: ruleFile, rule: key, fix: `Edit the rule in place, or run \`guardrails add-rule ${name} --promote\` to re-check and promote it. guardrails never overwrites a rule.` }));
  }
  return andThen(readSpec(request), (spec) =>
    andThen(readState(root), (state) => {
      const files = request.files.map((glob) => glob.trim()).filter((glob) => glob !== "");
      const entry: RuleEntry = { level: spec.selector === null ? "off" : "warn", files: files.length > 0 ? files : jsTs(profile).paths.sourceGlobs };
      const written = [
        writeManaged(root, ruleFile, renderRule(spec)),
        writeManaged(root, `${PLUGIN_DIR}/rules/${name}.test.mjs`, renderRuleTest(spec)),
        writeManaged(root, `${PLUGIN_DIR}/rules/_rule-tester.mjs`, readAsset("eslint-rules/_rule-tester.mjs")),
        writeState(root, withRule(state, key, entry)),
        ...writeIndexAndConfig(root),
      ];
      return andThen(wireEslintConfig(ctx), (wiring) => {
        const test = runNodeTest(root, `${PLUGIN_DIR}/rules/${name}.test.mjs`);
        if (!test.ok) {
          return err(appError("verify-failed", `the generated rule test fails: ${PLUGIN_DIR}/rules/${name}.test.mjs`, { file: `${PLUGIN_DIR}/rules/${name}.test.mjs`, rule: key, fix: `Make --selector match the --bad snippet and not the --good one, then edit the rule or its test.\n${test.output}` }));
        }
        const skeleton = spec.selector === null;
        return finish(ctx, name, [...written, ...wiring], entry.level, {
          status: skeleton ? "skeleton" : "created",
          ruleTest: { ok: true },
          needs: skeleton ? [`Implement create() in ${ruleFile} (pass --selector to generate it), then add --bad/--good cases to its test.`] : [],
        });
      });
    }),
  );
}

export function addRuleJsTs(ctx: Ctx, request: RuleRequest): Result<CommandOutput, AppError> {
  if (request.promote) return promote(ctx, request.name);
  const missing = requireEslint(ctx.root);
  return missing !== null ? err(missing) : create(ctx, request);
}
