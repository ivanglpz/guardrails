import { describe, expect, it } from "vitest";
import type { Profile } from "../../../core/domain/types.js";
import { DEFAULT_CONFIG } from "../../../core/domain/config.js";
import { EMPTY_JS_TS, hasDependency, hookGlobsOf, jsTs, routeGlobsOf } from "./data.js";

const profile = (stack: Profile["stack"]): Profile => ({
  version: 2,
  name: "x",
  packs: [],
  stack,
  git: { isRepo: false, hooksPath: null, baseBranch: "main", remote: null },
  ci: { github: false, workflows: [] },
  claude: { dir: false, settings: false },
  agentsMd: false,
  config: DEFAULT_CONFIG,
});

describe("js-ts data", () => {
  it("falls back to the empty data when the pack did not write any", () => {
    expect(jsTs(profile({}))).toBe(EMPTY_JS_TS);
    expect(hasDependency(profile({}), "react")).toBe(false);
  });

  it("collects route and hook globs from every pack", () => {
    const stacked = profile({ "js-ts": { ...EMPTY_JS_TS, paths: { ...EMPTY_JS_TS.paths, routeGlobs: ["a/**"], hookGlobs: ["h/**"] } }, "react-native": { routeGlobs: ["app/**/*.tsx"] } });
    expect(routeGlobsOf(stacked)).toEqual(["a/**", "app/**/*.tsx"]);
    expect(hookGlobsOf(stacked)).toEqual(["h/**"]);
  });
});
