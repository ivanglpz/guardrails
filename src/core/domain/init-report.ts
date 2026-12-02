import type { Change } from "./types.js";

export interface Blocked {
  readonly id: string;
  readonly reason: string;
  readonly fix: string;
}

export interface Applied {
  readonly id: string;
  readonly level: string;
  readonly notes: readonly string[];
}

export interface InitSummary {
  readonly packs: readonly string[];
  readonly applied: readonly Applied[];
  readonly alreadyInstalled: number;
  readonly notApplicable: number;
  readonly blocked: readonly Blocked[];
  readonly deferred: readonly Applied[];
  readonly debt: Readonly<Record<string, number>>;
  readonly errors: number;
  readonly install: string | null;
  readonly changes: readonly Change[];
  readonly backups: readonly string[];
}

export function debtTotal(debt: Readonly<Record<string, number>>): number {
  return Object.values(debt).reduce((sum, count) => sum + count, 0);
}

export function nextSteps(summary: InitSummary): readonly string[] {
  const debtRules = Object.entries(summary.debt).filter(([, count]) => count > 0).toSorted((a, b) => b[1] - a[1]);
  return [
    ...(summary.install === null ? [] : [`install the missing packages, then run \`guardrails init\` again: ${summary.install}`]),
    ...summary.blocked.map((item) => `${item.id}: ${item.fix}`),
    ...summary.deferred.flatMap((item) => item.notes),
    ...(summary.errors > 0 ? [`fix the ${String(summary.errors)} errors (type errors or violations of rules at error): \`guardrails check --json\``] : []),
    ...(debtRules.length > 0 ? [`pay down debt, biggest first: ${debtRules.slice(0, 5).map(([rule, count]) => `${rule} (${String(count)})`).join(", ")}. A rule moves to error on its own when it reaches 0.`] : []),
    "commit the result on a branch `type/kebab-case`, open a PR, and run `guardrails check --json` after every change",
    "apply the repo ruleset when the owner agrees: `sh .guardrails/github/branch-protection.sh` (init never runs it)",
  ];
}

export function renderInitText(summary: InitSummary, steps: readonly string[]): string {
  return [
    `packs: ${summary.packs.join(", ")}`,
    `installed ${String(summary.applied.length)} constraints (${String(summary.alreadyInstalled)} already there, ${String(summary.notApplicable)} not applicable)`,
    ...summary.applied.filter((item) => item.level === "warn").map((item) => `  warn: ${item.id} (baseline set, can only go down)`),
    ...summary.deferred.map((item) => `  deferred: ${item.id}`),
    ...summary.blocked.map((item) => `  blocked: ${item.id}: ${item.reason}`),
    `debt: ${String(debtTotal(summary.debt))} violations in ${String(Object.keys(summary.debt).length)} rules at warn; errors: ${String(summary.errors)}`,
    ...(summary.backups.length > 0 ? [`backups of edited files: ${summary.backups.join(", ")}`] : []),
    "next:",
    ...steps.map((step, index) => `  ${String(index + 1)}. ${step}`),
  ].join("\n");
}
