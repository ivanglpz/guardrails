import { describe, expect, it } from "vitest";
import { CORE_PROBE, hasPath, mergeProbes } from "./facts.js";
import type { Facts } from "./facts.js";
import { CONFIG_PATH, DEFAULT_CONFIG } from "./config.js";

describe("facts", () => {
  it("always reads the guardrails config", () => {
    expect(CORE_PROBE.json).toContain(CONFIG_PATH);
  });

  it("unions probes without repeating a path", () => {
    const merged = mergeProbes([CORE_PROBE, { paths: ["a", ".claude"], json: [], text: [], tree: [{ root: "src", depth: 2 }] }]);
    expect(merged.paths.filter((path) => path === ".claude")).toHaveLength(1);
    expect(merged.tree).toEqual([{ root: "src", depth: 2 }]);
  });

  it("answers whether a path was found", () => {
    const facts: Facts = { rootName: "x", topLevel: [], present: ["app"], json: {}, text: {}, tree: [], workflows: [], git: { isRepo: false, hooksPath: null, baseBranch: "main", originUrl: null }, config: DEFAULT_CONFIG, codeDirs: [] };
    expect(hasPath(facts, "app")).toBe(true);
    expect(hasPath(facts, "src")).toBe(false);
  });
});
