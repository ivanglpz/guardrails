import { describe, expect, it } from "vitest";
import { cleanLog, parseLog, relativePath } from "./log-parse.js";

const stamp = (line: string): string => `check\tRun tests\t2026-12-01T10:00:00.0000000Z ${line}`;

describe("cleanLog", () => {
  it("drops gh prefixes, timestamps and ANSI colors", () => {
    const raw = ["check\tRun\t2026-12-01T10:00:00.1Z hello", "2026-12-01T10:00:01.2Z \u001b[31mred\u001b[0m"].join("\n");
    expect(cleanLog(raw)).toEqual(["hello", "red"]);
    expect(relativePath("/home/runner/work/app/app/src/a.ts")).toBe("src/a.ts");
  });
});

describe("parseLog", () => {
  it("reads guardrails check JSON diagnostics with their fix", () => {
    const json = JSON.stringify({ ok: false, command: "check", diagnostics: [{ file: "src/a.ts", line: 3, rule: "no-any", message: "any", fix: "use unknown" }] }, null, 2);
    const raw = json.split("\n").map(stamp).join("\n");
    expect(parseLog("check", raw)).toEqual([{ check: "check", file: "src/a.ts", line: 3, rule: "no-any", test: null, message: "any", fix: "use unknown" }]);
  });

  it("reads self-check nested diagnostics", () => {
    const json = JSON.stringify({ ok: false, command: "self-check", check: { diagnostics: [{ file: "b.ts", line: 1, rule: "r", message: "m", fix: "f" }] } }, null, 2);
    expect(parseLog("check", json)).toHaveLength(1);
  });

  it("reads tsc errors in both formats", () => {
    const raw = ["src/a.ts(10,5): error TS2322: Type 'string' is not assignable to type 'number'.", "src/b.ts:7:1 - error TS2304: Cannot find name 'x'."].join("\n");
    const found = parseLog("typecheck", raw);
    expect(found.map((entry) => [entry.file, entry.line, entry.rule])).toEqual([["src/a.ts", 10, "TS2322"], ["src/b.ts", 7, "TS2304"]]);
  });

  it("reads eslint stylish output with runner paths made relative", () => {
    const raw = ["/home/runner/work/app/app/src/a.ts", "  4:7  error  'x' is assigned a value but never used  @typescript-eslint/no-unused-vars", "  9:1  warning  Unexpected console  no-console", "", "2 problems"].join("\n");
    const found = parseLog("lint", raw);
    expect(found.map((entry) => [entry.file, entry.line, entry.rule])).toEqual([["src/a.ts", 4, "@typescript-eslint/no-unused-vars"], ["src/a.ts", 9, "no-console"]]);
  });

  it("reads a vitest failure with test name, message and location", () => {
    const raw = [" FAIL  src/price.test.ts > price > adds tax", "AssertionError: expected 110 to be 120", " ❯ src/price.test.ts:12:20", "", " Test Files  1 failed"].join("\n");
    expect(parseLog("check", raw)).toMatchObject([{ file: "src/price.test.ts", line: 12, test: "price > adds tax", message: "AssertionError: expected 110 to be 120" }]);
  });

  it("reads a jest failure", () => {
    const raw = ["FAIL src/cart.test.ts", "  ● cart › empties", "", "    expect(received).toBe(expected)", "", "      at Object.<anonymous> (src/cart.test.ts:8:22)"].join("\n");
    expect(parseLog("check", raw)).toMatchObject([{ file: "src/cart.test.ts", line: 8, test: "cart › empties" }]);
  });

  it("falls back to the error annotations, then to the tail", () => {
    expect(parseLog("build", "x\n##[error]Process completed with exit code 1.")[0]?.message).toBe("Process completed with exit code 1.");
    expect(parseLog("build", "a\nb")[0]?.message).toBe("a | b");
    expect(parseLog("build", "")[0]?.message).toBe("the check failed without output");
  });
});
