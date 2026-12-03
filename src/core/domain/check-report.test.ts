import { describe, expect, it } from "vitest";
import { prioritize, renderCheckText, summarize } from "./check-report.js";
import type { Diagnostic } from "./diagnostics.js";

const make = (tool: string, severity: "error" | "warn", index: number): Diagnostic => ({ file: `f${String(index)}.ts`, line: 1, column: 1, tool, rule: `${tool}/r`, message: "m", severity, fix: "x" });
const warnings = Array.from({ length: 1103 }, (_unused, index) => make("eslint", "warn", index));
const ratchet = make("ratchet", "error", 0);
const typeError = make("tsc", "error", 1);

describe("prioritize", () => {
  it("keeps the ratchet error even when the warnings overflow the limit", () => {
    const shown = prioritize([...warnings, typeError, ratchet], 200);
    expect(shown.items[0]).toBe(ratchet);
    expect(shown.items).toContain(typeError);
    expect(shown.items.length).toBe(200);
    expect(shown.truncated).toBe(true);
  });

  it("never truncates errors, even past the limit", () => {
    const errors = Array.from({ length: 5 }, (_unused, index) => make("tsc", "error", index));
    const shown = prioritize([...warnings, ...errors], 3);
    expect(shown.items).toEqual(errors);
    expect(shown.truncated).toBe(true);
  });

  it("does not truncate when everything fits", () => {
    expect(prioritize([typeError], 200)).toEqual({ items: [typeError], truncated: false });
  });

  it("shows the ratchet error in the text report with its rule, count and baseline", () => {
    const entry = { ...ratchet, message: "no-member-assignment 358 > baseline 357. Violations of a rule at warn can only go down." };
    const shown = prioritize([...warnings, entry], 200);
    const text = renderCheckText(shown.items, summarize([...warnings, entry]), shown.truncated, []);
    expect(text).toContain("no-member-assignment 358 > baseline 357");
    expect(text).toContain("errores");
  });
});
