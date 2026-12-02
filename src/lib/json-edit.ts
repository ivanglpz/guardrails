import { GuardrailsError } from "../errors.js";
import type { Change } from "../types.js";
import { readText, writeManaged } from "./fs.js";
import { isRecord, parseStrictJson } from "./json.js";

function detectIndent(raw: string): string {
  const match = /^([ \t]+)"/m.exec(raw);
  return match?.[1] ?? "  ";
}

export function editJsonFile(root: string, rel: string, mutate: (value: Record<string, unknown>) => Record<string, unknown>, create: boolean): Change {
  const raw = readText(root, rel);
  if (raw === null && !create) {
    throw new GuardrailsError("unsupported-config", `${rel} does not exist`, { file: rel, fix: `Create ${rel} first.` });
  }
  const parsed: unknown = (() => {
    if (raw === null) return {};
    try {
      return parseStrictJson(raw);
    } catch {
      throw new GuardrailsError("unsupported-config", `${rel} is not strict JSON (comments or trailing commas); guardrails will not rewrite it`, {
        file: rel,
        fix: `Remove comments and trailing commas from ${rel} (or make the change by hand), then run the command again.`,
      });
    }
  })();
  if (!isRecord(parsed)) {
    throw new GuardrailsError("unsupported-config", `${rel} is not a JSON object`, { file: rel, fix: `Make ${rel} a JSON object.` });
  }
  const indent = raw === null ? "  " : detectIndent(raw);
  return writeManaged(root, rel, `${JSON.stringify(mutate(parsed), null, indent)}\n`);
}

export function objectAt(value: Record<string, unknown>, key: string): Record<string, unknown> {
  const found = value[key];
  return isRecord(found) ? found : {};
}
