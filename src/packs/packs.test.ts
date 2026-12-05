import { existsSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import type { Facts } from "../core/domain/facts.js";
import { resolvePacks } from "../core/domain/registry.js";
import { jsTsPack } from "./js-ts/index.js";
import { PACKS } from "./index.js";
import { astroData } from "./astro/domain/profile.js";
import { nextData } from "./nextjs/domain/profile.js";
import { OWN_PREFIX } from "./js-ts/domain/catalog-specs.js";

const baseFacts: Facts = {
  rootName: "demo",
  topLevel: [],
  present: [],
  json: {},
  text: {},
  tree: [],
  workflows: [],
  git: { isRepo: true, hooksPath: null, baseBranch: "main", originUrl: null },
};

const withDeps = (deps: readonly string[], extra: Partial<Facts> = {}): Facts => ({
  ...baseFacts,
  json: { "package.json": { name: "demo", dependencies: Object.fromEntries(deps.map((name) => [name, "1.0.0"])) } },
  ...extra,
});

const activeIds = (facts: Facts): readonly string[] => {
  const resolved = resolvePacks(PACKS, facts);
  return resolved.ok ? resolved.value.active.map((pack) => pack.id) : [];
};

describe("pack detection", () => {
  it("activates js-ts alone for a plain package", () => {
    expect(activeIds(withDeps(["lodash"]))).toEqual(["js-ts"]);
  });

  it("stacks next, react and js-ts", () => {
    expect(activeIds(withDeps(["next", "react"]))).toEqual(["js-ts", "react", "nextjs"]);
  });

  it("stacks expo, react and js-ts", () => {
    expect(activeIds(withDeps(["expo", "react", "react-native"]))).toEqual(["js-ts", "react", "react-native"]);
  });

  it("stacks astro on js-ts", () => {
    expect(activeIds(withDeps(["astro"]))).toEqual(["js-ts", "astro"]);
  });

  it("stacks astro with react islands", () => {
    expect(activeIds(withDeps(["astro", "react"]))).toEqual(["js-ts", "react", "astro"]);
  });

  it("activates node for servers and for packages with a bin", () => {
    expect(activeIds(withDeps(["express"]))).toEqual(["js-ts", "node"]);
    const withBin: Facts = { ...baseFacts, json: { "package.json": { name: "cli", bin: { cli: "dist/cli.js" } } } };
    expect(activeIds(withBin)).toEqual(["js-ts", "node"]);
  });

  it("activates nothing without a package.json", () => {
    expect(activeIds(baseFacts)).toEqual([]);
  });

  it("gives js-ts more confidence when a tsconfig exists", () => {
    const plain = jsTsPack.detect(withDeps([]));
    const typed = jsTsPack.detect(withDeps([], { json: { "package.json": { name: "a" }, "tsconfig.json": {} } }));
    expect(typed.confidence).toBeGreaterThan(plain.confidence);
  });
});

describe("registry", () => {
  it("has unique pack ids and every extends target is registered", () => {
    const ids = PACKS.map((pack) => pack.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(PACKS.flatMap((pack) => pack.extends).every((id) => ids.includes(id))).toBe(true);
  });

  it("has unique constraint ids across packs", () => {
    const ids = PACKS.flatMap((pack) => pack.constraints.map((constraint) => constraint.id));
    expect(new Set(ids).size).toBe(ids.length);
  });

  it("ships a rule file and a rule test for every rule a pack owns", () => {
    const owned = PACKS.flatMap((pack) => Object.keys(pack.fixes)).filter((name) => name.startsWith(OWN_PREFIX));
    const assets = join(import.meta.dirname, "..", "..", "catalog-assets", "eslint-rules");
    const missing = owned.map((name) => name.slice(OWN_PREFIX.length)).filter((id) => !existsSync(join(assets, `${id}.mjs`)) || !existsSync(join(assets, `${id}.test.mjs`)));
    expect(missing).toEqual([]);
  });

  it("gives every pack a title and at least one constraint, except bases without rules", () => {
    expect(PACKS.every((pack) => pack.title !== "")).toBe(true);
    expect(PACKS.filter((pack) => pack.constraints.length === 0)).toEqual([]);
  });
});

describe("nextjs profile", () => {
  it("builds route globs for the App Router", () => {
    const data = nextData({ ...baseFacts, present: ["src/app"] }, "16.0.0");
    expect(data.router).toBe("app");
    expect(data.pageGlobs[0]).toContain("page");
    expect(data.apiGlobs).toEqual(["**/app/**/route.{ts,tsx}"]);
  });

  it("covers both routers when both folders exist", () => {
    const data = nextData({ ...baseFacts, present: ["app", "pages"] }, null);
    expect(data.router).toBe("both");
    expect(data.apiGlobs).toContain("**/pages/api/**/*.{ts,tsx}");
  });
});

describe("astro profile", () => {
  it("scopes endpoint globs to src/pages when it exists", () => {
    const data = astroData({ ...baseFacts, present: ["src/pages"] }, "5.0.0");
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
  });
});
