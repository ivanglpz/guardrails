import { DEFAULT_CONFIG } from "../../../core/domain/config.js";
import { describe, expect, it } from "vitest";
import type { Profile } from "../../../core/domain/types.js";
import { astroOf } from "./data.js";
import { astroData } from "./profile.js";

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

const facts = { rootName: "demo", topLevel: [], present: ["src/pages"], json: {}, text: {}, tree: [], workflows: [], git: { isRepo: true, hooksPath: null, baseBranch: "main", originUrl: null }, config: DEFAULT_CONFIG, codeDirs: [] };

describe("astroOf", () => {
  it("returns an empty profile when the pack data is missing", () => {
    expect(astroOf(profileWith({}))).toEqual({ version: null, pages: false, endpointGlobs: [], routeGlobs: [] });
  });

  it("ignores data that does not have the astro shape", () => {
    expect(astroOf(profileWith({ astro: { pages: "yes" } })).pages).toBe(false);
  });

  it("reads the data the pack wrote", () => {
    const written = astroData(facts, "5.0.0");
    expect(astroOf(profileWith({ astro: { ...written } }))).toEqual(written);
  });
});
