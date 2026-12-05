import { join } from "node:path";
import { existsSync, mkdirSync, readFileSync, rmSync } from "node:fs";
import { readRuntime } from "../../../config/runtime.js";
import { repoKey } from "../../../core/infra/hash.js";
import { LINT_NOT_RUN, parseEslintJson, parseTimingTable, severityOf } from "../domain/eslint-output.js";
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

export interface LintOptions {
  readonly threads: number;
  readonly disabledRules: readonly string[];
}

export interface LintRun {
  readonly outcome: LintOutcome;
  readonly ruleMs: Readonly<Record<string, number>>;
}

export const DEFAULT_LINT: LintOptions = { threads: 1, disabledRules: [] };

function lintArgs(data: JsTsData, paths: readonly string[], options: LintOptions, outFile: string): readonly string[] {
  const targets = paths.length > 0 ? paths : data.paths.sourceGlobs.length > 0 ? data.paths.sourceGlobs : ["."];
  const threads = options.threads > 1 ? ["--concurrency", String(options.threads)] : [];
  const disabled = options.disabledRules.flatMap((rule) => ["--rule", `${rule}: off`]);
  return [...targets, "--format", "json", "--output-file", outFile, "--no-error-on-unmatched-pattern", ...threads, ...disabled];
}

function readOutput(file: string): string {
  const text = existsSync(file) ? readFileSync(file, "utf8") : "";
  rmSync(file, { force: true });
  return text;
}

function toRun(root: string, result: ExecResult, json: string): LintRun {
  const parsed = result.status <= 1 ? parseEslintJson(root, json) : null;
  const outcome: LintOutcome = parsed === null ? LINT_NOT_RUN((result.stderr || result.stdout).trim().split("\n").slice(0, 6).join("\n")) : { ran: true, error: null, ...parsed };
  return { outcome, ruleMs: parseTimingTable(result.stdout) };
}

function outputFile(root: string): string {
  const dir = join(readRuntime().cacheDir, "eslint-out");
  mkdirSync(dir, { recursive: true });
  return join(dir, `${repoKey(root)}-${String(process.pid)}.json`);
}

async function runLint(root: string, data: JsTsData, paths: readonly string[], options: LintOptions): Promise<LintRun> {
  const file = outputFile(root);
  const result = await runAsync(bin(root), lintArgs(data, paths, options, file), root, { TIMING: "40" });
  return toRun(root, result, readOutput(file));
}

function runLintSync(root: string, data: JsTsData, paths: readonly string[]): LintOutcome {
  const file = outputFile(root);
  const result = runSync(bin(root), lintArgs(data, paths, DEFAULT_LINT, file), root);
  return toRun(root, result, readOutput(file)).outcome;
}

export function lintRepo(root: string, data: JsTsData, paths: readonly string[] = []): LintOutcome {
  return hasEslint(root) ? runLintSync(root, data, paths) : LINT_NOT_RUN("eslint is not installed in node_modules");
}

export async function lintRepoAsync(root: string, data: JsTsData, paths: readonly string[], options: LintOptions): Promise<LintRun> {
  if (!hasEslint(root)) return { outcome: LINT_NOT_RUN("eslint is not installed in node_modules"), ruleMs: {} };
  const run = await runLint(root, data, paths, options);
  return run.outcome.ran || options.threads <= 1 ? run : runLint(root, data, paths, { ...options, threads: 1 });
}

export function ruleSeverity(root: string, filename: string, rule: string): "off" | "warn" | "error" {
  const rules = printConfigRules(root, filename);
  return rules === null ? "off" : severityOf(rules[rule]);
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
