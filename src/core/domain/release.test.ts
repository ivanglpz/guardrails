import { describe, expect, it } from "vitest";
import { applyBump, bumpOf, compareVersions, formatVersion, highestVersion, parseVersion, planRelease } from "./release.js";

describe("bumpOf", () => {
  it("maps conventional commits to the largest bump", () => {
    expect(bumpOf(["fix(check): x (#1)"])).toBe("patch");
    expect(bumpOf(["fix: a", "feat(perf): b"])).toBe("minor");
    expect(bumpOf(["feat: a", "refactor!: drop it"])).toBe("major");
    expect(bumpOf(["chore: x\n\nBREAKING CHANGE: the flag moved"])).toBe("major");
  });

  it("does not release for chores, docs, ci or free-form subjects", () => {
    expect(bumpOf(["chore(deps): bump actions/checkout from 4 to 7 (#15)", "docs(readme): x", "ci: y", "test: z", "Merge branch main"])).toBeNull();
    expect(bumpOf([])).toBeNull();
  });
});

describe("versions", () => {
  it("parses, compares and picks the highest", () => {
    expect(parseVersion("v0.2.1")).toEqual({ major: 0, minor: 2, patch: 1 });
    expect(parseVersion("0.2")).toBeNull();
    expect(formatVersion(highestVersion(["v0.2.0", "0.10.0", "junk", "0.9.9"]) ?? { major: 0, minor: 0, patch: 0 })).toBe("0.10.0");
    expect(compareVersions({ major: 1, minor: 0, patch: 0 }, { major: 0, minor: 9, patch: 9 })).toBeGreaterThan(0);
    expect(highestVersion(["x"])).toBeNull();
  });

  it("applies bumps and treats a breaking change before 1.0 as a minor", () => {
    expect(formatVersion(applyBump({ major: 0, minor: 2, patch: 1 }, "patch"))).toBe("0.2.2");
    expect(formatVersion(applyBump({ major: 0, minor: 2, patch: 1 }, "minor"))).toBe("0.3.0");
    expect(formatVersion(applyBump({ major: 0, minor: 2, patch: 1 }, "major"))).toBe("0.3.0");
    expect(formatVersion(applyBump({ major: 1, minor: 2, patch: 1 }, "major"))).toBe("2.0.0");
  });
});

describe("planRelease", () => {
  it("starts from the highest of npm and the last tag, so an untagged publish is never repeated", () => {
    expect(planRelease("0.2.1", "0.2.0", ["fix: a"])).toEqual({ base: "0.2.1", bump: "patch", next: "0.2.2" });
    expect(planRelease("0.2.1", "0.2.1", ["feat: a"])).toEqual({ base: "0.2.1", bump: "minor", next: "0.3.0" });
  });

  it("plans nothing when no commit is releasable", () => {
    expect(planRelease("0.2.1", "0.2.1", ["chore: a"])).toEqual({ base: "0.2.1", bump: null, next: null });
    expect(planRelease(null, null, ["feat: first"]).next).toBe("0.1.0");
  });
});
