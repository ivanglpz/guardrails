import { GuardrailsError } from "../errors.js";
import { claudeCheckOnEdit, claudeDenyBypass } from "./claude.js";
import { ESLINT_CONSTRAINTS } from "./eslint-specs.js";
import { unusedDisableDirectives } from "./eslint-constraints.js";
import { GITHUB_CONSTRAINTS } from "./github.js";
import { gitCommitMsg, gitPreCommit } from "./git.js";
import { exactDeps, pkgScripts, tsStrictMax } from "./project.js";
import type { Constraint } from "./types.js";

export const CATALOG: readonly Constraint[] = [
  pkgScripts,
  tsStrictMax,
  ...ESLINT_CONSTRAINTS,
  unusedDisableDirectives,
  exactDeps,
  claudeCheckOnEdit,
  claudeDenyBypass,
  gitPreCommit,
  gitCommitMsg,
  ...GITHUB_CONSTRAINTS,
];

export function findConstraint(id: string): Constraint {
  const found = CATALOG.find((constraint) => constraint.id === id);
  if (found === undefined) {
    throw new GuardrailsError("unknown-constraint", `no constraint called "${id}"`, {
      fix: `Run \`guardrails plan --json\` for the ids. Available: ${CATALOG.map((constraint) => constraint.id).join(", ")}.`,
    });
  }
  return found;
}
