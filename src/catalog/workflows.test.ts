import { describe, expect, it } from "vitest";
import { parseRemote } from "../profile/pure.js";
import type { Profile } from "../types.js";
import { renderCiWorkflow, renderRuleset } from "./workflows.js";

const profile = {
  packageManager: "pnpm",
  scripts: { lint: true, typecheck: true, test: true },
  git: { isRepo: true, hooksPath: null, baseBranch: "main", remote: null },
} as unknown as Profile;

describe("renderCiWorkflow", () => {
  it("runs every gate with no escape hatch", () => {
    const text = renderCiWorkflow(profile, true, true);
    for (const step of ["check-exact-deps", "pnpm run lint", "pnpm run typecheck", "pnpm run test", "pnpm run build", "guardrails check --json"]) {
      expect(text).toContain(step);
    }
    expect(text).not.toMatch(/\|\|\s*true|continue-on-error/);
    expect(text).toContain("branches: [main]");
  });

  it("skips build and exact-deps when absent", () => {
    const text = renderCiWorkflow(profile, false, false);
    expect(text).not.toContain("run build");
    expect(text).not.toContain("check-exact-deps");
  });
});

describe("renderRuleset", () => {
  it("requires PR and checks, blocks force-push, allows no bypass", () => {
    const ruleset = renderRuleset(profile);
    const types = (ruleset["rules"] as { type: string }[]).map((rule) => rule.type);
    expect(types).toEqual(expect.arrayContaining(["pull_request", "required_status_checks", "non_fast_forward", "deletion"]));
    expect(ruleset["bypass_actors"]).toEqual([]);
  });
});

describe("parseRemote", () => {
  it("reads https and ssh GitHub remotes", () => {
    expect(parseRemote("https://github.com/acme/app.git")).toEqual({ owner: "acme", repo: "app" });
    expect(parseRemote("git@github.com:acme/app.git")).toEqual({ owner: "acme", repo: "app" });
    expect(parseRemote("https://gitlab.com/a/b")).toBeNull();
  });
});
