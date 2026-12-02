import { capped } from "../../domain/diagnostics.js";
import type { Pack } from "../../domain/pack.js";
import { mergeChanges } from "../../domain/changes.js";
import { appError, EXIT } from "../../domain/errors.js";
import type { AppError } from "../../domain/errors.js";
import { stringifyJson } from "../../domain/json.js";
import { andThen, err, map, ok } from "../../domain/result.js";
import type { Result } from "../../domain/result.js";
import type { CommandOutput } from "../../domain/types.js";
import { writeManaged } from "../../infra/fs.js";
import { flagBool, flagString } from "../args.js";
import type { ParsedArgs } from "../args.js";
import { findConstraint } from "../catalog.js";
import { commandsOf } from "../ci-plan.js";
import type { Constraint, Ctx, InstallOutcome } from "../../domain/constraint.js";
import { PROFILE_PATH, buildSession } from "../session.js";
import type { Session } from "../session.js";

const VIOLATION_LIMIT = 100;

export function preflight(constraint: Constraint, { profile, packs }: Session): AppError | null {
  const reason = constraint.notApplicable(profile);
  if (reason !== null) return appError("not-applicable", `${constraint.id} does not apply to this repo: ${reason}`, { rule: constraint.id, fix: "Skip this constraint; `guardrails plan` lists only the applicable gaps." });
  const requires = constraint.requires(profile, packs);
  if (requires.length === 0) return null;
  const names = requires.map((requirement) => requirement.pkg);
  const command = commandsOf(packs)?.installDev(profile, names) ?? `install ${names.join(" ")}`;
  return appError("missing-dependency", `${constraint.id} needs: ${requires.map((requirement) => `${requirement.pkg} (${requirement.reason})`).join("; ")}`, {
    rule: constraint.id,
    fix: `Run \`${command}\`, then \`guardrails apply ${constraint.id}\` again.`,
  });
}

function report(constraint: Constraint, ctx: Ctx, installed: InstallOutcome): CommandOutput {
  const checks = constraint.verify(ctx);
  const failed = checks.filter((check) => !check.ok);
  const diagnostics = installed.violations.map((violation) => ({ ...violation, tool: "lint", fix: "Fix the violation at its source; the rule message says how." }));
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

function run(args: ParsedArgs, constraint: Constraint, session: Session, registry: readonly Pack[]): Result<CommandOutput, AppError> {
  const root = args.cwd;
  const owner = flagString(args, "owner");
  const ctx: Ctx = { root, profile: session.profile, packs: session.packs, ...(owner === undefined ? {} : { owner }), execute: flagBool(args, "execute") };
  if (flagBool(args, "dry-run")) {
    return ok({ exit: EXIT.ok, data: { id: constraint.id, dryRun: true, installed: constraint.isInstalled(ctx), title: constraint.title, layer: constraint.layer }, text: `dry run: would apply ${constraint.id} (${constraint.title})` });
  }
  return andThen(constraint.install(ctx), (installed) =>
    map(buildSession(root, registry), (fresh) => {
      writeManaged(root, PROFILE_PATH, stringifyJson(fresh.profile));
      return report(constraint, { ...ctx, profile: fresh.profile, packs: fresh.packs }, installed);
    }),
  );
}

export function applyCommand(args: ParsedArgs, registry: readonly Pack[]): Result<CommandOutput, AppError> {
  const [id] = args.positionals;
  if (id === undefined) return err(appError("usage", "apply needs a constraint id", { fix: "Run `guardrails plan --json` and pass one of the ids: `guardrails apply <id>`." }));
  return andThen(buildSession(args.cwd, registry), (session) =>
    andThen(findConstraint(session.packs, id), ({ constraint }) => {
      const blocked = preflight(constraint, session);
      return blocked === null ? run(args, constraint, session, registry) : err(blocked);
    }),
  );
}
