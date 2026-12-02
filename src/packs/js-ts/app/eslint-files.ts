import { PLUGIN_DIR, RULES_JSON, newConfigText, parseRulesState, renderPluginIndex, serializeState, wireConfigText } from "../domain/eslint-state.js";
import type { RulesState } from "../domain/eslint-state.js";
import { appError } from "../../../core/domain/errors.js";
import type { AppError } from "../../../core/domain/errors.js";
import { collect, err, ok } from "../../../core/domain/result.js";
import type { Result } from "../../../core/domain/result.js";
import type { Change } from "../../../core/domain/types.js";
import { readAsset } from "../../../core/infra/assets.js";
import { listDir, readText, writeManaged } from "../../../core/infra/fs.js";
import type { Ctx } from "../../../core/domain/constraint.js";
import { jsTs } from "../domain/data.js";

export function readState(root: string): Result<RulesState, AppError> {
  const parsed = parseRulesState(readText(root, RULES_JSON));
  if (parsed.ok) return parsed;
  return err(appError("unsupported-config", `${RULES_JSON} is not valid JSON`, { file: RULES_JSON, fix: `Fix the JSON syntax in ${RULES_JSON}; guardrails owns this file and keeps one entry per rule.` }));
}

export function writeState(root: string, state: RulesState): Change {
  return writeManaged(root, RULES_JSON, serializeState(state));
}

export function installedRuleIds(root: string): readonly string[] {
  return listDir(root, `${PLUGIN_DIR}/rules`)
    .filter((file) => file.endsWith(".mjs") && !file.endsWith(".test.mjs") && !file.startsWith("_"))
    .map((file) => file.slice(0, -".mjs".length));
}

export function copyOwnRule(root: string, id: string): readonly Change[] {
  return [
    writeManaged(root, `${PLUGIN_DIR}/rules/${id}.mjs`, readAsset(`eslint-rules/${id}.mjs`)),
    writeManaged(root, `${PLUGIN_DIR}/rules/${id}.test.mjs`, readAsset(`eslint-rules/${id}.test.mjs`)),
    writeManaged(root, `${PLUGIN_DIR}/rules/_rule-tester.mjs`, readAsset("eslint-rules/_rule-tester.mjs")),
  ];
}

export function writeIndexAndConfig(root: string): readonly Change[] {
  return [
    writeManaged(root, `${PLUGIN_DIR}/index.mjs`, renderPluginIndex(installedRuleIds(root))),
    writeManaged(root, `${PLUGIN_DIR}/config.mjs`, readAsset("eslint-guardrails/config.mjs")),
  ];
}

export function wireEslintConfig(ctx: Ctx): Result<readonly Change[], AppError> {
  const { root, profile } = ctx;
  const data = jsTs(profile);
  const config = data.eslint.config;
  if (config === null) {
    const created = newConfigText(data);
    return created === null
      ? err(appError("missing-dependency", "no ESLint config and typescript-eslint is not a dependency, so guardrails cannot create one", { file: "package.json", fix: "Install eslint and typescript-eslint as exact devDependencies, then run apply again." }))
      : ok([writeManaged(root, "eslint.config.mjs", created)]);
  }
  if (data.eslint.guardrailsWired) return ok([]);
  const wired = config.endsWith(".mjs") || config.endsWith(".js") ? wireConfigText(readText(root, config) ?? "") : null;
  return wired === null
    ? err(
        appError("unsupported-config", `cannot add the guardrails config to ${config} automatically`, {
          file: config,
          fix: `Add \`import { guardrailsConfig } from "./eslint/guardrails/config.mjs";\` and spread \`...guardrailsConfig\` into the exported array of ${config} (.mjs or .js with \`export default [...]\` or defineConfig([...])), then run apply again.`,
        }),
      )
    : ok([writeManaged(root, config, wired)]);
}

export function allWritten(results: readonly Result<readonly Change[], AppError>[]): Result<readonly Change[], AppError> {
  const collected = collect(results);
  return collected.ok ? ok(collected.value.flat()) : collected;
}
