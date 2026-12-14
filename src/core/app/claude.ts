import { DENY_BYPASS, HOOK_PATH, SETTINGS_PATH, hasCheckHook, hookCommands, missingDeny, runsCheck, scriptPaths, withCheckHook, withDeny } from "../domain/claude-settings.js";
import { andThen, map, ok } from "../domain/result.js";
import type { JsonObject } from "../domain/types.js";
import type { Check } from "../domain/types.js";
import { claudeEditScript } from "./hooks-script.js";
import { editJsonFile, exists, readJsonRecord, readText, writeIfAbsent } from "../infra/fs.js";
import { shellSyntax } from "../infra/hooks.js";
import type { Constraint } from "../domain/constraint.js";

export function existingCheckHook(root: string, settings: JsonObject | null): boolean {
  const commands = hookCommands(settings);
  return commands.some(runsCheck) || commands.some((command) => scriptPaths(command).some((path) => runsCheck(readText(root, path) ?? "")));
}

export const claudeCheckOnEdit: Constraint = {
  id: "claude-check-on-edit",
  title: "Claude hook: linters and typechecks after every edit",
  layer: "claude",
  why: "The closest layer to the agent: it sees the actionable error in the same turn it made the mistake.",
  notApplicable: () => null,
  requires: () => [],
  isInstalled: ({ root }) => (exists(root, HOOK_PATH) && hasCheckHook(readJsonRecord(root, SETTINGS_PATH))) || existingCheckHook(root, readJsonRecord(root, SETTINGS_PATH)),
  install: ({ root, profile, packs }) => {
    if (existingCheckHook(root, readJsonRecord(root, SETTINGS_PATH))) return ok({ changes: [{ path: SETTINGS_PATH, action: "unchanged" as const }], notes: [`${SETTINGS_PATH} already has a PostToolUse hook that runs guardrails check; kept as is, nothing duplicated.`], violations: [], levels: {} });
    return andThen(writeIfAbsent(root, HOOK_PATH, claudeEditScript(profile, packs), "claude-check-on-edit", 0o755), (hook) =>
      andThen(editJsonFile(root, SETTINGS_PATH, (value) => withCheckHook(value), true), (settings) => ok({ changes: [hook, settings], notes: [], violations: [], levels: {} })),
    );
  },
  verify: ({ root }): readonly Check[] => {
    const settings = readJsonRecord(root, SETTINGS_PATH);
    const own = exists(root, HOOK_PATH);
    const syntax = shellSyntax(root, HOOK_PATH);
    return [
      ...(own ? [{ name: "hook script syntax", ok: syntax.ok, detail: syntax.detail }] : []),
      { name: "settings.json registers a hook that runs guardrails check", ok: existingCheckHook(root, settings), detail: `PostToolUse in ${SETTINGS_PATH}` },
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
  isInstalled: ({ root }) => missingDeny(readJsonRecord(root, SETTINGS_PATH)).length === 0,
  install: ({ root }) => map(editJsonFile(root, SETTINGS_PATH, withDeny, true), (change) => ({ changes: [change], notes: [], violations: [], levels: {} })),
  verify: ({ root }): readonly Check[] => {
    const missing = missingDeny(readJsonRecord(root, SETTINGS_PATH));
    return [{ name: "deny entries present", ok: missing.length === 0, detail: missing.length === 0 ? `${DENY_BYPASS.length} entries` : `missing: ${missing.join(", ")}` }];
  },
};
