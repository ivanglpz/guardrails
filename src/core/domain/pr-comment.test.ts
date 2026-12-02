import { describe, expect, it } from "vitest";
import { renderComment } from "./pr-comment.js";
import type { PrReport } from "./pr-comment.js";
import { MARKER } from "./pr-loop.js";

const report: PrReport = {
  verdict: "fix",
  pr: { number: 7, url: "u", head: "abcdef123456", branch: "feat/x", base: "main" },
  attempts: { used: 0, left: 3, limit: 3 },
  checks: [{ name: "check", state: "fail", url: "https://x/logs" }],
  failing: [{ check: "check", url: "https://x/logs", diagnostics: [{ check: "check", file: "src/a.ts", line: 3, rule: "no-any", test: null, message: "a | b", fix: "use unknown" }] }],
  next: "Fix it.",
};

describe("renderComment", () => {
  it("starts with the marker so the comment can be found and updated", () => {
    const body = renderComment(report);
    expect(body.startsWith(MARKER)).toBe(true);
    expect(body).toContain("### Guardrails: fix");
    expect(body).toContain("`src/a.ts:3`");
    expect(body).toContain("a \\| b");
    expect(body).toContain("<details>");
  });

  it("caps the embedded JSON", () => {
    const big = { ...report, next: "x".repeat(50000) };
    expect(renderComment(big)).toContain("truncated");
  });
});
