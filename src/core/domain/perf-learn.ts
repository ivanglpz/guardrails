import { THRESHOLDS } from "./thresholds.js";
import { RECURRING_MIN_RUNS } from "./learn.js";
import type { HistoryRecord, Proposal } from "./learn.js";

export interface TimedStep {
  readonly job: string;
  readonly step: string;
  readonly ms: number;
}

const SETUP_STEP = /^(set up job|complete job|post run|run actions\/)/i;
const LINT_STEP = /\blint\b|eslint/i;
const CHECK_STEP = /guardrails\s+(?:check|self-check)/i;

export function median(values: readonly number[]): number {
  const sorted = values.toSorted((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length === 0 ? 0 : sorted.length % 2 === 1 ? (sorted[mid] ?? 0) : ((sorted[mid - 1] ?? 0) + (sorted[mid] ?? 0)) / 2;
}

const seconds = (ms: number): string => `${String(Math.round(ms / 1000))}s`;

function ruleMedians(records: readonly HistoryRecord[]): Readonly<Record<string, number>> {
  const timed = records.filter((record) => record.ruleMs !== undefined);
  const names = [...new Set(timed.flatMap((record) => Object.keys(record.ruleMs ?? {})))];
  return Object.fromEntries(names.map((rule) => [rule, median(timed.map((record) => record.ruleMs?.[rule] ?? 0))]));
}

export function proposeSlowRules(records: readonly HistoryRecord[]): readonly Proposal[] {
  const timedRuns = records.filter((record) => record.ruleMs !== undefined).length;
  if (timedRuns < RECURRING_MIN_RUNS) return [];
  const medians = ruleMedians(records);
  const sum = Object.values(medians).reduce((acc, ms) => acc + ms, 0);
  return Object.entries(medians)
    .filter(([, ms]) => ms >= THRESHOLDS.slowRuleMs.value && sum > 0 && ms / sum >= THRESHOLDS.slowShare.value)
    .toSorted((a, b) => b[1] - a[1])
    .map(([rule, ms]) => ({
      kind: "slow-rule" as const,
      id: rule,
      command: `Measure with \`TIMING=10 eslint .\`, then scope ${rule} with \`files\`, give it a cheaper implementation, or discuss it with the user: never turn it off to save time.`,
      evidence: [{ source: "check-history" as const, count: Math.round(ms), sample: `${rule} takes ${seconds(ms)} (${String(Math.round((ms / sum) * 100))}% of ESLint time, median of ${String(timedRuns)} checks)` }],
    }));
}

function series(records: readonly HistoryRecord[], rule: string): readonly number[] {
  return records.map((record) => record.rules[rule] ?? 0).filter((count) => count > 0);
}

export function proposeNoisyRules(records: readonly HistoryRecord[]): readonly Proposal[] {
  const names = [...new Set(records.flatMap((record) => Object.keys(record.rules)))];
  return names
    .map((rule) => ({ rule, counts: series(records, rule) }))
    .filter(({ counts }) => counts.length >= RECURRING_MIN_RUNS && (counts.at(-1) ?? 0) >= THRESHOLDS.noisyCount.value && (counts.at(-1) ?? 0) >= (counts[0] ?? 0))
    .toSorted((a, b) => (b.counts.at(-1) ?? 0) - (a.counts.at(-1) ?? 0))
    .map(({ rule, counts }) => ({
      kind: "noisy-rule" as const,
      id: rule,
      command: `Fix ${rule} in batches, or discuss with the user whether the rule or its scope is wrong: never lower it from error to warn.`,
      evidence: [{ source: "check-history" as const, count: counts.at(-1) ?? 0, sample: `${rule} has ${String(counts.at(-1) ?? 0)} violations and has not gone down over ${String(counts.length)} checks` }],
    }));
}

function stepMedians(runs: readonly (readonly TimedStep[])[]): readonly TimedStep[] {
  const keys = [...new Set(runs.flatMap((run) => run.map((step) => `${step.job}\0${step.step}`)))];
  return keys.map((key) => {
    const [job = "", step = ""] = key.split("\0");
    return { job, step, ms: median(runs.flatMap((run) => run.filter((item) => item.job === job && item.step === step).map((item) => item.ms))) };
  });
}

function jobTotals(steps: readonly TimedStep[]): Readonly<Record<string, number>> {
  return steps.reduce<Readonly<Record<string, number>>>((acc, step) => ({ ...acc, [step.job]: (acc[step.job] ?? 0) + step.ms }), {});
}

export function proposeCiTiming(runs: readonly (readonly TimedStep[])[]): readonly Proposal[] {
  if (runs.length === 0) return [];
  const steps = stepMedians(runs).filter((step) => !SETUP_STEP.test(step.step));
  const totals = jobTotals(steps);
  const slow = steps
    .filter((step) => step.ms >= THRESHOLDS.slowStepMs.value && step.ms / Math.max(totals[step.job] ?? 1, 1) >= THRESHOLDS.slowShare.value)
    .toSorted((a, b) => b.ms - a.ms)
    .map((step) => ({
      kind: "slow-ci-step" as const,
      id: `${step.job}: ${step.step}`,
      command: `Find what dominates "${step.step}" (for lint: TIMING=10 eslint .), then fix the cost without dropping the check: native replacement, scope, threads or a cache.`,
      evidence: [{ source: "ci-timing" as const, count: Math.round(step.ms), sample: `${step.step} takes ${seconds(step.ms)} (${String(Math.round((step.ms / Math.max(totals[step.job] ?? 1, 1)) * 100))}% of job ${step.job}, median of ${String(runs.length)} runs)` }],
    }));
  return [...slow, ...duplicateWork(steps)];
}

function duplicateWork(steps: readonly TimedStep[]): readonly Proposal[] {
  const jobs = [...new Set(steps.map((step) => step.job))];
  return jobs.flatMap((job) => {
    const inJob = steps.filter((step) => step.job === job);
    const check = inJob.find((step) => CHECK_STEP.test(step.step));
    const lints = inJob.filter((step) => LINT_STEP.test(step.step) && !CHECK_STEP.test(step.step) && step.ms >= THRESHOLDS.slowStepMs.value / 2);
    if (check === undefined || lints.length === 0) return [];
    const wasted = lints.reduce((sum, step) => sum + step.ms, 0);
    return [
      {
        kind: "duplicate-work" as const,
        id: `${job}: ${lints.map((step) => step.step).join(", ")}`,
        command: "`guardrails check` already runs ESLint and tsc: drop the separate lint and typecheck steps (the generated workflow does) or run `guardrails check` once and share the result.",
        evidence: [{ source: "ci-timing" as const, count: Math.round(wasted), sample: `${lints.map((step) => step.step).join(", ")} repeat work done by "${check.step}": ${seconds(wasted)} per run` }],
      },
    ];
  });
}
