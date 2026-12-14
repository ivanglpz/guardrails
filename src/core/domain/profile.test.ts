import { describe, expect, it } from "vitest";
import { parseConfig } from "./config.js";
import type { Facts } from "./facts.js";
import { deriveProfile } from "./profile.js";

describe("deriveProfile", () => {
  it("carries the project config and the resolved base branch", () => {
    const config = parseConfig({ ignoreRules: ["no-console"], declined: ["auto-merge"] });
    const facts: Facts = { rootName: "x", topLevel: [], present: [], json: {}, text: {}, tree: [], workflows: [], git: { isRepo: true, hooksPath: null, baseBranch: "release/1.0.0", originUrl: null }, config, codeDirs: [] };
    const profile = deriveProfile(facts, [], []);
    expect(profile.config.ignoreRules).toEqual(["no-console"]);
    expect(profile.git.baseBranch).toBe("release/1.0.0");
  });
});
