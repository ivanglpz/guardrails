import { isRecord } from "./json.js";
import type { JsonObject } from "./types.js";

export const CONFIG_PATH = ".guardrails/config.json";

export type BaseBranchSpec =
  | { readonly kind: "pattern"; readonly pattern: string; readonly from: string | null }
  | { readonly kind: "command"; readonly command: string };

export interface GuardrailsConfig {
  readonly ignoreRules: readonly string[];
  readonly declined: Readonly<Record<string, string>>;
  readonly tests: { readonly location: string };
  readonly baseBranch: BaseBranchSpec | null;
}

export const COLOCATED = "colocated";

export const DEFAULT_CONFIG: GuardrailsConfig = Object.freeze({ ignoreRules: Object.freeze([]), declined: Object.freeze({}), tests: Object.freeze({ location: COLOCATED }), baseBranch: null });

export type TestsLocation = { readonly kind: "colocated" } | { readonly kind: "mirror"; readonly dir: string };

function stringsOf(value: unknown): readonly string[] {
  return Array.isArray(value) ? (value as readonly unknown[]).filter((item): item is string => typeof item === "string" && item !== "") : [];
}

function declinedOf(value: unknown): Readonly<Record<string, string>> {
  if (Array.isArray(value)) return Object.fromEntries(stringsOf(value).map((id) => [id, "declined in .guardrails/config.json"]));
  if (!isRecord(value)) return {};
  return Object.fromEntries(Object.entries(value).map(([id, reason]) => [id, typeof reason === "string" && reason !== "" ? reason : "declined in .guardrails/config.json"]));
}

export function normalizeLocation(value: unknown): string {
  if (typeof value !== "string") return COLOCATED;
  const text = value.trim();
  const dir = text.startsWith("mirror:") ? text.slice("mirror:".length).replace(/^\.?\/+|\/+$/g, "") : "";
  return dir === "" ? COLOCATED : `mirror:${dir}`;
}

function baseBranchOf(value: unknown): BaseBranchSpec | null {
  if (!isRecord(value)) return null;
  if (typeof value["command"] === "string" && value["command"] !== "") return { kind: "command", command: value["command"] };
  if (typeof value["pattern"] === "string" && value["pattern"] !== "") return { kind: "pattern", pattern: value["pattern"], from: typeof value["from"] === "string" && value["from"] !== "" ? value["from"] : null };
  return null;
}

export function parseConfig(value: JsonObject | undefined): GuardrailsConfig {
  if (value === undefined) return DEFAULT_CONFIG;
  const tests = isRecord(value["tests"]) ? value["tests"] : {};
  return { ignoreRules: stringsOf(value["ignoreRules"]), declined: declinedOf(value["declined"]), tests: { location: normalizeLocation(tests["location"]) }, baseBranch: baseBranchOf(value["baseBranch"]) };
}

export const COLOCATED_LOCATION: TestsLocation = Object.freeze({ kind: "colocated" });

export function testsLocation(config: GuardrailsConfig): TestsLocation {
  const location = config.tests.location;
  return location.startsWith("mirror:") ? { kind: "mirror", dir: location.slice("mirror:".length) } : COLOCATED_LOCATION;
}

export const isIgnoredRule = (config: GuardrailsConfig, rule: string): boolean => config.ignoreRules.includes(rule) || config.ignoreRules.includes(rule.replace(/^ratchet\//, ""));

export const isDeclined = (config: GuardrailsConfig, id: string): boolean => id in config.declined;

export function parseEnvText(text: string): Readonly<Record<string, string>> {
  return Object.fromEntries(
    text.split("\n").flatMap((raw) => {
      const match = /^\s*(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*?)\s*$/.exec(raw);
      return match === null ? [] : [[match[1] ?? "", (match[2] ?? "").replace(/^(["'])(.*)\1$/, "$2")] as const];
    }),
  );
}

export function fillPattern(pattern: string, vars: Readonly<Record<string, string | undefined>>): string | null {
  const names = [...pattern.matchAll(/\{([A-Za-z_][A-Za-z0-9_]*)\}/g)].map((match) => match[1] ?? "");
  const values = names.map((name) => vars[name]);
  if (values.some((value) => value === undefined || value === "")) return null;
  return pattern.replace(/\{([A-Za-z_][A-Za-z0-9_]*)\}/g, (_, name: string) => vars[name] ?? "");
}
