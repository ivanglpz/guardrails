import { DEFAULT_CONFIG } from "../../../core/domain/config.js";
import { describe, expect, it } from "vitest";
import type { Facts } from "../../../core/domain/facts.js";
import { astroData } from "./profile.js";

const baseFacts: Facts = {
  rootName: "demo",
  topLevel: [],
  present: [],
  json: {},
  text: {},
  tree: [],
  workflows: [],
  git: { isRepo: true, hooksPath: null, baseBranch: "main", originUrl: null },
  config: DEFAULT_CONFIG,
  codeDirs: [],
};

describe("astroData", () => {
  it("scopes endpoint globs to src/pages when it exists", () => {
    const data = astroData({ ...baseFacts, present: ["src/pages"] }, "5.0.0");
    expect(data.version).toBe("5.0.0");
    expect(data.pages).toBe(true);
    expect(data.endpointGlobs).toEqual(["**/src/pages/**/*.{ts,js,mts,mjs}"]);
    expect(data.routeGlobs).toContain("**/*.config.{ts,mjs,js,cjs,mts}");
    expect(data.routeGlobs).toContain("**/src/pages/**/*.{ts,js,mts,mjs}");
  });

  it("has no endpoint globs without src/pages but still exempts config and entry files", () => {
    const data = astroData(baseFacts, null);
    expect(data.pages).toBe(false);
    expect(data.endpointGlobs).toEqual([]);
    expect(data.routeGlobs).toContain("**/src/{middleware,content.config}.{ts,js}");
    expect(data.routeGlobs).toContain("**/src/actions/**/*.{ts,js}");
  });
});
