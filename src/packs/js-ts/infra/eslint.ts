import { join } from "node:path";
import { LINT_NOT_RUN, parseEslintJson } from "../domain/eslint-output.js";
import type { LintOutcome } from "../domain/eslint-output.js";
import { isRecord, parseStrictJson } from "../../../core/domain/json.js";
import type { JsTsData } from "../domain/data.js";
import { exists, removeFile, writeTemp } from "../../../core/infra/fs.js";
import { runAsync, runSync } from "../../../core/infra/exec.js";
import type { ExecResult } from "../../../core/infra/exec.js";

function bin(root: string): string {
  return join(root, "node_modules", ".bin", "eslint");
}

export function hasEslint(root: string): boolean {
  return exists(root, "node_modules/.bin/eslint");
}

function lintArgs(data: JsTsData, paths: readonly string[]): readonly string[] {
  const targets = paths.length > 0 ? paths : data.paths.sourceGlobs.length > 0 ? data.paths.sourceGlobs : ["."];
  return [...targets, "--format", "json", "--no-error-on-unmatched-pattern"];
}

function toOutcome(root: string, result: ExecResult): LintOutcome {
  const parsed = result.status <= 1 ? parseEslintJson(root, result.stdout) : null;
  if (parsed === null) return LINT_NOT_RUN((result.stderr || result.stdout).trim().split("\n").slice(0, 6).join("\n"));
  return { ran: true, error: null, ...parsed };
}

export function lintRepo(root: string, data: JsTsData, paths: readonly string[] = []): LintOutcome {
  return hasEslint(root) ? toOutcome(root, runSync(bin(root), lintArgs(data, paths), root)) : LINT_NOT_RUN("eslint is not installed in node_modules");
}

export async function lintRepoAsync(root: string, data: JsTsData, paths: readonly string[] = []): Promise<LintOutcome> {
  return hasEslint(root) ? toOutcome(root, await runAsync(bin(root), lintArgs(data, paths), root)) : LINT_NOT_RUN("eslint is not installed in node_modules");
}

export function probeRules(root: string, filename: string, code: string): { readonly rules: ReadonlySet<string>; readonly usable: boolean } {
  const unusable = { rules: new Set<string>(), usable: false };
  if (!writeTemp(root, filename, code)) return unusable;
  try {
    const result = runSync(bin(root), [filename, "--format", "json"], root);
    const parsed = result.status <= 1 ? parseEslintJson(root, result.stdout) : null;
    if (parsed === null || parsed.fatal.length > 0) return unusable;
    return { rules: new Set(parsed.violations.map((violation) => violation.rule)), usable: true };
  } finally {
    removeFile(root, filename);
  }
}

export function printConfigRules(root: string, filename: string): Readonly<Record<string, unknown>> | null {
  const result = runSync(bin(root), ["--print-config", filename], root);
  if (result.status !== 0) return null;
  const parsed = parseStrictJson(result.stdout);
  const rules = parsed.ok && isRecord(parsed.value) ? parsed.value["rules"] : null;
  return isRecord(rules) ? rules : null;
}
