import { join } from "node:path";
import type { Check } from "../types.js";
import { readAsset } from "../lib/assets.js";
import { exists, readJsonRecord, writeIfAbsent } from "../lib/fs.js";
import { editJsonFile, objectAt } from "../lib/json-edit.js";
import { run } from "../lib/exec.js";
import { outcome } from "./types.js";
import type { Constraint } from "./types.js";

export const HOOK_PATH = ".claude/hooks/guardrails-check.sh";
const HOOK_COMMAND = `"$CLAUDE_PROJECT_DIR"/${HOOK_PATH}`;
const SETTINGS = ".claude/settings.json";

export const DENY_BYPASS: readonly string[] = [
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
];

function postToolUseList(settings: Record<string, unknown>): unknown[] {
  const hooks = objectAt(settings, "hooks");
  const list = hooks["PostToolUse"];
  return Array.isArray(list) ? (list as unknown[]) : [];
}

export function hasCheckHook(settings: Record<string, unknown> | null): boolean {
  if (settings === null) return false;
  return JSON.stringify(postToolUseList(settings)).includes("guardrails-check.sh");
}

export function withCheckHook(settings: Record<string, unknown>): Record<string, unknown> {
  if (hasCheckHook(settings)) return settings;
  const entry = { matcher: "Edit|Write|MultiEdit", hooks: [{ type: "command", command: HOOK_COMMAND, timeout: 180, statusMessage: "guardrails: lint + typecheck" }] };
  return { ...settings, hooks: { ...objectAt(settings, "hooks"), PostToolUse: [...postToolUseList(settings), entry] } };
}

export function denyList(settings: Record<string, unknown> | null): string[] {
  if (settings === null) return [];
  const deny = objectAt(settings, "permissions")["deny"];
  return Array.isArray(deny) ? deny.filter((item): item is string => typeof item === "string") : [];
}

export function withDeny(settings: Record<string, unknown>): Record<string, unknown> {
  const current = denyList(settings);
  const merged = [...current, ...DENY_BYPASS.filter((entry) => !current.includes(entry))];
  return { ...settings, permissions: { ...objectAt(settings, "permissions"), deny: merged } };
}

export const claudeCheckOnEdit: Constraint = {
  id: "claude-check-on-edit",
  title: "Claude hook: lint + typecheck after every edit",
  layer: "claude",
  why: "The closest layer to the agent: it sees the actionable error in the same turn it made the mistake.",
  notApplicable: () => null,
  requires: () => [],
  isInstalled: ({ root }) => exists(root, HOOK_PATH) && hasCheckHook(readJsonRecord(root, SETTINGS)),
  install: ({ root }) => {
    const hook = writeIfAbsent(root, HOOK_PATH, readAsset("claude-hooks/guardrails-check.sh"), "claude-check-on-edit", 0o755);
    const settings = editJsonFile(root, SETTINGS, withCheckHook, true);
    return outcome([hook, settings]);
  },
  verify: ({ root }): Check[] => {
    const syntax = run("sh", ["-n", join(root, HOOK_PATH)], root);
    return [
      { name: "hook script syntax", ok: syntax.status === 0, detail: syntax.status === 0 ? "sh -n passed" : syntax.stderr.trim() },
      { name: "settings.json registers the hook", ok: hasCheckHook(readJsonRecord(root, SETTINGS)), detail: `PostToolUse in ${SETTINGS}` },
    ];
  },
};

export const claudeDenyBypass: Constraint = {
  id: "claude-deny-bypass",
  title: "Claude permissions deny hook bypass and direct pushes to the base branch",
  layer: "claude",
  why: "The agent cannot skip hooks with --no-verify, force-push, change hooksPath or push to main; it must open a PR.",
  notApplicable: () => null,
  requires: () => [],
  isInstalled: ({ root }) => {
    const present = denyList(readJsonRecord(root, SETTINGS));
    return DENY_BYPASS.every((entry) => present.includes(entry));
  },
  install: ({ root }) => outcome([editJsonFile(root, SETTINGS, withDeny, true)]),
  verify: ({ root }): Check[] => {
    const present = denyList(readJsonRecord(root, SETTINGS));
    const missing = DENY_BYPASS.filter((entry) => !present.includes(entry));
    return [{ name: "deny entries present", ok: missing.length === 0, detail: missing.length === 0 ? `${DENY_BYPASS.length} entries` : `missing: ${missing.join(", ")}` }];
  },
};
