import { appError } from "../domain/errors.js";
import type { AppError } from "../domain/errors.js";
import type { Constraint } from "../domain/constraint.js";
import type { Pack } from "../domain/pack.js";
import { err, ok } from "../domain/result.js";
import type { Result } from "../domain/result.js";
import { claudeCheckOnEdit, claudeDenyBypass } from "./claude.js";
import { gitCommitMsg, gitPreCommit } from "./git.js";
import { GITHUB_CONSTRAINTS } from "./github.js";

export interface Entry {
  readonly constraint: Constraint;
  readonly pack: string;
}

const CORE_CONSTRAINTS: readonly Constraint[] = Object.freeze([claudeCheckOnEdit, claudeDenyBypass, gitPreCommit, gitCommitMsg, ...GITHUB_CONSTRAINTS]);

export function catalogOf(packs: readonly Pack[]): readonly Entry[] {
  const entries = [
    ...packs.flatMap((pack) => pack.constraints.map((constraint) => ({ constraint, pack: pack.id }))),
    ...CORE_CONSTRAINTS.map((constraint) => ({ constraint, pack: "core" })),
  ];
  return entries.filter((entry, index) => entries.findIndex((other) => other.constraint.id === entry.constraint.id) === index);
}

export function findConstraint(packs: readonly Pack[], id: string): Result<Entry, AppError> {
  const catalog = catalogOf(packs);
  const found = catalog.find((entry) => entry.constraint.id === id);
  return found === undefined
    ? err(appError("unknown-constraint", `no constraint called "${id}"`, { fix: `Run \`guardrails plan --json\` for the ids. Available: ${catalog.map((entry) => entry.constraint.id).join(", ")}.` }))
    : ok(found);
}
