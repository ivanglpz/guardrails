import { ESLINT_SPECS } from "../domain/catalog-specs.js";
import { appError } from "../domain/errors.js";
import type { AppError } from "../domain/errors.js";
import { err, ok } from "../domain/result.js";
import type { Result } from "../domain/result.js";
import { claudeCheckOnEdit, claudeDenyBypass } from "./claude.js";
import type { Constraint } from "./constraint.js";
import { eslintConstraint, unusedDisableDirectives } from "./eslint-constraints.js";
import { gitCommitMsg, gitPreCommit } from "./git.js";
import { GITHUB_CONSTRAINTS } from "./github.js";
import { exactDeps, pkgScripts, tsStrictMax } from "./project.js";

export const CATALOG: readonly Constraint[] = Object.freeze([
  pkgScripts,
  tsStrictMax,
  ...ESLINT_SPECS.map(eslintConstraint),
  unusedDisableDirectives,
  exactDeps,
  claudeCheckOnEdit,
  claudeDenyBypass,
  gitPreCommit,
  gitCommitMsg,
  ...GITHUB_CONSTRAINTS,
]);

export function findConstraint(id: string): Result<Constraint, AppError> {
  const found = CATALOG.find((constraint) => constraint.id === id);
  return found === undefined
    ? err(appError("unknown-constraint", `no constraint called "${id}"`, { fix: `Run \`guardrails plan --json\` for the ids. Available: ${CATALOG.map((constraint) => constraint.id).join(", ")}.` }))
    : ok(found);
}
