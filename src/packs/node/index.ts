import { definePack } from "../../core/domain/pack-defaults.js";
import type { Detection } from "../../core/domain/pack.js";
import { VITEST_SPEC } from "../js-ts/domain/testing.js";
import { eslintConstraint } from "../js-ts/app/eslint-constraints.js";
import { fixesOf } from "../js-ts/domain/catalog-specs.js";
import { dependenciesOf, packageField } from "../js-ts/domain/profile.js";
import { NODE_SPECS } from "./domain/specs.js";

const SERVER_LIBRARIES: readonly string[] = ["express", "fastify", "koa", "hono", "@nestjs/core", "@hapi/hapi", "commander", "yargs", "citty", "cac"];

export const nodePack = definePack({
  id: "node",
  title: "Node backends and CLIs: env read only in config, process.exit only at the entry point, no shared mutable module state",
  extends: ["js-ts"],
  probe: { paths: [], json: [], text: [], tree: [] },
  detect: (facts): Detection => {
    const deps = dependenciesOf(facts);
    const library = SERVER_LIBRARIES.find((name) => deps.has(name));
    const bin = packageField(facts, "bin") !== undefined;
    const types = deps.has("@types/node");
    const evidence = [...(library === undefined ? [] : [library]), ...(bin ? ["package.json bin"] : []), ...(types ? ["@types/node"] : [])];
    return { confidence: library !== undefined || bin ? 1 : types ? 0.5 : 0, evidence };
  },
  profile: () => ({}),
  constraints: NODE_SPECS.map(eslintConstraint),
  fixes: fixesOf(NODE_SPECS),
  testing: VITEST_SPEC,
  describe: () => ["backend/CLI rules active"],
});

