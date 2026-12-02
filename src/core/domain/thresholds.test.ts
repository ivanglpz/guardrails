import { describe, expect, it } from "vitest";
import { THRESHOLDS } from "./thresholds.js";

describe("thresholds", () => {
  it("allows three repair attempts and explains why", () => {
    expect(THRESHOLDS.repairAttempts.value).toBe(3);
    expect(Object.values(THRESHOLDS).every((entry) => entry.why.length > 0)).toBe(true);
  });
});
