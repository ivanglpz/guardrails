import { describe, expect, it } from "vitest";
import { DENY_BYPASS, hasCheckHook, withCheckHook, withDeny } from "./claude.js";
import { renderPluginIndex, wireConfigText } from "./eslint-infra.js";
import { missingStrictOptions } from "./project.js";
import { parseTscOutput } from "../lib/tsc.js";

describe("missingStrictOptions", () => {
  it("lists every option that is not at its strict value", () => {
    expect(missingStrictOptions({ strict: true })).toContain("noUncheckedIndexedAccess");
    expect(missingStrictOptions({ strict: true })).not.toContain("strict");
  });
});

describe("wireConfigText", () => {
  it("adds the import and spreads the config into defineConfig([", () => {
    const next = wireConfigText('import a from "a";\nexport default defineConfig([\n  a,\n]);\n');
    expect(next).toContain('import { guardrailsConfig } from "./eslint/guardrails/config.mjs";');
    expect(next).toContain("  ...guardrailsConfig,");
  });

  it("returns null when the config is not an exported array", () => {
    expect(wireConfigText("module.exports = {};")).toBeNull();
  });
});

describe("renderPluginIndex", () => {
  it("imports every rule file and registers it by id", () => {
    const index = renderPluginIndex(["b", "a"]);
    expect(index.indexOf('"a"')).toBeLessThan(index.indexOf('"b"'));
    expect(index).toContain('import * as rule0 from "./rules/a.mjs";');
  });
});

describe("claude settings", () => {
  it("adds the hook once", () => {
    const once = withCheckHook({});
    expect(hasCheckHook(once)).toBe(true);
    expect(withCheckHook(once)).toEqual(once);
  });

  it("merges the deny list without duplicates", () => {
    const merged = withDeny({ permissions: { deny: [DENY_BYPASS[0], "Bash(rm -rf *)"] } });
    const deny = (merged["permissions"] as { deny: string[] }).deny;
    expect(deny.filter((entry) => entry === DENY_BYPASS[0])).toHaveLength(1);
    expect(deny).toContain("Bash(rm -rf *)");
  });
});

describe("parseTscOutput", () => {
  it("parses file, position, code and message", () => {
    expect(parseTscOutput("src/a.ts(3,5): error TS2322: Type 'x' is not assignable.")).toEqual([
      { file: "src/a.ts", line: 3, column: 5, code: "TS2322", message: "Type 'x' is not assignable." },
    ]);
  });
});
