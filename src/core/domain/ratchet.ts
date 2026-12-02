import { isRecord } from "./json.js";

export interface Baseline {
  readonly version: 1;
  readonly rules: Readonly<Record<string, number>>;
  readonly coverage?: number;
}

export const EMPTY_BASELINE: Baseline = Object.freeze({ version: 1, rules: Object.freeze({}) });
export const BASELINE_PATH = ".guardrails/baseline.json";

export function parseBaseline(value: unknown): Baseline {
  const rules = isRecord(value) ? value["rules"] : null;
  if (!isRecord(rules)) return EMPTY_BASELINE;
  const coverage = isRecord(value) ? value["coverage"] : undefined;
  return {
    version: 1,
    rules: Object.fromEntries(Object.entries(rules).filter((entry): entry is [string, number] => typeof entry[1] === "number" && entry[1] > 0)),
    ...(typeof coverage === "number" && coverage > 0 ? { coverage } : {}),
  };
}

export function serializeBaseline(baseline: Baseline): string {
  const sorted = Object.fromEntries(Object.entries(baseline.rules).toSorted(([a], [b]) => a.localeCompare(b)));
  return `${JSON.stringify({ version: 1, rules: sorted, ...(baseline.coverage === undefined ? {} : { coverage: baseline.coverage }) }, null, 2)}\n`;
}

export interface RatchetInput {
  readonly baseline: Baseline;
  readonly counts: Readonly<Record<string, number>>;
  readonly warnRules: readonly string[];
}

export interface RatchetEntry {
  readonly rule: string;
  readonly count: number;
  readonly baseline: number;
}

export interface RatchetResult {
  readonly regressions: readonly RatchetEntry[];
  readonly tolerated: readonly RatchetEntry[];
  readonly promotable: readonly string[];
  readonly next: Baseline;
}

export function evaluateRatchet(input: RatchetInput): RatchetResult {
  const entries = input.warnRules.map((rule) => ({ rule, count: input.counts[rule] ?? 0, baseline: input.baseline.rules[rule] ?? 0 }));
  const regressions = entries.filter((entry) => entry.count > entry.baseline);
  const tolerated = entries.filter((entry) => entry.count > 0 && entry.count <= entry.baseline);
  const promotable = entries.filter((entry) => entry.count === 0).map((entry) => entry.rule);
  const lowered = Object.fromEntries(tolerated.map((entry) => [entry.rule, entry.count]));
  const untouched = Object.fromEntries(Object.entries(input.baseline.rules).filter(([rule]) => !input.warnRules.includes(rule)));
  return { regressions, tolerated, promotable, next: { version: 1, rules: { ...untouched, ...lowered }, ...(input.baseline.coverage === undefined ? {} : { coverage: input.baseline.coverage }) } };
}

export function baselineFromCounts(counts: Readonly<Record<string, number>>): Baseline {
  return { version: 1, rules: Object.fromEntries(Object.entries(counts).filter(([, count]) => count > 0)) };
}

export interface CoverageResult {
  readonly regression: { readonly floor: number; readonly measured: number } | null;
  readonly next: number | undefined;
}

const roundDown = (value: number): number => Math.floor(value * 100) / 100;

export function evaluateCoverage(floor: number | undefined, measured: number | null): CoverageResult {
  if (measured === null) return { regression: null, next: floor };
  if (floor !== undefined && measured < floor) return { regression: { floor, measured }, next: floor };
  const raised = roundDown(measured);
  return { regression: null, next: floor === undefined || raised > floor ? (raised > 0 ? raised : floor) : floor };
}

export const coverageLowered = (before: number | undefined, after: number | undefined): boolean => before !== undefined && (after === undefined || after < before);
