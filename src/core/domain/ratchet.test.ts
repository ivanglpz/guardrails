import { describe, expect, it } from "vitest";
import { coverageLowered, evaluateCoverage, evaluateRatchet, parseBaseline, serializeBaseline } from "./ratchet.js";

describe("coverage ratchet", () => {
  it("sets the floor on first measure and only raises it", () => {
    expect(evaluateCoverage(undefined, 71.239).next).toBe(71.23);
    expect(evaluateCoverage(70, 75.5)).toEqual({ regression: null, next: 75.5 });
    expect(evaluateCoverage(80, 80).next).toBe(80);
    expect(evaluateCoverage(undefined, null).next).toBeUndefined();
  });

  it("flags a drop below the floor and keeps the floor", () => {
    expect(evaluateCoverage(80, 79.9)).toEqual({ regression: { floor: 80, measured: 79.9 }, next: 80 });
  });

  it("detects a lowered or removed floor", () => {
    expect(coverageLowered(80, 70)).toBe(true);
    expect(coverageLowered(80, undefined)).toBe(true);
    expect(coverageLowered(80, 90)).toBe(false);
    expect(coverageLowered(undefined, 10)).toBe(false);
  });

  it("round-trips coverage through the baseline and keeps it when violations drop", () => {
    const baseline = parseBaseline({ rules: { a: 3 }, coverage: 64.5 });
    expect(parseBaseline(JSON.parse(serializeBaseline(baseline)) as unknown)).toEqual(baseline);
    const next = evaluateRatchet({ baseline, counts: { a: 2 }, warnRules: ["a"] }).next;
    expect(next).toEqual({ version: 1, rules: { a: 2 }, coverage: 64.5 });
  });
});
