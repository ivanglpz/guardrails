import { describe, expect, it } from "vitest";
import { COVERAGE_LOWERED_RULE, COVERAGE_RULE, MISSING_TEST_RULE, coverageDiagnostic, loweredDiagnostic, missingTestDiagnostic } from "./pr-diagnostics.js";

describe("pr diagnostics", () => {
  it("tells the agent which test file to create", () => {
    const item = missingTestDiagnostic("src/lib/a.ts");
    expect(item.rule).toBe(MISSING_TEST_RULE);
    expect(item.fix).toContain("src/lib/a.test.ts");
  });

  it("explains the coverage floor", () => {
    expect(coverageDiagnostic(80, 70, ".guardrails/baseline.json").rule).toBe(COVERAGE_RULE);
    expect(loweredDiagnostic(80, undefined, ".guardrails/baseline.json").rule).toBe(COVERAGE_LOWERED_RULE);
    expect(loweredDiagnostic(80, 70, "f").message).toContain("70%");
  });
});
