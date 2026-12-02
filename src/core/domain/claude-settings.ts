import { objectAt } from "./json.js";
import type { JsonObject } from "./types.js";

export const HOOK_PATH = ".claude/hooks/guardrails-check.sh";
export const SETTINGS_PATH = ".claude/settings.json";
const HOOK_COMMAND = `"$CLAUDE_PROJECT_DIR"/${HOOK_PATH}`;

export const DENY_BYPASS: readonly string[] = Object.freeze([
  "Bash(git commit *--no-verify*)",
  "Bash(git push *--no-verify*)",
  "Bash(git push --force*)",
  "Bash(git push -f*)",
  "Bash(git push * --force*)",
  "Bash(git push * -f*)",
  "Bash(git push *--force-with-lease*)",
  "Bash(git push origin main*)",
  "Bash(git push * main*)",
  "Bash(git push origin master*)",
  "Bash(git push * master*)",
  "Bash(git config core.hooksPath*)",
  "Bash(git config * core.hooksPath*)",
]);

function postToolUse(settings: JsonObject): readonly unknown[] {
  const list = objectAt(settings, "hooks")["PostToolUse"];
  return Array.isArray(list) ? (list as readonly unknown[]) : [];
}

export function hasCheckHook(settings: JsonObject | null): boolean {
  return settings !== null && JSON.stringify(postToolUse(settings)).includes("guardrails-check.sh");
}

export function withCheckHook(settings: JsonObject): JsonObject {
  if (hasCheckHook(settings)) return settings;
  const entry = { matcher: "Edit|Write|MultiEdit", hooks: [{ type: "command", command: HOOK_COMMAND, timeout: 180, statusMessage: "guardrails: lint + typecheck" }] };
  return { ...settings, hooks: { ...objectAt(settings, "hooks"), PostToolUse: [...postToolUse(settings), entry] } };
}

export function denyList(settings: JsonObject | null): readonly string[] {
  if (settings === null) return [];
  const deny = objectAt(settings, "permissions")["deny"];
  return Array.isArray(deny) ? (deny as readonly unknown[]).filter((item): item is string => typeof item === "string") : [];
}

export function withDeny(settings: JsonObject): JsonObject {
  const current = denyList(settings);
  return { ...settings, permissions: { ...objectAt(settings, "permissions"), deny: [...current, ...DENY_BYPASS.filter((entry) => !current.includes(entry))] } };
}
