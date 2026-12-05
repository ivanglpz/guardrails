import type { Violation } from "../../../core/domain/diagnostics.js";
import { isRecord, parseStrictJson } from "../../../core/domain/json.js";
import type { JsonObject } from "../../../core/domain/types.js";

export const UNUSED_DIRECTIVE_RULE = "unused-disable-directive";

export interface LintOutcome {
  readonly ran: boolean;
  readonly error: string | null;
  readonly violations: readonly Violation[];
  readonly fatal: readonly Violation[];
}

export const LINT_NOT_RUN = (error: string): LintOutcome => ({ ran: false, error, violations: [], fatal: [] });

function relative(root: string, file: string): string {
  return file.startsWith(`${root}/`) ? file.slice(root.length + 1) : file;
}

function entryOf(file: string, message: JsonObject): { readonly rule: string | null; readonly violation: Violation } {
  const text = typeof message["message"] === "string" ? message["message"] : "";
  const rule = typeof message["ruleId"] === "string" ? message["ruleId"] : text.startsWith("Unused eslint-disable directive") ? UNUSED_DIRECTIVE_RULE : null;
  return {
    rule,
    violation: {
      file,
      line: typeof message["line"] === "number" ? message["line"] : 0,
      column: typeof message["column"] === "number" ? message["column"] : 0,
      rule: rule ?? "parse-error",
      message: text,
      severity: message["severity"] === 1 ? "warn" : "error",
    },
  };
}

function entriesOf(root: string, result: unknown): readonly { readonly rule: string | null; readonly violation: Violation }[] {
  if (!isRecord(result) || typeof result["filePath"] !== "string" || !Array.isArray(result["messages"])) return [];
  const file = relative(root, result["filePath"]);
  return (result["messages"] as readonly unknown[]).filter(isRecord).map((message) => entryOf(file, message));
}

export function parseEslintJson(root: string, stdout: string): Pick<LintOutcome, "violations" | "fatal"> | null {
  const parsed = parseStrictJson(stdout);
  if (!parsed.ok || !Array.isArray(parsed.value)) return null;
  const entries = (parsed.value as readonly unknown[]).flatMap((result) => entriesOf(root, result));
  return {
    violations: entries.filter((entry) => entry.rule !== null).map((entry) => entry.violation),
    fatal: entries.filter((entry) => entry.rule === null).map((entry) => entry.violation),
  };
}

export function violationsOf(outcome: LintOutcome, rule: string): readonly Violation[] {
  return outcome.violations.filter((violation) => violation.rule === rule);
}

export function severityOf(configured: unknown): "off" | "warn" | "error" {
  const value: unknown = Array.isArray(configured) ? (configured as readonly unknown[])[0] : configured;
  if (value === 2 || value === "error") return "error";
  return value === 1 || value === "warn" ? "warn" : "off";
}

export function parseTimingTable(text: string): Readonly<Record<string, number>> {
  return Object.fromEntries(
    text
      .split("\n")
      .map((line) => line.split("|").map((cell) => cell.trim()))
      .filter((cells) => cells.length === 3 && cells[0] !== "" && Number.isFinite(Number(cells[1])) && cells[1] !== "")
      .map((cells) => [cells[0] ?? "", Math.round(Number(cells[1]))] as const),
  );
}
