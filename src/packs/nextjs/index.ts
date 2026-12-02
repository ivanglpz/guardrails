import { definePack } from "../../core/domain/pack-defaults.js";
import type { Detection } from "../../core/domain/pack.js";
import { VITEST_SPEC } from "../js-ts/domain/testing.js";
import { eslintConstraint } from "../js-ts/app/eslint-constraints.js";
import { fixesOf } from "../js-ts/domain/catalog-specs.js";
import { dependenciesOf, installedVersion } from "../js-ts/domain/profile.js";
import { nextOf } from "./domain/data.js";
import { NEXTJS_SPECS } from "./domain/specs.js";
import { nextData } from "./domain/profile.js";

export const nextjsPack = definePack({
  id: "nextjs",
  title: "Next.js (App and Pages Router): server/client boundary, no unnecessary 'use client', thin routes, thin API routes",
  extends: ["react"],
  probe: { paths: ["app", "pages", "src/app", "src/pages", "next.config.ts", "next.config.mjs", "next.config.js"], json: ["node_modules/next/package.json"], text: [], tree: [] },
  detect: (facts): Detection => {
    const present = dependenciesOf(facts).has("next");
    return { confidence: present ? 1 : 0, evidence: present ? ["next dependency"] : [] };
  },
  profile: (facts) => ({ ...nextData(facts, installedVersion(facts, "next")) }),
  constraints: NEXTJS_SPECS.map(eslintConstraint),
  fixes: fixesOf(NEXTJS_SPECS),
  testing: VITEST_SPEC,
  describe: (profile) => [`next ${nextOf(profile).version ?? "?"}, router ${nextOf(profile).router ?? "none"}`],
});
