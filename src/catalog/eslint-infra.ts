import { GuardrailsError } from "../errors.js";
import type { Change, Profile } from "../types.js";
import { readAsset } from "../lib/assets.js";
import { listDir, readText, writeManaged } from "../lib/fs.js";
import { isRecord, parseStrictJson, stringifyJson } from "../lib/json.js";
import { GUARDRAILS_CONFIG_IMPORT } from "../profile/detect.js";

export const PLUGIN_DIR = "eslint/guardrails";
export const RULES_JSON = `${PLUGIN_DIR}/rules.json`;
export const OWN_PREFIX = "guardrails/";

export type Level = "error" | "warn" | "off";

export interface RuleEntry {
  level: Level;
  files: string[];
  ignores?: string[];
  options?: unknown[];
  typed?: boolean;
}

export interface RulesState {
  version: 1;
  typedParser: boolean;
  linterOptions: { reportUnusedDisableDirectives?: "error" | "warn" };
  rules: Record<string, RuleEntry>;
}

const EMPTY_STATE: RulesState = { version: 1, typedParser: false, linterOptions: {}, rules: {} };

function isLevel(value: unknown): value is Level {
  return value === "error" || value === "warn" || value === "off";
}

function parseEntry(value: unknown): RuleEntry | null {
  if (!isRecord(value) || !isLevel(value["level"])) return null;
  const files = Array.isArray(value["files"]) ? value["files"].filter((item): item is string => typeof item === "string") : [];
  const ignores = Array.isArray(value["ignores"]) ? value["ignores"].filter((item): item is string => typeof item === "string") : undefined;
  const options = Array.isArray(value["options"]) ? (value["options"] as unknown[]) : undefined;
  return {
    level: value["level"],
    files,
    ...(ignores === undefined ? {} : { ignores }),
    ...(options === undefined ? {} : { options }),
    ...(value["typed"] === true ? { typed: true } : {}),
  };
}

export function readState(root: string): RulesState {
  const text = readText(root, RULES_JSON);
  if (text === null) return EMPTY_STATE;
  const parsed: unknown = (() => {
    try {
      return parseStrictJson(text);
    } catch {
      throw new GuardrailsError("unsupported-config", `${RULES_JSON} is not valid JSON`, {
        file: RULES_JSON,
        fix: `Fix the JSON syntax in ${RULES_JSON}; guardrails owns this file and keeps one entry per rule.`,
      });
    }
  })();
  if (!isRecord(parsed)) return EMPTY_STATE;
  const rules = isRecord(parsed["rules"]) ? parsed["rules"] : {};
  const entries = Object.entries(rules).flatMap(([name, value]) => {
    const entry = parseEntry(value);
    return entry === null ? [] : [[name, entry] as const];
  });
  const linter = isRecord(parsed["linterOptions"]) ? parsed["linterOptions"] : {};
  const unused = linter["reportUnusedDisableDirectives"];
  return {
    version: 1,
    typedParser: parsed["typedParser"] === true,
    linterOptions: unused === "error" || unused === "warn" ? { reportUnusedDisableDirectives: unused } : {},
    rules: Object.fromEntries(entries),
  };
}

export function writeState(root: string, state: RulesState): Change {
  const sorted = Object.fromEntries(Object.entries(state.rules).sort(([a], [b]) => a.localeCompare(b)));
  return writeManaged(root, RULES_JSON, stringifyJson({ ...state, rules: sorted }));
}

export function renderPluginIndex(ruleIds: readonly string[]): string {
  const sorted = [...ruleIds].sort();
  const imports = sorted.map((id, index) => `import * as rule${index} from "./rules/${id}.mjs";`);
  const entries = sorted.map((id, index) => `    ${JSON.stringify(id)}: Object.values(rule${index})[0],`);
  return [...imports, "", "export const guardrailsPlugin = {", '  meta: { name: "guardrails" },', "  rules: {", ...entries, "  },", "};", ""].join("\n");
}

export function installedRuleIds(root: string): string[] {
  return listDir(root, `${PLUGIN_DIR}/rules`)
    .filter((file) => file.endsWith(".mjs") && !file.endsWith(".test.mjs") && !file.startsWith("_"))
    .map((file) => file.slice(0, -".mjs".length));
}

export function copyOwnRule(root: string, id: string): Change[] {
  return [
    writeManaged(root, `${PLUGIN_DIR}/rules/${id}.mjs`, readAsset(`eslint-rules/${id}.mjs`)),
    writeManaged(root, `${PLUGIN_DIR}/rules/${id}.test.mjs`, readAsset(`eslint-rules/${id}.test.mjs`)),
    writeManaged(root, `${PLUGIN_DIR}/rules/_rule-tester.mjs`, readAsset("eslint-rules/_rule-tester.mjs")),
  ];
}

export function writeIndexAndConfig(root: string): Change[] {
  return [
    writeManaged(root, `${PLUGIN_DIR}/index.mjs`, renderPluginIndex(installedRuleIds(root))),
    writeManaged(root, `${PLUGIN_DIR}/config.mjs`, readAsset("eslint-guardrails/config.mjs")),
  ];
}

const FLAT_ARRAY_START = /export default\s+(?:[A-Za-z_$][\w$.]*\()?\s*\[/;
const WIRING_IMPORT = `import { guardrailsConfig } from "./${GUARDRAILS_CONFIG_IMPORT}";\n`;

export function wireConfigText(source: string): string | null {
  const match = FLAT_ARRAY_START.exec(source);
  if (match === null) return null;
  const at = match.index + match[0].length;
  return `${WIRING_IMPORT}${source.slice(0, at)}\n  ...guardrailsConfig,${source.slice(at)}`;
}

function newConfigText(profile: Profile): string | null {
  if (profile.eslint.typescriptEslintPackage) {
    return `import tseslint from "typescript-eslint";\n${WIRING_IMPORT}\nexport default [...tseslint.configs.base, ...guardrailsConfig];\n`;
  }
  return null;
}

export function wireEslintConfig(root: string, profile: Profile): Change[] {
  const config = profile.eslint.config;
  if (config === null) {
    const created = newConfigText(profile);
    if (created === null) {
      throw new GuardrailsError("missing-dependency", "no ESLint config and typescript-eslint is not a dependency, so guardrails cannot create one", {
        file: "package.json",
        fix: "Install eslint and typescript-eslint as exact devDependencies, then run apply again.",
      });
    }
    return [writeManaged(root, "eslint.config.mjs", created)];
  }
  if (profile.eslint.guardrailsWired) return [];
  const text = readText(root, config) ?? "";
  const next = config.endsWith(".mjs") || config.endsWith(".js") ? wireConfigText(text) : null;
  if (next === null) {
    throw new GuardrailsError("unsupported-config", `cannot add the guardrails config to ${config} automatically`, {
      file: config,
      fix: `Add \`import { guardrailsConfig } from "./${GUARDRAILS_CONFIG_IMPORT}";\` and spread \`...guardrailsConfig\` into the exported array of ${config} (.mjs or .js with \`export default [...]\` or defineConfig([...])), then run apply again.`,
    });
  }
  return [writeManaged(root, config, next)];
}

export function userConfigHasTypedParser(root: string, profile: Profile): boolean {
  const text = profile.eslint.config === null ? "" : (readText(root, profile.eslint.config) ?? "");
  return text.includes("projectService") || /\bproject\s*:/.test(text);
}
