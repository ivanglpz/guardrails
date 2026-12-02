import { describe, expect, it } from "vitest";
import { JEST_EXPO_SPEC } from "./testing.js";

describe("jest-expo spec", () => {
  it("uses the jest-expo preset with json-summary coverage", () => {
    expect(JEST_EXPO_SPEC.packages).toContain("jest-expo");
    expect(JEST_EXPO_SPEC.script).toBe("jest --coverage");
    expect(JEST_EXPO_SPEC.config({ stack: {} } as never)).toContain("json-summary");
  });
});
