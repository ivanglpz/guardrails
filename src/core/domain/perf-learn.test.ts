import { describe, expect, it } from "vitest";
import type { HistoryRecord } from "./learn.js";
import { parseHistory } from "./learn.js";
import { median, proposeCiTiming, proposeNoisyRules, proposeSlowRules } from "./perf-learn.js";
import type { TimedStep } from "./perf-learn.js";

const record = (ruleMs: Readonly<Record<string, number>>, rules: Readonly<Record<string, number>> = {}): HistoryRecord => ({ at: "2026-01-01T00:00:00Z", rules, ruleMs });

describe("slow rules", () => {
  it("flags a rule that dominates ESLint time across enough checks", () => {
    const runs = [record({ "import/no-cycle": 80_000, "no-console": 300 }), record({ "import/no-cycle": 82_000, "no-console": 300 }), record({ "import/no-cycle": 81_000, "no-console": 320 })];
    const found = proposeSlowRules(runs);
    expect(found.map((item) => item.id)).toEqual(["import/no-cycle"]);
    expect(found[0]?.evidence[0]?.sample).toContain("100%");
  });

  it("stays quiet with too few timed checks or no dominant rule", () => {
    expect(proposeSlowRules([record({ a: 90_000 })])).toEqual([]);
    expect(proposeSlowRules([record({ a: 12_000, b: 12_000, c: 12_000 }), record({ a: 12_000, b: 12_000, c: 12_000 }), record({ a: 12_000, b: 12_000, c: 12_000 })])).toEqual([]);
  });
});

describe("noisy rules", () => {
  it("flags a large count that never went down", () => {
    const runs = [{ at: "a", rules: { r: 30 } }, { at: "b", rules: { r: 31 } }, { at: "c", rules: { r: 34 } }];
    expect(proposeNoisyRules(runs).map((item) => item.id)).toEqual(["r"]);
  });

  it("ignores rules that are improving or small", () => {
    expect(proposeNoisyRules([{ at: "a", rules: { r: 60 } }, { at: "b", rules: { r: 40 } }, { at: "c", rules: { r: 30 } }])).toEqual([]);
    expect(proposeNoisyRules([{ at: "a", rules: { r: 3 } }, { at: "b", rules: { r: 3 } }, { at: "c", rules: { r: 3 } }])).toEqual([]);
  });
});

describe("ci timing", () => {
  const run = (lint: number, check: number): readonly TimedStep[] => [
    { job: "check", step: "Set up job", ms: 1000 },
    { job: "check", step: "Run pnpm lint", ms: lint },
    { job: "check", step: "Run pnpm typecheck", ms: 22_000 },
    { job: "check", step: "Run pnpm exec guardrails check --json", ms: check },
    { job: "check", step: "Run pnpm test", ms: 25_000 },
  ];

  it("flags a dominant step and the work a check repeats", () => {
    const found = proposeCiTiming([run(227_000, 233_000), run(220_000, 230_000), run(230_000, 240_000)]);
    expect(found.map((item) => item.kind)).toEqual(["slow-ci-step", "slow-ci-step", "duplicate-work"]);
    expect(found.at(-1)?.id).toContain("Run pnpm lint");
  });

  it("reports nothing without runs or with fast steps", () => {
    expect(proposeCiTiming([])).toEqual([]);
    expect(proposeCiTiming([run(5000, 6000)])).toEqual([]);
  });
});

describe("history timing", () => {
  it("round-trips optional timings and median handles even sizes", () => {
    expect(parseHistory('{"at":"x","rules":{"a":1},"ruleMs":{"a":5},"phasesMs":{"eslint":9}}')).toEqual([{ at: "x", rules: { a: 1 }, ruleMs: { a: 5 }, phasesMs: { eslint: 9 } }]);
    expect(parseHistory('{"at":"x","rules":{}}')).toEqual([{ at: "x", rules: {} }]);
    expect(median([1, 3, 2, 4])).toBe(2.5);
    expect(median([])).toBe(0);
  });
});
