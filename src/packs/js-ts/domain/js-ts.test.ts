import { DEFAULT_CONFIG } from "../../../core/domain/config.js";
import { describe, expect, it } from "vitest";
import { missingStrictOptions } from "./ts-options.js";
import { findDisableDirectives } from "./disables.js";
import { renderPluginIndex, wireConfigText } from "./eslint-state.js";
import { parseTscOutput } from "./diagnostics-js.js";
import { renderRule, renderRuleTest } from "./rule-templates.js";
import { JS_TS_CI } from "./ci.js";
import { boundaryOptions, sampleFile } from "./catalog-specs.js";
import { EMPTY_JS_TS } from "./data.js";
import type { Profile } from "../../../core/domain/types.js";

const profile: Profile = {
  version: 2,
  name: "demo",
  packs: [{ id: "js-ts", confidence: 1, evidence: [] }],
  stack: { "js-ts": { ...EMPTY_JS_TS, packageManager: "pnpm", scripts: { lint: true, typecheck: true, test: true, build: true }, exactDeps: { ok: true, loose: [], script: true } } },
  git: { isRepo: true, hooksPath: null, baseBranch: "main", remote: null },
  config: DEFAULT_CONFIG,
  ci: { github: false, workflows: [] },
  claude: { dir: false, settings: false },
  agentsMd: false,
};

describe("strict options and tsc output", () => {
  it("lists missing strict options", () => {
    expect(missingStrictOptions({ strict: true })).toContain("noUncheckedIndexedAccess");
  });

  it("parses tsc diagnostics", () => {
    expect(parseTscOutput("src/a.ts(3,5): error TS2322: Type 'x' is not assignable.")).toEqual([{ file: "src/a.ts", line: 3, column: 5, code: "TS2322", message: "Type 'x' is not assignable." }]);
  });
});

describe("eslint wiring", () => {
  it("adds the import and spreads the config", () => {
    const next = wireConfigText('import a from "a";\nexport default defineConfig([\n  a,\n]);\n');
    expect(next).toContain('import { guardrailsConfig } from "./eslint/guardrails/config.mjs";');
    expect(next).toContain("  ...guardrailsConfig,");
    expect(wireConfigText("module.exports = {};")).toBeNull();
  });

  it("registers every rule file by id", () => {
    const index = renderPluginIndex(["b", "a"]);
    expect(index.indexOf('"a"')).toBeLessThan(index.indexOf('"b"'));
  });
});

describe("disable directives", () => {
  it("separates directives with and without a reason", () => {
    expect(findDisableDirectives("// eslint-disable-next-line no-console\n// eslint-disable-next-line no-console -- needed here\n/* eslint-disable no-console */")).toEqual([
      { line: 1, hasReason: false },
      { line: 2, hasReason: true },
      { line: 3, hasReason: false },
    ]);
  });
});

describe("disable directives in strings", () => {
  it("ignores directives that only appear inside string literals", () => {
    expect(findDisableDirectives('const probe = "// eslint-disable-next-line no-console";')).toEqual([]);
  });
});

describe("rule templates", () => {
  const spec = { name: "no-fetch", message: 'Use the "service" layer', selector: "CallExpression[callee.name='fetch']", bad: "fetch(u);", good: "getUser(1);" };

  it("embeds message and selector as JSON strings and marks skeletons", () => {
    expect(renderRule(spec)).toContain(JSON.stringify(spec.selector));
    expect(renderRule({ ...spec, selector: null })).toContain("IMPLEMENTED = false");
    expect(renderRuleTest(spec)).toContain('messageId: "violation"');
  });
});

describe("js-ts CI contribution", () => {
  it("runs the exact-deps script, then lint, typecheck, test and build", () => {
    expect(JS_TS_CI.steps(profile)).toEqual([
      "      - run: node scripts/check-exact-deps.mjs",
      "      - run: pnpm run lint",
      "      - run: pnpm run typecheck",
      "      - run: pnpm run test",
      "      - run: pnpm run build",
    ]);
  });

  it("needs a pinned pnpm version before generating the workflow", () => {
    expect(JS_TS_CI.preflight(profile)?.code).toBe("unsupported-config");
  });

  it("declares the npm ecosystem for Dependabot", () => {
    expect(JS_TS_CI.dependabot(profile)).toEqual([{ ecosystem: "npm", directory: "/" }]);
  });
});

describe("sampleFile", () => {
  it("turns a glob into a concrete path the glob matches", () => {
    expect(sampleFile("**/app/**/route.{ts,tsx}")).toBe("app/route.ts");
    expect(sampleFile("**/pages/api/**/*.{ts,tsx}")).toBe("pages/api/__guardrails_probe__.ts");
  });
});

describe("boundaryOptions", () => {
  const layered: Profile = { ...profile, stack: { "js-ts": { ...EMPTY_JS_TS, paths: { ...EMPTY_JS_TS.paths, layerRoots: ["src/core", "src/packs/js-ts"] }, layerRules: [{ files: "^src/core/", source: "^src/packs/", message: "no packs" }] } } };

  it("keeps domain pure and infra below app across every layer root, plus the custom rules", () => {
    const entries = boundaryOptions(layered)[0] as readonly { files: string }[];
    expect(entries.map((entry) => entry.files)).toEqual(["^(src/core|src/packs/js-ts)/domain/", "^(src/core|src/packs/js-ts)/infra/", "^src/core/"]);
  });
});
