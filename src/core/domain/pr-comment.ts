import { stringifyJson } from "./json.js";
import { MARKER } from "./pr-loop.js";
import type { Actionable, Attempts, CheckRun, FailingCheck, PrInfo, Verdict } from "./pr-loop.js";

export interface PrReport {
  readonly verdict: Verdict;
  readonly pr: Pick<PrInfo, "number" | "url" | "head" | "branch" | "base">;
  readonly attempts: Attempts;
  readonly checks: readonly Pick<CheckRun, "name" | "state" | "url">[];
  readonly failing: readonly FailingCheck[];
  readonly next: string;
}

const ROW_LIMIT = 40;
const JSON_LIMIT = 40000;

const cell = (value: string): string => value.replace(/\|/g, "\\|").replace(/\s+/g, " ").trim();
const place = (entry: Actionable): string => (entry.file === "" ? "-" : `${entry.file}${entry.line > 0 ? `:${String(entry.line)}` : ""}`);

function diagnosticRows(entries: readonly Actionable[]): readonly string[] {
  return entries.slice(0, ROW_LIMIT).map((entry) => `| \`${cell(place(entry))}\` | ${cell(entry.rule ?? entry.test ?? "-")} | ${cell(entry.message)} | ${cell(entry.fix)} |`);
}

function failingSection(failing: FailingCheck): readonly string[] {
  return [
    `#### ${failing.check}`,
    "",
    ...(failing.url === "" ? [] : [`[logs](${failing.url})`, ""]),
    "| where | rule / test | message | fix |",
    "| --- | --- | --- | --- |",
    ...diagnosticRows(failing.diagnostics),
    ...(failing.diagnostics.length > ROW_LIMIT ? [`| ... | | ${String(failing.diagnostics.length - ROW_LIMIT)} more in the JSON | |`] : []),
    "",
  ];
}

export function renderComment(report: PrReport): string {
  const json = stringifyJson(report);
  const body = json.length > JSON_LIMIT ? `${json.slice(0, JSON_LIMIT)}\n...truncated; the artifact has the full JSON` : json;
  return [
    MARKER,
    `### Guardrails: ${report.verdict}`,
    "",
    `Head \`${report.pr.head.slice(0, 8)}\`. ${report.next}`,
    "",
    "| check | state |",
    "| --- | --- |",
    ...report.checks.map((check) => `| ${cell(check.name)} | ${check.state} |`),
    "",
    ...report.failing.flatMap(failingSection),
    "<details><summary>Diagnostics JSON</summary>",
    "",
    "```json",
    body.trimEnd(),
    "```",
    "",
    "</details>",
    "",
  ].join("\n");
}
