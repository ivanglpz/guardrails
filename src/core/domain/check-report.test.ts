import { describe, expect, it } from "vitest";
import { renderCheckText, selectShown, summarize } from "./check-report.js";
import type { Diagnostic } from "./diagnostics.js";

const diag = (over: Partial<Diagnostic>): Diagnostic => ({ file: "a.ts", line: 1, column: 1, rule: "r/x", message: "m", severity: "warn", tool: "eslint", fix: "f", ...over });
const ratchet = diag({ file: "rules.json", line: 0, column: 0, tool: "ratchet", rule: "ratchet/no-member-assignment", message: "no-member-assignment 358 > baseline 357. Violations can only go down.", severity: "error" });

describe("selectShown", () => {
  const warns = Array.from({ length: 50 }, (_, index) => diag({ line: index }));

  it("keeps errors and ratchet first and never truncates them", () => {
    const result = selectShown([...warns, ratchet, diag({ severity: "error", rule: "r/e" })], 5);
    expect(result.items.slice(0, 2).map((item) => item.rule)).toEqual(["ratchet/no-member-assignment", "r/e"]);
    expect(result.items).toHaveLength(5);
    expect(result.truncated).toBe(true);
  });

  it("keeps every priority diagnostic even above the limit", () => {
    const errors = Array.from({ length: 8 }, () => ratchet);
    const result = selectShown([...warns, ...errors], 3);
    expect(result.items).toHaveLength(8);
    expect(result.truncated).toBe(true);
  });

  it("does not truncate under the limit", () => {
    expect(selectShown([ratchet, ...warns.slice(0, 2)], 10)).toMatchObject({ truncated: false });
  });
});

describe("renderCheckText", () => {
  it("prints the ratchet rule, count and baseline", () => {
    const all = [...Array.from({ length: 10 }, () => diag({})), ratchet];
    const shown = selectShown(all, 3);
    const text = renderCheckText(shown.items, summarize(all), shown.truncated, []);
    expect(text).toContain("ratchet: no-member-assignment 358 > baseline 357");
    expect(text).toContain("ratchet/no-member-assignment");
  });
});
