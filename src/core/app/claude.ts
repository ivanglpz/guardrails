import { DENY_BYPASS, HOOK_PATH, SETTINGS_PATH, denyList, hasCheckHook, withCheckHook, withDeny } from "../domain/claude-settings.js";
import { andThen, map, ok } from "../domain/result.js";
import type { Check } from "../domain/types.js";
import { claudeEditScript } from "./hooks-script.js";
import { editJsonFile, exists, readJsonRecord, writeIfAbsent } from "../infra/fs.js";
import { shellSyntax } from "../infra/hooks.js";
import type { Constraint } from "../domain/constraint.js";

export const claudeCheckOnEdit: Constraint = {
  id: "claude-check-on-edit",
  title: "Claude hook: linters and typechecks after every edit",
  layer: "claude",
  why: "The closest layer to the agent: it sees the actionable error in the same turn it made the mistake.",
  notApplicable: () => null,
  requires: () => [],
  isInstalled: ({ root }) => exists(root, HOOK_PATH) && hasCheckHook(readJsonRecord(root, SETTINGS_PATH)),
  install: ({ root, profile, packs }) =>
    andThen(writeIfAbsent(root, HOOK_PATH, claudeEditScript(profile, packs), "claude-check-on-edit", 0o755), (hook) =>
      andThen(editJsonFile(root, SETTINGS_PATH, withCheckHook, true), (settings) => ok({ changes: [hook, settings], notes: [], violations: [], levels: {} })),
    ),
  verify: ({ root }): readonly Check[] => {
    const syntax = shellSyntax(root, HOOK_PATH);
    return [
      { name: "hook script syntax", ok: syntax.ok, detail: syntax.detail },
      { name: "settings.json registers the hook", ok: hasCheckHook(readJsonRecord(root, SETTINGS_PATH)), detail: `PostToolUse in ${SETTINGS_PATH}` },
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
  isInstalled: ({ root }) => DENY_BYPASS.every((entry) => denyList(readJsonRecord(root, SETTINGS_PATH)).includes(entry)),
  install: ({ root }) => map(editJsonFile(root, SETTINGS_PATH, withDeny, true), (change) => ({ changes: [change], notes: [], violations: [], levels: {} })),
  verify: ({ root }): readonly Check[] => {
    const present = denyList(readJsonRecord(root, SETTINGS_PATH));
    const missing = DENY_BYPASS.filter((entry) => !present.includes(entry));
    return [{ name: "deny entries present", ok: missing.length === 0, detail: missing.length === 0 ? `${DENY_BYPASS.length} entries` : `missing: ${missing.join(", ")}` }];
  },
};
