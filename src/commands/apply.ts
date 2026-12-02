import type { ParsedArgs } from "../args.js";
import { flagBool, flagString } from "../args.js";
import { findConstraint } from "../catalog/index.js";
import { eslintDiagnostic, capped } from "../diagnostics.js";
import { GuardrailsError } from "../errors.js";
import type { Change, CommandResult } from "../types.js";
import { EXIT } from "../types.js";
import { writeManaged } from "../lib/fs.js";
import { stringifyJson } from "../lib/json.js";
import { PROFILE_PATH, buildProfile } from "../profile/detect.js";
import { installDevCommand } from "../profile/pure.js";

const VIOLATION_LIMIT = 100;
const ACTION_RANK = { created: 2, updated: 1, unchanged: 0 } as const;

export function mergeChanges(changes: readonly Change[]): Change[] {
  const byPath = new Map<string, Change>();
  for (const change of changes) {
    const current = byPath.get(change.path);
    if (current === undefined || ACTION_RANK[change.action] > ACTION_RANK[current.action]) byPath.set(change.path, change);
  }
  return [...byPath.values()];
}

export function applyCommand(args: ParsedArgs): CommandResult {
  const root = args.cwd;
  const [id] = args.positionals;
  if (id === undefined) {
    throw new GuardrailsError("usage", "apply needs a constraint id", { fix: "Run `guardrails plan --json` and pass one of the ids: `guardrails apply <id>`." });
  }
  const constraint = findConstraint(id);
  const profile = buildProfile(root);
  const reason = constraint.notApplicable(profile);
  if (reason !== null) {
    throw new GuardrailsError("not-applicable", `${id} does not apply to this repo: ${reason}`, { rule: id, fix: "Skip this constraint; `guardrails plan` lists only the applicable gaps." });
  }
  const owner = flagString(args, "owner");
  const requires = constraint.requires(profile);
  if (requires.length > 0) {
    const command = installDevCommand(profile.packageManager, requires.map((requirement) => requirement.pkg));
    throw new GuardrailsError("missing-dependency", `${id} needs: ${requires.map((requirement) => `${requirement.pkg} (${requirement.reason})`).join("; ")}`, {
      file: "package.json",
      rule: id,
      fix: `Run \`${command}\`, then \`guardrails apply ${id}\` again.`,
    });
  }
  if (flagBool(args, "dry-run")) {
    return { exit: EXIT.ok, data: { id, dryRun: true, installed: constraint.isInstalled({ root, profile }), title: constraint.title, layer: constraint.layer }, text: `dry run: would apply ${id} (${constraint.title})` };
  }

  const installed = constraint.install({ root, profile, ...(owner === undefined ? {} : { owner }), execute: flagBool(args, "execute") });
  const fresh = buildProfile(root);
  writeManaged(root, PROFILE_PATH, stringifyJson(fresh));
  const checks = constraint.verify({ root, profile: fresh });
  const failed = checks.filter((check) => !check.ok);
  const changes = mergeChanges(installed.changes);
  const diagnostics = installed.violations.map(eslintDiagnostic);
  const shown = capped(diagnostics, VIOLATION_LIMIT);
  const exit = failed.length > 0 ? EXIT.verify : diagnostics.length > 0 ? EXIT.findings : EXIT.ok;
  const data = {
    id,
    installed: failed.length === 0,
    changes,
    levels: installed.levels,
    notes: installed.notes,
    checks,
    violations: { count: diagnostics.length, truncated: shown.truncated, items: shown.items },
    next: diagnostics.length > 0 ? "Fix the violations (guardrails check --json), then run guardrails apply again to promote the rule to error." : "guardrails plan --json",
  };
  const text = [
    `${id}: ${failed.length === 0 ? "installed" : "installed but verification failed"}`,
    ...changes.filter((change) => change.action !== "unchanged").map((change) => `  ${change.action} ${change.path}`),
    ...checks.map((check) => `  [${check.ok ? "ok" : "FAIL"}] ${check.name}: ${check.detail}`),
    ...installed.notes.map((note) => `  note: ${note}`),
    ...(diagnostics.length > 0 ? [`  ${diagnostics.length} existing violations; first ones:`, ...shown.items.slice(0, 10).map((item) => `    ${item.file}:${item.line} ${item.rule}: ${item.message}`)] : []),
  ].join("\n");
  return { exit, data, text };
}
