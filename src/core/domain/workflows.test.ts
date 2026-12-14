import { describe, expect, it } from "vitest";
import { ensureCiStep, ensureRatchetJob, ensureStatusJob, renderCiWorkflow, renderRuleset, statusJob } from "./workflows.js";
import type { CiPlan } from "./workflows.js";
import type { Profile } from "./types.js";

const step = "      - run: pnpm run test";
const text = ["    steps:", "      - run: pnpm run lint", "      - run: pnpm exec guardrails check --json", ""].join("\n");

describe("ensureCiStep", () => {
  it("inserts the step before the anchor once", () => {
    const next = ensureCiStep(text, step, "guardrails check --json");
    expect(next.split("\n")).toEqual(["    steps:", "      - run: pnpm run lint", step, "      - run: pnpm exec guardrails check --json", ""]);
    expect(ensureCiStep(next, step, "guardrails check --json")).toBe(next);
  });

  it("appends when the anchor is missing", () => {
    expect(ensureCiStep("jobs:\n", step, "nope")).toBe(`jobs:\n${step}\n`);
  });
});

const plan: CiPlan = {
  setup: ["      - uses: actions/setup-node@v4"],
  steps: ["      - run: pnpm run test"],
  ciSteps: ["      - run: pnpm run test"],
  shards: 3,
  cliCheck: "pnpm exec guardrails check --json",
  cliRatchet: "guardrails ratchet guardrails-ratchet/*.json",
  cliStatus: "pnpm exec guardrails pr-status --json --comment",
  dependabot: [],
};

const profile = { git: { baseBranch: "main" } } as Profile;

describe("pr feedback job", () => {
  it("renders a status job that comments, uploads the JSON and needs the check job", () => {
    const text = renderCiWorkflow(profile, plan);
    expect(text).toContain("  status:\n    needs: check");
    expect(text).toContain("fetch-depth: 0");
    expect(text).toContain("guardrails pr-status --json --comment --pr ${{ github.event.pull_request.number }}");
    expect(text).toContain("actions/upload-artifact@v4");
    expect(text).not.toMatch(/\|\|\s*true|continue-on-error/);
  });

  it("renders parallel jobs, a sharded static matrix, a cache and an aggregator named check", () => {
    const text = renderCiWorkflow(profile, plan);
    expect(text).toContain("shard: [0, 1, 2]");
    expect(text).toContain("guardrails check --json --shard ${{ matrix.shard }}/3");
    expect(text).toContain("actions/cache@v4");
    expect(text).toContain("  check:\n    name: check\n    if: ${{ always() }}\n    needs: [static, ratchet, verify]");
    expect(text).toContain("--counts-out guardrails-ratchet-${{ matrix.shard }}.json");
    expect(text).toContain("  ratchet:\n    needs: static");
    expect(text).toContain("guardrails ratchet guardrails-ratchet/*.json");
    expect(renderCiWorkflow(profile, { ...plan, shards: 1 })).not.toContain("matrix");
  });

  it("upgrades an older workflow once", () => {
    const old = "jobs:\n  check:\n    steps:\n      - uses: actions/checkout@v4\n      - run: pnpm run lint\n";
    const upgraded = ensureStatusJob(old, plan);
    expect(upgraded).toContain("fetch-depth: 0");
    expect(upgraded).toContain("\n  status:");
    expect(ensureStatusJob(upgraded, plan)).toBe(upgraded);
    expect(statusJob(plan).join("\n")).toContain("pr-status");
  });

  it("requires check and status in the ruleset", () => {
    expect(JSON.stringify(renderRuleset(profile))).toContain('"context":"status"');
  });
});

describe("ensureRatchetJob", () => {
  const legacy = renderCiWorkflow(profile, { ...plan, shards: 1 }).replace("      - run: pnpm exec guardrails check --json", "      - run: pnpm exec guardrails check --json --shard ${{ matrix.shard }}/3");

  it("adds the counts upload, the ratchet job and the aggregator dependency to an existing sharded workflow", () => {
    const upgraded = ensureRatchetJob(legacy, plan);
    expect(upgraded).toContain("--shard ${{ matrix.shard }}/3 --counts-out guardrails-ratchet-${{ matrix.shard }}.json");
    expect(upgraded).toContain("\n  ratchet:\n    needs: static");
    expect(upgraded).toContain("needs: [static, ratchet");
    expect(ensureRatchetJob(upgraded, plan)).toBe(upgraded);
  });

  it("leaves an unsharded workflow alone", () => {
    const single = renderCiWorkflow(profile, { ...plan, shards: 1 });
    expect(ensureRatchetJob(single, { ...plan, shards: 1 })).toBe(single);
  });
});

