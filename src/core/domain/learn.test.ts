import { describe, expect, it } from "vitest";
import { parseHistory } from "./learn.js";

describe("history", () => {
  it("keeps optional timings and drops malformed lines", () => {
    expect(parseHistory('{"at":"x","rules":{"a":1},"ruleMs":{"a":5},"phasesMs":{"eslint":9}}\nnot json\n{"at":"y","rules":{}}')).toEqual([
      { at: "x", rules: { a: 1 }, ruleMs: { a: 5 }, phasesMs: { eslint: 9 } },
      { at: "y", rules: {} },
    ]);
    expect(parseHistory(null)).toEqual([]);
  });
});
