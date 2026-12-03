import { describe, expect, it } from "vitest";
import { failingReasons, ratchetDiagnostic, topRules } from "./report.js";

describe("ratchet diagnostic", () => {
  it("prints the rule, the count and the baseline", () => {
    const diagnostic = ratchetDiagnostic({ rule: "no-member-assignment", count: 358, baseline: 357 });
    expect(diagnostic.message).toContain("no-member-assignment 358 > baseline 357");
    expect(diagnostic.severity).toBe("error");
    expect(diagnostic.rule).toBe("ratchet/no-member-assignment");
  });
});

describe("report helpers", () => {
  it("lists the failing reasons", () => {
    expect(failingReasons({ errors: 0, regressions: [], disablesWithoutReason: 0, typeErrors: null })).toEqual([]);
    expect(failingReasons({ errors: 2, regressions: ["a 2 > baseline 1"], disablesWithoutReason: 0, typeErrors: 1 })).toEqual(["2 lint errors", "ratchet: a 2 > baseline 1", "1 type errors"]);
  });

  it("ranks rules by count", () => {
    const violation = (rule: string) => ({ file: "a.ts", line: 1, column: 1, rule, message: "m", severity: "warn" as const });
    expect(topRules([violation("a"), violation("b"), violation("b")])[0]).toEqual({ rule: "b", count: 2 });
  });
});
