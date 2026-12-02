import { GUARDRAILS_CONFIG_IMPORT } from "./profile.js";
import { isRecord, parseRecordStrict, stringifyJson } from "../../../core/domain/json.js";
import { err, ok } from "../../../core/domain/result.js";
import type { Result } from "../../../core/domain/result.js";
import type { JsonObject } from "../../../core/domain/types.js";
import type { JsTsData } from "./data.js";

export const PLUGIN_DIR = "eslint/guardrails";
export const RULES_JSON = `${PLUGIN_DIR}/rules.json`;

export type Level = "error" | "warn" | "off";

export interface RuleEntry {
  readonly level: Level;
  readonly files: readonly string[];
  readonly ignores?: readonly string[];
  readonly options?: readonly unknown[];
  readonly typed?: boolean;
}

export interface RulesState {
  readonly version: 1;
  readonly typedParser: boolean;
  readonly linterOptions: { readonly reportUnusedDisableDirectives?: "error" | "warn" };
  readonly rules: Readonly<Record<string, RuleEntry>>;
}

export const EMPTY_STATE: RulesState = Object.freeze({ version: 1, typedParser: false, linterOptions: Object.freeze({}), rules: Object.freeze({}) });

function isLevel(value: unknown): value is Level {
  return value === "error" || value === "warn" || value === "off";
}

function strings(value: unknown): readonly string[] | undefined {
  return Array.isArray(value) ? (value as readonly unknown[]).filter((item): item is string => typeof item === "string") : undefined;
}

function parseEntry(value: unknown): RuleEntry | null {
  if (!isRecord(value) || !isLevel(value["level"])) return null;
  const ignores = strings(value["ignores"]);
  const options = Array.isArray(value["options"]) ? (value["options"] as readonly unknown[]) : undefined;
  return {
    level: value["level"],
    files: strings(value["files"]) ?? [],
    ...(ignores === undefined ? {} : { ignores }),
    ...(options === undefined ? {} : { options }),
    ...(value["typed"] === true ? { typed: true } : {}),
  };
}

function parseState(parsed: JsonObject): RulesState {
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

export function parseRulesState(text: string | null): Result<RulesState, string> {
  if (text === null) return ok(EMPTY_STATE);
  const parsed = parseRecordStrict(text);
  return parsed.ok ? ok(parseState(parsed.value)) : err(parsed.error);
}

export function serializeState(state: RulesState): string {
  const sorted = Object.fromEntries(Object.entries(state.rules).toSorted(([a], [b]) => a.localeCompare(b)));
  return stringifyJson({ ...state, rules: sorted });
}

export function withRule(state: RulesState, name: string, entry: RuleEntry): RulesState {
  return { ...state, rules: { ...state.rules, [name]: entry } };
}

export function withLevel(state: RulesState, name: string, level: Level): RulesState {
  const entry = state.rules[name];
  return entry === undefined ? state : withRule(state, name, { ...entry, level });
}

export function renderPluginIndex(ruleIds: readonly string[]): string {
  const sorted = ruleIds.toSorted();
  const imports = sorted.map((id, index) => `import * as rule${index} from "./rules/${id}.mjs";`);
  const entries = sorted.map((id, index) => `    ${JSON.stringify(id)}: Object.values(rule${index})[0],`);
  return [...imports, "", "export const guardrailsPlugin = {", '  meta: { name: "guardrails" },', "  rules: {", ...entries, "  },", "};", ""].join("\n");
}

const FLAT_ARRAY_START = /export default\s+(?:[A-Za-z_$][\w$.]*\()?\s*\[/;
const WIRING_IMPORT = `import { guardrailsConfig } from "./${GUARDRAILS_CONFIG_IMPORT}";\n`;

export function wireConfigText(source: string): string | null {
  const match = FLAT_ARRAY_START.exec(source);
  if (match === null) return null;
  const at = match.index + match[0].length;
  return `${WIRING_IMPORT}${source.slice(0, at)}\n  ...guardrailsConfig,${source.slice(at)}`;
}

export function newConfigText(data: JsTsData): string | null {
  return data.eslint.typescriptEslintPackage
    ? `import tseslint from "typescript-eslint";\n${WIRING_IMPORT}\nexport default [tseslint.configs.base, ...guardrailsConfig];\n`
    : null;
}

export function userConfigHasTypedParser(configText: string): boolean {
  return configText.includes("projectService") || /\bproject\s*:/.test(configText);
}
