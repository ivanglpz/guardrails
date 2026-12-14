import { definePack } from "../../core/domain/pack-defaults.js";
import type { Detection } from "../../core/domain/pack.js";
import { VITEST_SPEC } from "../js-ts/domain/testing.js";
import { eslintConstraint } from "../js-ts/app/eslint-constraints.js";
import { fixesOf } from "../js-ts/domain/catalog-specs.js";
import { dependenciesOf, installedVersion } from "../js-ts/domain/profile.js";
import { hooksPluginOf } from "./domain/hooks-plugin.js";
import { detectCompiler } from "./domain/compiler.js";
import { reactOf } from "./domain/data.js";
import { REACT_SPECS } from "./domain/specs.js";

export const reactPack = definePack({
  id: "react",
  title: "React: rules of hooks, effects only in hooks, no state mutation, pure components, React Compiler and query conventions",
  extends: ["js-ts"],
  probe: { paths: ["node_modules/.bin/react-compiler"], json: ["node_modules/react/package.json", "node_modules/eslint-plugin-react-hooks/package.json", "app.json"], text: ["next.config.ts", "next.config.mjs", "next.config.js", "babel.config.js", "app.config.js", "app.config.ts", "app.config.mjs"], tree: [] },
  detect: (facts): Detection => {
    const deps = dependenciesOf(facts);
    return { confidence: deps.has("react") ? 1 : 0, evidence: deps.has("react") ? ["react dependency"] : [] };
  },
  profile: (facts) => {
    const deps = dependenciesOf(facts);
    return {
      version: installedVersion(facts, "react"),
      compiler: detectCompiler(deps, facts.text, facts.json["app.json"]),
      tanstackQuery: deps.has("@tanstack/react-query"),
      ...hooksPluginOf(deps, installedVersion(facts, "eslint-plugin-react-hooks")),
    };
  },
  constraints: REACT_SPECS.map(eslintConstraint),
  fixes: fixesOf(REACT_SPECS),
  testing: VITEST_SPEC,
  describe: (profile) => [`react ${reactOf(profile).version ?? "?"}, compiler ${reactOf(profile).compiler ? "on" : "off"}, tanstack query ${reactOf(profile).tanstackQuery ? "yes" : "no"}`],
});
