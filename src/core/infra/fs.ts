import { chmodSync, existsSync, mkdirSync, readFileSync, readdirSync, unlinkSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { appError } from "../domain/errors.js";
import type { AppError } from "../domain/errors.js";
import { detectIndent, isRecord, parseJsoncRecord, parseStrictJson, stringifyWithIndent } from "../domain/json.js";
import { err, ok } from "../domain/result.js";
import type { Result } from "../domain/result.js";
import type { Change, JsonObject } from "../domain/types.js";

interface ReadCache {
  readonly has: (key: string) => boolean;
  readonly get: (key: string) => string | null | undefined;
  readonly set: (key: string, value: string | null) => void;
}

function createReadCache(): ReadCache {
  const store = new Map<string, string | null>();
  return { has: (key) => store.has(key), get: (key) => store.get(key), set: (key, value) => void store.set(key, value) };
}

const reads = createReadCache();

function keyOf(root: string, rel: string): string {
  return join(root, rel);
}

export function exists(root: string, rel: string): boolean {
  return existsSync(keyOf(root, rel));
}

export function readText(root: string, rel: string): string | null {
  const key = keyOf(root, rel);
  if (reads.has(key)) return reads.get(key) ?? null;
  const text = existsSync(key) ? readFileSync(key, "utf8") : null;
  reads.set(key, text);
  return text;
}

export function readJsonRecord(root: string, rel: string): JsonObject | null {
  const text = readText(root, rel);
  return text === null ? null : parseJsoncRecord(text);
}

export function listDir(root: string, rel: string): readonly string[] {
  const path = keyOf(root, rel);
  return existsSync(path) ? readdirSync(path).toSorted() : [];
}

function write(root: string, rel: string, content: string, mode: number | undefined): void {
  const path = keyOf(root, rel);
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, content);
  if (mode !== undefined) chmodSync(path, mode);
  reads.set(path, content);
}

export function removeFile(root: string, rel: string): void {
  const path = keyOf(root, rel);
  unlinkSync(path);
  reads.set(path, null);
}

export function writeTemp(root: string, rel: string, content: string): boolean {
  if (exists(root, rel)) return false;
  write(root, rel, content, undefined);
  return true;
}

export function writeManaged(root: string, rel: string, content: string, mode?: number): Change {
  const current = readText(root, rel);
  if (current === content) return { path: rel, action: "unchanged" };
  write(root, rel, content, mode);
  return { path: rel, action: current === null ? "created" : "updated" };
}

export function writeIfAbsent(root: string, rel: string, content: string, rule: string, mode?: number): Result<Change, AppError> {
  const current = readText(root, rel);
  if (current === content) return ok({ path: rel, action: "unchanged" });
  if (current !== null) {
    return err(
      appError("conflict", `${rel} already exists with different content; guardrails does not overwrite files it does not own`, {
        file: rel,
        rule,
        fix: `Merge the guardrails version into ${rel} by hand, then run the command again. Nothing was changed.`,
      }),
    );
  }
  write(root, rel, content, mode);
  return ok({ path: rel, action: "created" });
}

export function editJsonFile(root: string, rel: string, mutate: (value: JsonObject) => JsonObject, create: boolean): Result<Change, AppError> {
  const raw = readText(root, rel);
  if (raw === null && !create) return err(appError("unsupported-config", `${rel} does not exist`, { file: rel, fix: `Create ${rel} first.` }));
  const parsed = raw === null ? ok<unknown>({}) : parseStrictJson(raw);
  if (!parsed.ok) {
    return err(
      appError("unsupported-config", `${rel} is not strict JSON (comments or trailing commas); guardrails will not rewrite it`, {
        file: rel,
        fix: `Remove comments and trailing commas from ${rel} (or make the change by hand), then run the command again.`,
      }),
    );
  }
  if (!isRecord(parsed.value)) return err(appError("unsupported-config", `${rel} is not a JSON object`, { file: rel, fix: `Make ${rel} a JSON object.` }));
  return ok(writeManaged(root, rel, stringifyWithIndent(mutate(parsed.value), raw === null ? "  " : detectIndent(raw))));
}
