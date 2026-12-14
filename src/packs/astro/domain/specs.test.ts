import { DEFAULT_CONFIG } from "../../../core/domain/config.js";
import { describe, expect, it } from "vitest";
import { THRESHOLDS } from "../../../core/domain/thresholds.js";
import type { Profile } from "../../../core/domain/types.js";
import { OWN_PREFIX } from "../../js-ts/domain/catalog-specs.js";
import { ASTRO_SPECS } from "./specs.js";

const profileWith = (stack: Profile["stack"]): Profile => ({
  version: 2,
  name: "demo",
  packs: [],
  stack,
  git: { isRepo: true, hooksPath: null, baseBranch: "main", remote: null },
  config: DEFAULT_CONFIG,
  ci: { github: false, workflows: [] },
  claude: { dir: false, settings: false },
  agentsMd: false,
});

const withPages = profileWith({ astro: { version: "5.0.0", pages: true, endpointGlobs: ["**/src/pages/**/*.{ts,js,mts,mjs}"], routeGlobs: [] } });
const spec = ASTRO_SPECS[0];

describe("ASTRO_SPECS", () => {
  it("declares a single thin endpoints constraint", () => {
    expect(ASTRO_SPECS.map((item) => item.id)).toEqual(["astro-thin-endpoints"]);
    expect(spec?.title).toContain(String(THRESHOLDS.apiRouteLines.value));
  });

  it("applies only when src/pages has endpoints to check", () => {
    expect(spec?.applies?.(withPages)).toBeNull();
    expect(spec?.applies?.(profileWith({}))).toBe("no endpoints detected in src/pages");
  });

  it("reuses the thin-api-routes rule with the endpoint globs and the shared line limit", () => {
    const rule = spec?.rules[0];
    expect(rule?.name).toBe(`${OWN_PREFIX}thin-api-routes`);
    expect(rule?.files?.(withPages)).toEqual(["**/src/pages/**/*.{ts,js,mts,mjs}"]);
    expect(rule?.options?.(withPages)).toEqual([{ max: THRESHOLDS.apiRouteLines.value }]);
  });
});
