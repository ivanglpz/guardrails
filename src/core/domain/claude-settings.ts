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

const RUNS_CHECK = /guardrails-check\.sh|guardrails(?:\s+(?:--\S+\s+)*|\/dist\/cli\.js\s+)(?:self-)?check\b/;

export function runsCheck(text: string): boolean {
  return RUNS_CHECK.test(text);
}

export function hookCommands(settings: JsonObject | null): readonly string[] {
  if (settings === null) return [];
  return postToolUse(settings).flatMap((entry) => {
    const hooks = typeof entry === "object" && entry !== null ? (entry as { readonly hooks?: unknown }).hooks : undefined;
    return Array.isArray(hooks) ? (hooks as readonly unknown[]).flatMap((hook) => (typeof hook === "object" && hook !== null && typeof (hook as { readonly command?: unknown }).command === "string" ? [(hook as { readonly command: string }).command] : [])) : [];
  });
}

export function scriptPaths(command: string): readonly string[] {
  return [...command.matchAll(/(?:"?\$\{?CLAUDE_PROJECT_DIR\}?"?\/?|\.\/)?((?:[\w.@-]+\/)*[\w.@-]+\.(?:sh|mjs|cjs|js|ts))/g)].map((match) => match[1] ?? "");
}

export function hasCheckHook(settings: JsonObject | null): boolean {
  return settings !== null && hookCommands(settings).some(runsCheck);
}

export function withCheckHook(settings: JsonObject, alreadyCovered = false): JsonObject {
  if (alreadyCovered || hasCheckHook(settings)) return settings;
  const entry = { matcher: "Edit|Write|MultiEdit", hooks: [{ type: "command", command: HOOK_COMMAND, timeout: 180, statusMessage: "guardrails: lint + typecheck" }] };
  return { ...settings, hooks: { ...objectAt(settings, "hooks"), PostToolUse: [...postToolUse(settings), entry] } };
}

export function denyList(settings: JsonObject | null): readonly string[] {
  if (settings === null) return [];
  const deny = objectAt(settings, "permissions")["deny"];
  return Array.isArray(deny) ? (deny as readonly unknown[]).filter((item): item is string => typeof item === "string") : [];
}

const globToRegex = (pattern: string): RegExp => new RegExp(`^${pattern.replace(/[.+?^${}()|[\]\\]/g, "\\$&").replace(/\*/g, ".*")}$`);

export function coveredBy(existing: readonly string[], required: string): boolean {
  return existing.some((entry) => entry === required || globToRegex(entry).test(required));
}

export function missingDeny(settings: JsonObject | null): readonly string[] {
  const current = denyList(settings);
  return DENY_BYPASS.filter((entry) => !coveredBy(current, entry));
}

export function withDeny(settings: JsonObject): JsonObject {
  const current = denyList(settings);
  return { ...settings, permissions: { ...objectAt(settings, "permissions"), deny: [...current, ...missingDeny(settings)] } };
}
