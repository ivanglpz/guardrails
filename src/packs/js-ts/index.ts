import type { Detection, Pack, ToolAdapter } from "../../core/domain/pack.js";
import { addRuleJsTs } from "./app/add-rule.js";
import { analyzeJsTs, ratchetFromCounts } from "./app/analysis.js";
import { JS_TS_BOOTSTRAP } from "./app/bootstrap.js";
import { eslintConstraint, unusedDisableDirectives } from "./app/eslint-constraints.js";
import { exactDeps, pkgScripts, tsStrictMax } from "./app/project.js";
import { testsConstraint } from "./app/tests.js";
import { JS_TS_CI, JS_TS_COMMANDS } from "./domain/ci.js";
import { fixesOf, JS_TS_SPECS } from "./domain/catalog-specs.js";
import { jsTs } from "./domain/data.js";
import { JS_TS_SIGNALS } from "./domain/signals.js";
import { JS_TS_HOOKS } from "./domain/hooks.js";
import { JS_TS_PROBE, deriveJsTs, describeJsTs } from "./domain/profile.js";
import { packageRunCommand } from "./domain/profile-pure.js";
import { VITEST_SPEC } from "./domain/testing.js";

const script = (name: "lint" | "typecheck" | "test"): ToolAdapter["command"] => (profile) => {
  const data = jsTs(profile);
  return data.scripts[name] ? packageRunCommand(data.packageManager, name) : null;
};

const detect: Pack["detect"] = (facts): Detection => {
  const hasPackage = facts.json["package.json"] !== undefined;
  const hasTypescript = facts.json["tsconfig.json"] !== undefined;
  return {
    confidence: hasPackage ? (hasTypescript ? 1 : 0.6) : 0,
    evidence: [...(hasPackage ? ["package.json"] : []), ...(hasTypescript ? ["tsconfig.json"] : [])],
  };
};

export const jsTsPack: Pack = {
  id: "js-ts",
  title: "JavaScript and TypeScript: strict tsconfig, ESLint with the guardrails plugin, immutability, no any, no comments",
  extends: [],
  probe: JS_TS_PROBE,
  detect,
  profile: (facts) => ({ ...deriveJsTs(facts) }),
  constraints: [pkgScripts, tsStrictMax, ...JS_TS_SPECS.map(eslintConstraint), unusedDisableDirectives, exactDeps, testsConstraint],
  fixes: fixesOf(JS_TS_SPECS),
  signals: JS_TS_SIGNALS,
  tools: {
    linter: { id: "eslint", command: script("lint") },
    typecheck: { id: "tsc", command: script("typecheck") },
    formatter: null,
    test: { id: "vitest", command: script("test") },
  },
  commands: JS_TS_COMMANDS,
  ci: JS_TS_CI,
  hooks: { ...JS_TS_HOOKS, bootstrap: JS_TS_BOOTSTRAP },
  testing: VITEST_SPEC,
  analyze: analyzeJsTs,
  ratchet: ratchetFromCounts,
  addRule: addRuleJsTs,
  describe: (profile) => describeJsTs(jsTs(profile)),
};
