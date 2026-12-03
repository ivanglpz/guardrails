import { describe, expect, it } from "vitest";
import type { PackAnalysis } from "./pack.js";
import { cacheable, cacheDirFor, inScope, mergeNodeOptions, normalizeScope, parseLockInfo, parseStoredResults, positiveInt, renderLockInfo, scopeItems, waitingMessage } from "./perf.js";

const stored: PackAnalysis = { pack: "js-ts", ran: true, diagnostics: [], skipped: [], metrics: {}, failing: [], debt: {}, lines: [], missingFix: null, phasesMs: {} };

describe("limits from the environment", () => {
  it("accepts positive integers and falls back otherwise", () => {
    expect(positiveInt("3", 1)).toBe(3);
    expect(positiveInt("2.9", 1)).toBe(2);
    expect(positiveInt(undefined, 1)).toBe(1);
    expect(positiveInt("", 5)).toBe(5);
    expect(positiveInt("0", 1)).toBe(1);
    expect(positiveInt("abc", 7)).toBe(7);
  });

  it("caps child memory without overriding an explicit cap", () => {
    expect(mergeNodeOptions(undefined, 2048)).toBe("--max-old-space-size=2048");
    expect(mergeNodeOptions("--enable-source-maps", 1024)).toBe("--enable-source-maps --max-old-space-size=1024");
    expect(mergeNodeOptions("--max-old-space-size=512", 2048)).toBe("--max-old-space-size=512");
  });

  it("keeps the cache outside the repo", () => {
    expect(cacheDirFor({ override: "/tmp/x", xdg: "/xdg", home: "/home/a", platform: "linux" })).toBe("/tmp/x");
    expect(cacheDirFor({ override: undefined, xdg: "/xdg", home: "/home/a", platform: "linux" })).toBe("/xdg/guardrails");
    expect(cacheDirFor({ override: undefined, xdg: undefined, home: "/home/a", platform: "linux" })).toBe("/home/a/.cache/guardrails");
    expect(cacheDirFor({ override: undefined, xdg: undefined, home: "/Users/a", platform: "darwin" })).toBe("/Users/a/Library/Caches/guardrails");
  });
});

describe("path scope", () => {
  it("normalizes relative and absolute paths", () => {
    expect(normalizeScope("/repo", ["./src/a.ts", "/repo/src/b/", "src/a.ts", "."])).toEqual(["src/a.ts", "src/b"]);
    expect(normalizeScope("/repo", [])).toEqual([]);
  });

  it("matches files and folders, not siblings that share a prefix", () => {
    expect(inScope("src/a.ts", ["src/a.ts"])).toBe(true);
    expect(inScope("src/b/c.ts", ["src/b"])).toBe(true);
    expect(inScope("src/bb/c.ts", ["src/b"])).toBe(false);
    expect(inScope("anything.ts", [])).toBe(true);
  });

  it("filters diagnostics by path", () => {
    const items = [{ file: "src/a.ts" }, { file: "src/b/x.ts" }, { file: "package.json" }];
    expect(scopeItems(items, ["src/b"])).toEqual([{ file: "src/b/x.ts" }]);
    expect(scopeItems(items, [])).toEqual(items);
  });
});

describe("lock info", () => {
  it("round-trips and rejects garbage", () => {
    const info = { pid: 42, repo: "/repo", startedAt: 1 };
    expect(parseLockInfo(renderLockInfo(info))).toEqual(info);
    expect(parseLockInfo("not json")).toBeNull();
    expect(parseLockInfo('{"pid":"x"}')).toBeNull();
  });

  it("names the repo being waited for", () => {
    expect(waitingMessage({ pid: 1, repo: "/a", startedAt: 0 }, "/b")).toBe("guardrails: otra corrida en curso en /a, esperando");
    expect(waitingMessage(null, "/b")).toBe("guardrails: otra corrida en curso en /b, esperando");
  });
});

describe("stored results", () => {
  it("accepts complete analyses and rejects broken ones", () => {
    expect(parseStoredResults([stored])).toEqual([stored]);
    expect(parseStoredResults([])).toBeNull();
    expect(parseStoredResults([{ pack: "js-ts" }])).toBeNull();
    expect(parseStoredResults("nope")).toBeNull();
  });

  it("caches only runs where every tool ran", () => {
    expect(cacheable([stored])).toBe(true);
    expect(cacheable([stored, { ...stored, pack: "node", ran: false }])).toBe(true);
    expect(cacheable([stored, { ...stored, pack: "node", ran: false, skipped: [{ tool: "x", reason: "missing" }] }])).toBe(false);
    expect(cacheable([{ ...stored, ran: false }])).toBe(false);
    expect(cacheable([])).toBe(false);
  });
});
