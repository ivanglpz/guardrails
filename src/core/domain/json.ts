import type { JsonObject } from "./types.js";
import { err, fromThrowing, ok } from "./result.js";
import type { Result } from "./result.js";

const COMMENT_OR_STRING = /("(?:\\.|[^"\\])*")|\/\/[^\n]*|\/\*[\s\S]*?\*\//g;
const TRAILING_COMMA = /,(\s*[}\]])/g;

export function stripJsonComments(source: string): string {
  return source.replace(COMMENT_OR_STRING, (_match, quoted: string | undefined) => quoted ?? "").replace(TRAILING_COMMA, "$1");
}

export function isRecord(value: unknown): value is JsonObject {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function parseStrictJson(source: string): Result<unknown, string> {
  return fromThrowing(
    (): unknown => JSON.parse(source),
    (cause) => (cause instanceof Error ? cause.message : "invalid JSON"),
  );
}

export function parseJsonc(source: string): unknown {
  const parsed = parseStrictJson(stripJsonComments(source));
  return parsed.ok ? parsed.value : null;
}

export function parseJsoncRecord(source: string): JsonObject | null {
  const parsed = parseJsonc(source);
  return isRecord(parsed) ? parsed : null;
}

export function stringifyJson(value: unknown): string {
  return `${JSON.stringify(value, null, 2)}\n`;
}

export function stringifyWithIndent(value: unknown, indent: string): string {
  return `${JSON.stringify(value, null, indent)}\n`;
}

export function detectIndent(raw: string): string {
  return /^([ \t]+)"/m.exec(raw)?.[1] ?? "  ";
}

export function objectAt(value: JsonObject, key: string): JsonObject {
  const found = value[key];
  return isRecord(found) ? found : {};
}

export function stringArrayAt(value: JsonObject, key: string): readonly string[] {
  const found = value[key];
  return Array.isArray(found) ? (found as readonly unknown[]).filter((item): item is string => typeof item === "string") : [];
}

export function parseRecordStrict(source: string): Result<JsonObject, string> {
  const parsed = parseStrictJson(source);
  if (!parsed.ok) return parsed;
  return isRecord(parsed.value) ? ok(parsed.value) : err("not a JSON object");
}
