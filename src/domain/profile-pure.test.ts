import { describe, expect, it } from "vitest";
import { cleanVersion, findLooseDependencies, parseRemote, pickPackageManager, routeGlobsFor, sourceGlobsFor } from "./profile-pure.js";

describe("findLooseDependencies", () => {
  it("flags ranges and accepts exact and protocol versions", () => {
    const loose = findLooseDependencies({ dependencies: { a: "^1.0.0", b: "1.2.3", c: "workspace:*" }, devDependencies: { d: "~2.0.0", e: "latest" } });
    expect(loose).toEqual(["dependencies.a@^1.0.0", "devDependencies.d@~2.0.0", "devDependencies.e@latest"]);
  });
});

describe("pickPackageManager", () => {
  it("prefers the lockfile, then packageManager, then npm", () => {
    expect(pickPackageManager(["pnpm-lock.yaml"], null)).toBe("pnpm");
    expect(pickPackageManager([], "yarn@4.1.0")).toBe("yarn");
    expect(pickPackageManager([], null)).toBe("npm");
  });
});

describe("cleanVersion", () => {
  it("extracts a semver from a range", () => {
    expect(cleanVersion("^16.4.0")).toBe("16.4.0");
    expect(cleanVersion(undefined)).toBeNull();
  });
});

describe("globs", () => {
  it("uses src when present, else known top-level dirs", () => {
    expect(sourceGlobsFor(["src", "app"]).globs).toEqual(["src/**/*.{ts,tsx}"]);
    expect(sourceGlobsFor(["app", "lib", "docs"]).globs).toEqual(["app/**/*.{ts,tsx}", "lib/**/*.{ts,tsx}"]);
  });

  it("adds Next route files only for next", () => {
    expect(routeGlobsFor("react")).toHaveLength(1);
    expect(routeGlobsFor("next").length).toBeGreaterThan(1);
  });
});

describe("parseRemote", () => {
  it("reads https and ssh GitHub remotes", () => {
    expect(parseRemote("https://github.com/acme/app.git")).toEqual({ owner: "acme", repo: "app" });
    expect(parseRemote("git@github.com:acme/app.git")).toEqual({ owner: "acme", repo: "app" });
    expect(parseRemote("https://gitlab.com/a/b")).toBeNull();
  });
});
