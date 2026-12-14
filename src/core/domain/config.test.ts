import { describe, expect, it } from "vitest";
import { DEFAULT_CONFIG, fillPattern, isDeclined, isIgnoredRule, normalizeLocation, parseConfig, parseEnvText, testsLocation } from "./config.js";

describe("parseConfig", () => {
  it("defaults to colocated tests and nothing ignored or declined", () => {
    expect(parseConfig(undefined)).toEqual(DEFAULT_CONFIG);
    expect(testsLocation(DEFAULT_CONFIG)).toEqual({ kind: "colocated" });
  });

  it("reads ignored rules, declined constraints (list or reasons), tests location and base branch", () => {
    const config = parseConfig({
      ignoreRules: ["react-hooks/exhaustive-deps", 3],
      declined: { "auto-merge": "the team merges by hand" },
      tests: { location: "mirror:tests/" },
      baseBranch: { pattern: "release/{EXPO_PUBLIC_VERSION}", from: ".env.version" },
    });
    expect(config.ignoreRules).toEqual(["react-hooks/exhaustive-deps"]);
    expect(isDeclined(config, "auto-merge")).toBe(true);
    expect(config.declined["auto-merge"]).toBe("the team merges by hand");
    expect(testsLocation(config)).toEqual({ kind: "mirror", dir: "tests" });
    expect(config.baseBranch).toEqual({ kind: "pattern", pattern: "release/{EXPO_PUBLIC_VERSION}", from: ".env.version" });
    expect(Object.keys(parseConfig({ declined: ["exact-deps", "tests"] }).declined)).toEqual(["exact-deps", "tests"]);
  });

  it("reads a base branch command and falls back to colocated for a bad location", () => {
    expect(parseConfig({ baseBranch: { command: "git describe" } }).baseBranch).toEqual({ kind: "command", command: "git describe" });
    expect(normalizeLocation("mirror:")).toBe("colocated");
    expect(normalizeLocation(7)).toBe("colocated");
  });
});

describe("ignored rules", () => {
  it("matches the rule and its ratchet diagnostic", () => {
    const config = parseConfig({ ignoreRules: ["guardrails/no-let"] });
    expect(isIgnoredRule(config, "guardrails/no-let")).toBe(true);
    expect(isIgnoredRule(config, "ratchet/guardrails/no-let")).toBe(true);
    expect(isIgnoredRule(config, "guardrails/no-enum")).toBe(false);
  });
});

describe("dynamic base branch", () => {
  it("parses env files and fills the pattern", () => {
    const vars = parseEnvText('# version\nEXPO_PUBLIC_VERSION="1.2.3"\nexport OTHER=x\n');
    expect(vars).toEqual({ EXPO_PUBLIC_VERSION: "1.2.3", OTHER: "x" });
    expect(fillPattern("release/{EXPO_PUBLIC_VERSION}", vars)).toBe("release/1.2.3");
    expect(fillPattern("release/{MISSING}", vars)).toBeNull();
  });
});
