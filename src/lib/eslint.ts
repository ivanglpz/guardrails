import { existsSync, mkdirSync, unlinkSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import type { Profile } from "../types.js";
import { exists } from "./fs.js";
import { run } from "./exec.js";
import { isRecord, parseStrictJson } from "./json.js";

export interface Violation {
  file: string;
  line: number;
  column: number;
  rule: string;
  message: string;
  severity: "error" | "warn";
}

export interface LintOutcome {
  ran: boolean;
  error: string | null;
  violations: Violation[];
  fatal: Violation[];
}

const UNUSED_DIRECTIVE = "unused-disable-directive";

function eslintBin(root: string): string {
  return join(root, "node_modules", ".bin", "eslint");
}

export function hasEslint(root: string): boolean {
  return exists(root, "node_modules/.bin/eslint");
}

function relative(root: string, file: string): string {
  return file.startsWith(`${root}/`) ? file.slice(root.length + 1) : file;
}

export function parseEslintJson(root: string, stdout: string): Pick<LintOutcome, "violations" | "fatal"> | null {
  const parsed: unknown = (() => {
    try {
      return parseStrictJson(stdout);
    } catch {
      return null;
    }
  })();
  if (!Array.isArray(parsed)) return null;
  const violations: Violation[] = [];
  const fatal: Violation[] = [];
  for (const result of parsed as unknown[]) {
    if (!isRecord(result) || typeof result["filePath"] !== "string" || !Array.isArray(result["messages"])) continue;
    const file = relative(root, result["filePath"]);
    for (const message of result["messages"] as unknown[]) {
      if (!isRecord(message)) continue;
      const text = typeof message["message"] === "string" ? message["message"] : "";
      const isUnused = text.startsWith("Unused eslint-disable directive");
      const rule = typeof message["ruleId"] === "string" ? message["ruleId"] : isUnused ? UNUSED_DIRECTIVE : null;
      const entry = {
        file,
        line: typeof message["line"] === "number" ? message["line"] : 0,
        column: typeof message["column"] === "number" ? message["column"] : 0,
        rule: rule ?? "parse-error",
        message: text,
        severity: message["severity"] === 1 ? ("warn" as const) : ("error" as const),
      };
      if (rule === null) fatal.push(entry);
      else violations.push(entry);
    }
  }
  return { violations, fatal };
}

export function lintRepo(root: string, profile: Profile, paths: readonly string[] = []): LintOutcome {
  if (!hasEslint(root)) return { ran: false, error: "eslint is not installed in node_modules", violations: [], fatal: [] };
  const targets = paths.length > 0 ? paths : profile.paths.sourceGlobs.length > 0 ? profile.paths.sourceGlobs : ["."];
  const result = run(eslintBin(root), [...targets, "--format", "json", "--no-error-on-unmatched-pattern"], root);
  const parsed = result.status <= 1 ? parseEslintJson(root, result.stdout) : null;
  if (parsed === null) {
    return { ran: false, error: (result.stderr || result.stdout).trim().split("\n").slice(0, 6).join("\n"), violations: [], fatal: [] };
  }
  return { ran: true, error: null, ...parsed };
}

export function probeRules(root: string, filename: string, code: string): { rules: Set<string>; usable: boolean } {
  const path = join(root, filename);
  if (existsSync(path)) return { rules: new Set(), usable: false };
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, code);
  try {
    const result = run(eslintBin(root), [filename, "--format", "json"], root);
    const parsed = result.status <= 1 ? parseEslintJson(root, result.stdout) : null;
    if (parsed === null || parsed.fatal.length > 0) return { rules: new Set(), usable: false };
    return { rules: new Set(parsed.violations.map((violation) => violation.rule)), usable: true };
  } finally {
    unlinkSync(path);
  }
}

export function printConfigRules(root: string, filename: string): Record<string, unknown> | null {
  const result = run(eslintBin(root), ["--print-config", filename], root);
  if (result.status !== 0) return null;
  try {
    const parsed = parseStrictJson(result.stdout);
    return isRecord(parsed) && isRecord(parsed["rules"]) ? parsed["rules"] : null;
  } catch {
    return null;
  }
}

export function severityOf(configured: unknown): "off" | "warn" | "error" {
  const value: unknown = Array.isArray(configured) ? (configured as unknown[])[0] : configured;
  if (value === 2 || value === "error") return "error";
  if (value === 1 || value === "warn") return "warn";
  return "off";
}

export function violationsOf(outcome: LintOutcome, rule: string): Violation[] {
  return outcome.violations.filter((violation) => violation.rule === rule);
}

export const UNUSED_DIRECTIVE_RULE = UNUSED_DIRECTIVE;
