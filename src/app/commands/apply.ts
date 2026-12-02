import { eslintDiagnostic } from "../../domain/diagnostics.js";
import { capped } from "../../domain/diagnostics.js";
import { mergeChanges } from "../../domain/changes.js";
import { appError, EXIT } from "../../domain/errors.js";
import type { AppError } from "../../domain/errors.js";
import { stringifyJson } from "../../domain/json.js";
import { installDevCommand } from "../../domain/profile-pure.js";
import { andThen, err, map, ok } from "../../domain/result.js";
import type { Result } from "../../domain/result.js";
import type { CommandOutput, Profile } from "../../domain/types.js";
import { writeManaged } from "../../infra/fs.js";
import { flagBool, flagString } from "../args.js";
import type { ParsedArgs } from "../args.js";
import { findConstraint } from "../catalog.js";
import type { Constraint, Ctx, InstallOutcome } from "../constraint.js";
import { PROFILE_PATH, buildProfile } from "../profile.js";

const VIOLATION_LIMIT = 100;

function preflight(constraint: Constraint, profile: Profile): AppError | null {
  const reason = constraint.notApplicable(profile);
  if (reason !== null) return appError("not-applicable", `${constraint.id} does not apply to this repo: ${reason}`, { rule: constraint.id, fix: "Skip this constraint; `guardrails plan` lists only the applicable gaps." });
  const requires = constraint.requires(profile);
  if (requires.length === 0) return null;
  const command = installDevCommand(profile.packageManager, requires.map((requirement) => requirement.pkg));
  return appError("missing-dependency", `${constraint.id} needs: ${requires.map((requirement) => `${requirement.pkg} (${requirement.reason})`).join("; ")}`, {
    file: "package.json",
    rule: constraint.id,
    fix: `Run \`${command}\`, then \`guardrails apply ${constraint.id}\` again.`,
  });
}

function report(constraint: Constraint, root: string, installed: InstallOutcome, fresh: Profile): CommandOutput {
  const checks = constraint.verify({ root, profile: fresh });
  const failed = checks.filter((check) => !check.ok);
  const diagnostics = installed.violations.map(eslintDiagnostic);
  const shown = capped(diagnostics, VIOLATION_LIMIT);
  const changes = mergeChanges(installed.changes);
  const lines = [
    `${constraint.id}: ${failed.length === 0 ? "installed" : "installed but verification failed"}`,
    ...changes.filter((change) => change.action !== "unchanged").map((change) => `  ${change.action} ${change.path}`),
    ...checks.map((check) => `  [${check.ok ? "ok" : "FAIL"}] ${check.name}: ${check.detail}`),
    ...installed.notes.map((note) => `  note: ${note}`),
    ...(diagnostics.length > 0 ? [`  ${diagnostics.length} existing violations; first ones:`, ...shown.items.slice(0, 10).map((item) => `    ${item.file}:${item.line} ${item.rule}: ${item.message}`)] : []),
  ];
  return {
    exit: failed.length > 0 ? EXIT.verify : diagnostics.length > 0 ? EXIT.findings : EXIT.ok,
    data: {
      id: constraint.id,
      installed: failed.length === 0,
      changes,
      levels: installed.levels,
      notes: installed.notes,
      checks,
      violations: { count: diagnostics.length, truncated: shown.truncated, items: shown.items },
      next: diagnostics.length > 0 ? "Fix the violations (guardrails check --json), then run guardrails apply again to promote the rule to error." : "guardrails plan --json",
    },
    text: lines.join("\n"),
  };
}

function run(args: ParsedArgs, constraint: Constraint, profile: Profile): Result<CommandOutput, AppError> {
  const root = args.cwd;
  const owner = flagString(args, "owner");
  const ctx: Ctx = { root, profile, ...(owner === undefined ? {} : { owner }), execute: flagBool(args, "execute") };
  if (flagBool(args, "dry-run")) {
    return ok({ exit: EXIT.ok, data: { id: constraint.id, dryRun: true, installed: constraint.isInstalled(ctx), title: constraint.title, layer: constraint.layer }, text: `dry run: would apply ${constraint.id} (${constraint.title})` });
  }
  return andThen(constraint.install(ctx), (installed) =>
    map(buildProfile(root), (fresh) => {
      writeManaged(root, PROFILE_PATH, stringifyJson(fresh));
      return report(constraint, root, installed, fresh);
    }),
  );
}

export function applyCommand(args: ParsedArgs): Result<CommandOutput, AppError> {
  const [id] = args.positionals;
  if (id === undefined) return err(appError("usage", "apply needs a constraint id", { fix: "Run `guardrails plan --json` and pass one of the ids: `guardrails apply <id>`." }));
  return andThen(findConstraint(id), (constraint) =>
    andThen(buildProfile(args.cwd), (profile) => {
      const blocked = preflight(constraint, profile);
      return blocked === null ? run(args, constraint, profile) : err(blocked);
    }),
  );
}
