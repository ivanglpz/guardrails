import { chmodSync, existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { GuardrailsError } from "../errors.js";
import type { Change } from "../types.js";
import { isRecord, parseJsonc } from "./json.js";

export function exists(root: string, rel: string): boolean {
  return existsSync(join(root, rel));
}

export function readText(root: string, rel: string): string | null {
  const path = join(root, rel);
  return existsSync(path) ? readFileSync(path, "utf8") : null;
}

export function readJsonRecord(root: string, rel: string): Record<string, unknown> | null {
  const text = readText(root, rel);
  if (text === null) return null;
  const parsed = parseJsonc(text);
  return isRecord(parsed) ? parsed : null;
}

export function listDir(root: string, rel: string): string[] {
  const path = join(root, rel);
  return existsSync(path) ? readdirSync(path).sort() : [];
}

function write(root: string, rel: string, content: string, mode: number | undefined): void {
  const path = join(root, rel);
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, content);
  if (mode !== undefined) chmodSync(path, mode);
}

export function writeManaged(root: string, rel: string, content: string, mode?: number): Change {
  const current = readText(root, rel);
  if (current === content) return { path: rel, action: "unchanged" };
  write(root, rel, content, mode);
  return { path: rel, action: current === null ? "created" : "updated" };
}

export function writeIfAbsent(root: string, rel: string, content: string, rule: string, mode?: number): Change {
  const current = readText(root, rel);
  if (current === content) return { path: rel, action: "unchanged" };
  if (current !== null) {
    throw new GuardrailsError("conflict", `${rel} already exists with different content; guardrails does not overwrite files it does not own`, {
      file: rel,
      rule,
      fix: `Merge the content of the guardrails version into ${rel} by hand, then run the command again. Nothing was changed.`,
    });
  }
  write(root, rel, content, mode);
  return { path: rel, action: "created" };
}
