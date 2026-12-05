import { definePack } from "../../core/domain/pack-defaults.js";
import type { Detection } from "../../core/domain/pack.js";
import { VITEST_SPEC } from "../js-ts/domain/testing.js";
import { eslintConstraint } from "../js-ts/app/eslint-constraints.js";
import { fixesOf } from "../js-ts/domain/catalog-specs.js";
import { dependenciesOf, installedVersion } from "../js-ts/domain/profile.js";
import { astroOf } from "./domain/data.js";
import { astroData } from "./domain/profile.js";
import { ASTRO_SPECS } from "./domain/specs.js";

export const astroPack = definePack({
  id: "astro",
  title: "Astro with TypeScript: framework config and entry files may default-export, thin endpoints",
  extends: ["js-ts"],
  probe: {
    paths: ["astro.config.ts", "astro.config.mjs", "astro.config.js", "astro.config.mts", "src/pages", "src/content.config.ts", "src/middleware.ts", "src/actions"],
    json: ["node_modules/astro/package.json"],
    text: [],
    tree: [],
  },
  detect: (facts): Detection => {
    const present = dependenciesOf(facts).has("astro");
    return { confidence: present ? 1 : 0, evidence: present ? ["astro dependency"] : [] };
  },
  profile: (facts) => ({ ...astroData(facts, installedVersion(facts, "astro")) }),
  constraints: ASTRO_SPECS.map(eslintConstraint),
  fixes: fixesOf(ASTRO_SPECS),
  testing: VITEST_SPEC,
  describe: (profile) => [`astro ${astroOf(profile).version ?? "?"}, pages ${astroOf(profile).pages ? "yes" : "no"}`],
});
