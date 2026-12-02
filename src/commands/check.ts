import type { ParsedArgs } from "../args.js";
import { eslintDiagnostic, tscDiagnostic, capped } from "../diagnostics.js";
import type { Diagnostic } from "../diagnostics.js";
import { GuardrailsError } from "../errors.js";
import type { CommandResult } from "../types.js";
import { EXIT } from "../types.js";
import { exists } from "../lib/fs.js";
import { hasEslint, lintRepo } from "../lib/eslint.js";
import { scanDisableDirectives } from "../lib/scan.js";
import { runTsc } from "../lib/tsc.js";
import { buildProfile } from "../profile/detect.js";
import { installDevCommand } from "../profile/pure.js";

const DIAGNOSTIC_LIMIT = 200;
const REASON_RULE = "guardrails/require-disable-reason";

function dependencyDiagnostics(profile: ReturnType<typeof buildProfile>, root: string): Diagnostic[] {
  if (!exists(root, "scripts/check-exact-deps.mjs")) return [];
  return profile.exactDeps.loose.map((entry) => ({
    file: "package.json",
    line: 0,
    column: 0,
    tool: "exact-deps" as const,
    rule: "exact-deps",
    message: `${entry} is not an exact version`,
    severity: "error" as const,
    fix: `Pin it to the exact version in the lockfile (no ^ or ~): ${installDevCommand(profile.packageManager, ["<pkg>@<exact version>"])}.`,
  }));
}

export function checkCommand(args: ParsedArgs): CommandResult {
  const root = args.cwd;
  const profile = buildProfile(root);
  const skipped: { tool: string; reason: string }[] = [];

  const lint = hasEslint(root) ? lintRepo(root, profile, args.positionals) : null;
  if (lint === null) skipped.push({ tool: "eslint", reason: "eslint is not installed" });
  else if (!lint.ran) skipped.push({ tool: "eslint", reason: lint.error ?? "eslint failed to run" });
  const tsc = profile.typescript.present ? runTsc(root) : null;
  if (tsc === null) skipped.push({ tool: "tsc", reason: "TypeScript not detected" });
  else if (!tsc.ran) skipped.push({ tool: "tsc", reason: tsc.error ?? "tsc failed to run" });

  if ((lint === null || !lint.ran) && (tsc === null || !tsc.ran)) {
    throw new GuardrailsError("missing-dependency", `nothing could run: ${skipped.map((item) => `${item.tool}: ${item.reason}`).join("; ")}`, {
      file: "package.json",
      fix: `Install the tools (${installDevCommand(profile.packageManager, ["eslint", "typescript-eslint", "typescript"])}) and run \`guardrails plan\` to see which constraints to apply.`,
    });
  }

  const eslintDiagnostics = lint?.ran === true ? [...lint.violations, ...lint.fatal].map(eslintDiagnostic) : [];
  const handled = new Set(eslintDiagnostics.filter((item) => item.rule === REASON_RULE).map((item) => `${item.file}:${item.line}`));
  const disables = scanDisableDirectives(root, profile)
    .filter((found) => !found.hasReason && !handled.has(`${found.file}:${found.line}`))
    .map((found): Diagnostic => ({
      file: found.file,
      line: found.line,
      column: 1,
      tool: "disable-reason",
      rule: "eslint-disable-without-reason",
      message: "eslint-disable without a reason",
      severity: "error",
      fix: "Write `eslint-disable-next-line <rule> -- <why the rule cannot be satisfied here>`, or fix the code so no disable is needed.",
    }));
  const diagnostics = [...eslintDiagnostics, ...(tsc?.ran === true ? tsc.diagnostics.map(tscDiagnostic) : []), ...dependencyDiagnostics(profile, root), ...disables];
  const byTool = Object.fromEntries(["eslint", "tsc", "exact-deps", "disable-reason"].map((tool) => [tool, diagnostics.filter((item) => item.tool === tool).length]));
  const summary = { total: diagnostics.length, errors: diagnostics.filter((item) => item.severity === "error").length, warnings: diagnostics.filter((item) => item.severity === "warn").length, byTool };
  const shown = capped(diagnostics, DIAGNOSTIC_LIMIT);
  const clean = diagnostics.length === 0;
  const text = clean
    ? `todo bien: eslint, tsc y reglas sin violaciones${skipped.length > 0 ? ` (omitido: ${skipped.map((item) => item.tool).join(", ")})` : ""}`
    : [
        ...shown.items.flatMap((item) => [`${item.file}:${item.line}:${item.column} ${item.severity} [${item.rule}] ${item.message}`, `  fix: ${item.fix}`]),
        `arregla esto: ${summary.errors} errores, ${summary.warnings} avisos${shown.truncated ? ` (mostrando ${DIAGNOSTIC_LIMIT})` : ""}`,
      ].join("\n");
  return {
    exit: clean ? EXIT.ok : EXIT.findings,
    data: { verdict: clean ? "clean" : "fix", summary, skipped, truncated: shown.truncated, diagnostics: shown.items },
    text,
  };
}
