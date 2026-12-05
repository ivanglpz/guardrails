import { THRESHOLDS } from "./thresholds.js";

export interface Signal {
  readonly pattern: string;
  readonly constraint: string;
}

export interface HistoryRecord {
  readonly at: string;
  readonly rules: Readonly<Record<string, number>>;
  readonly ruleMs?: Readonly<Record<string, number>>;
  readonly phasesMs?: Readonly<Record<string, number>>;
}

export interface Evidence {
  readonly source: "check-history" | "fix-commits" | "reviews" | "ci" | "baseline" | "ci-timing";
  readonly count: number;
  readonly sample: string;
}

export interface Proposal {
  readonly kind: "install-constraint" | "recurring-violation" | "pay-debt" | "slow-rule" | "noisy-rule" | "slow-ci-step" | "duplicate-work";
  readonly id: string;
  readonly evidence: readonly Evidence[];
  readonly command: string;
}

export const HISTORY_PATH = ".guardrails/history.jsonl";
export const HISTORY_LIMIT = 200;
export const RECURRING_MIN_RUNS = THRESHOLDS.recurringRuns.value;

export function parseHistory(text: string | null): readonly HistoryRecord[] {
  return (text ?? "").split("\n").flatMap((line) => {
    if (line.trim() === "") return [];
    const parsed: unknown = safeParse(line);
    if (!isRecord(parsed) || typeof parsed["at"] !== "string" || !isRecord(parsed["rules"])) return [];
    const ruleMs = isRecord(parsed["ruleMs"]) ? { ruleMs: numericRecord(parsed["ruleMs"]) } : {};
    const phasesMs = isRecord(parsed["phasesMs"]) ? { phasesMs: numericRecord(parsed["phasesMs"]) } : {};
    return [{ at: parsed["at"], rules: numericRecord(parsed["rules"]), ...ruleMs, ...phasesMs }];
  });
}

function isRecord(value: unknown): value is Readonly<Record<string, unknown>> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function safeParse(line: string): unknown {
  try {
    return JSON.parse(line);
  } catch {
    return null;
  }
}

function numericRecord(value: Readonly<Record<string, unknown>>): Readonly<Record<string, number>> {
  return Object.fromEntries(Object.entries(value).filter((entry): entry is [string, number] => typeof entry[1] === "number"));
}

export function appendHistory(records: readonly HistoryRecord[], next: HistoryRecord): readonly HistoryRecord[] {
  return [...records, next].slice(-HISTORY_LIMIT);
}

export function serializeHistory(records: readonly HistoryRecord[]): string {
  return `${records.map((record) => JSON.stringify(record)).join("\n")}\n`;
}

export function recurringRules(records: readonly HistoryRecord[]): readonly { readonly rule: string; readonly runs: number }[] {
  const names = [...new Set(records.flatMap((record) => Object.keys(record.rules)))];
  return names
    .map((rule) => ({ rule, runs: records.filter((record) => (record.rules[rule] ?? 0) > 0).length }))
    .filter((entry) => entry.runs >= RECURRING_MIN_RUNS)
    .toSorted((a, b) => b.runs - a.runs);
}

export function tally(texts: readonly string[], signals: readonly Signal[]): Readonly<Record<string, { readonly count: number; readonly sample: string }>> {
  return signals.reduce<Readonly<Record<string, { readonly count: number; readonly sample: string }>>>((acc, signal) => {
    const pattern = new RegExp(signal.pattern, "i");
    const hits = texts.filter((text) => pattern.test(text));
    if (hits.length === 0) return acc;
    const before = acc[signal.constraint];
    return { ...acc, [signal.constraint]: { count: (before?.count ?? 0) + hits.length, sample: before?.sample ?? (hits[0] ?? "").slice(0, 120) } };
  }, {});
}

export function proposeInstalls(sources: readonly { readonly source: Evidence["source"]; readonly tallies: ReturnType<typeof tally> }[], pending: ReadonlySet<string>): readonly Proposal[] {
  const ids = [...new Set(sources.flatMap((entry) => Object.keys(entry.tallies)))].filter((id) => pending.has(id));
  return ids
    .map((id) => ({
      kind: "install-constraint" as const,
      id,
      command: `guardrails apply ${id}`,
      evidence: sources.flatMap((entry) => {
        const found = entry.tallies[id];
        return found === undefined ? [] : [{ source: entry.source, count: found.count, sample: found.sample }];
      }),
    }))
    .toSorted((a, b) => total(b.evidence) - total(a.evidence));
}

export const total = (evidence: readonly Evidence[]): number => evidence.reduce((sum, item) => sum + item.count, 0);

export function proposeRecurring(records: readonly HistoryRecord[]): readonly Proposal[] {
  return recurringRules(records).map((entry) => ({
    kind: "recurring-violation" as const,
    id: entry.rule,
    command: `guardrails add-rule <name> --from "<the correction you were given for ${entry.rule}>" --selector "<esquery>" --bad "<code>" --good "<code>"`,
    evidence: [{ source: "check-history" as const, count: entry.runs, sample: `${entry.rule} appeared in ${String(entry.runs)} of the last ${String(records.length)} checks` }],
  }));
}

export function proposeDebt(debt: Readonly<Record<string, number>>): readonly Proposal[] {
  return Object.entries(debt)
    .filter(([, count]) => count > 0)
    .toSorted((a, b) => b[1] - a[1])
    .map(([rule, count]) => ({ kind: "pay-debt" as const, id: rule, command: `guardrails check --json`, evidence: [{ source: "baseline" as const, count, sample: `${rule}: ${String(count)} violations in the baseline` }] }));
}
