import { describe, expect, it } from "vitest";
import { evaluateClassic, evaluateRuleset } from "./protection.js";

const ruleset = {
  enforcement: "active",
  conditions: { ref_name: { include: ["refs/heads/main"], exclude: [] } },
  bypass_actors: [],
  rules: [{ type: "pull_request" }, { type: "required_status_checks" }, { type: "non_fast_forward" }, { type: "deletion" }],
};

describe("evaluateRuleset", () => {
  it("is active when every rule is present and nothing can bypass", () => {
    expect(evaluateRuleset(ruleset, "main").status).toBe("active");
  });

  it("reports what is missing", () => {
    const weak = { ...ruleset, rules: [{ type: "pull_request" }], bypass_actors: [{ actor_id: 1 }] };
    const result = evaluateRuleset(weak, "main");
    expect(result.status).toBe("missing");
    expect(result.missing).toEqual(expect.arrayContaining(["required_status_checks", "non_fast_forward", "deletion", "no bypass actors"]));
  });

  it("is missing when the ruleset targets another branch", () => {
    expect(evaluateRuleset(ruleset, "develop").status).toBe("missing");
  });
});

describe("evaluateClassic", () => {
  it("requires PR reviews, checks and admin enforcement", () => {
    expect(evaluateClassic({}).missing).toContain("pull request required");
    const full = {
      required_pull_request_reviews: {},
      required_status_checks: { contexts: ["check"] },
      enforce_admins: { enabled: true },
    };
    expect(evaluateClassic(full).status).toBe("active");
  });
});
