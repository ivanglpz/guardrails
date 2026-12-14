import { DEFAULT_CONFIG } from "../../core/domain/config.js";
import { describe, expect, it } from "vitest";
import { BLOCK_END, BLOCK_START, mergeAgentsMd, renderAgentsBlock } from "./agents-md.js";
import { mergeChanges } from "./changes.js";
import { DENY_BYPASS, hasCheckHook, withCheckHook, withDeny } from "./claude-settings.js";
import { CORE_PROBE, mergeProbes } from "./facts.js";
import type { Facts } from "./facts.js";
import { debtTotal, nextSteps } from "./init-report.js";
import { stripJsonComments } from "./json.js";
import { appendHistory, parseHistory, proposeDebt, proposeInstalls, proposeRecurring, tally } from "./learn.js";
import type { Detection, Pack } from "./pack.js";
import { deriveProfile } from "./profile.js";
import { EMPTY_BASELINE, baselineFromCounts, evaluateRatchet, parseBaseline, serializeBaseline } from "./ratchet.js";
import { evaluateClassic, evaluateRuleset } from "./protection.js";
import { parseRemote } from "./remote.js";
import { resolvePacks } from "./registry.js";
import { andThen, collect, err, ok } from "./result.js";
import { renderCiWorkflow, renderDependabot, renderRuleset } from "./workflows.js";
import type { CiPlan } from "./workflows.js";
import type { Profile } from "./types.js";

const facts: Facts = {
  rootName: "demo",
  topLevel: [],
  present: [],
  json: {},
  text: {},
  tree: [],
  workflows: [],
  git: { isRepo: true, hooksPath: null, baseBranch: "main", originUrl: "git@github.com:acme/app.git" },
  config: DEFAULT_CONFIG,
  codeDirs: [],
};

const fakePack = (id: string, parents: readonly string[], confidence: number): Pack => ({
  id,
  title: id,
  extends: parents,
  probe: CORE_PROBE,
  detect: (): Detection => ({ confidence, evidence: [`${id} marker`] }),
  profile: () => ({ marker: id }),
  constraints: [],
  fixes: {},
  tools: { linter: null, typecheck: null, formatter: null, test: null },
  commands: null,
  ci: null,
  hooks: null,
  analyze: () => Promise.resolve({ pack: id, ran: true, diagnostics: [], skipped: [], metrics: {}, failing: [], debt: {}, lines: [], missingFix: null, phasesMs: {} }),
  describe: () => [],
});

const profile: Profile = deriveProfile(facts, [], []);
const plan: CiPlan = {
  setup: ["      - uses: actions/setup-node@v4"],
  steps: ["      - run: pnpm run lint", "      - run: pnpm run test"],
  ciSteps: ["      - run: pnpm run lint", "      - run: pnpm run test"],
  shards: 3,
  cliCheck: "pnpm exec guardrails check --json",
  cliRatchet: "guardrails ratchet guardrails-ratchet/*.json",
  cliStatus: "pnpm exec guardrails pr-status --json --comment",
  dependabot: [{ ecosystem: "npm", directory: "/" }],
};

describe("result", () => {
  it("chains successes and stops at the first error", () => {
    expect(andThen(ok(1), (value) => ok(value + 1))).toEqual(ok(2));
    expect(andThen(err("boom"), () => ok(1))).toEqual(err("boom"));
    expect(collect([ok(1), err("a"), err("b")])).toEqual(err("a"));
    expect(collect([ok(1), ok(2)])).toEqual(ok([1, 2]));
  });
});

describe("json", () => {
  it("strips comments and trailing commas but keeps strings", () => {
    expect(JSON.parse(stripJsonComments('{ "a": "// not a comment", /* x */ "b": [1,], // y\n}'))).toEqual({ a: "// not a comment", b: [1] });
  });
});

describe("mergeChanges", () => {
  it("keeps one change per path, preferring created over updated over unchanged", () => {
    const merged = mergeChanges([
      { path: "a", action: "unchanged" },
      { path: "a", action: "created" },
      { path: "b", action: "updated" },
      { path: "b", action: "unchanged" },
    ]);
    expect(merged).toEqual([
      { path: "a", action: "created" },
      { path: "b", action: "updated" },
    ]);
  });
});

describe("claude settings", () => {
  it("adds the hook once and merges deny entries without duplicates", () => {
    const once = withCheckHook({});
    expect(hasCheckHook(once)).toBe(true);
    expect(withCheckHook(once)).toEqual(once);
    const deny = (withDeny({ permissions: { deny: [DENY_BYPASS[0], "Bash(rm -rf *)"] } })["permissions"] as { deny: string[] }).deny;
    expect(deny.filter((entry) => entry === DENY_BYPASS[0])).toHaveLength(1);
    expect(deny).toContain("Bash(rm -rf *)");
  });
});

describe("protection", () => {
  const ruleset = { enforcement: "active", conditions: { ref_name: { include: ["refs/heads/main"] } }, bypass_actors: [], rules: [{ type: "pull_request" }, { type: "required_status_checks" }, { type: "non_fast_forward" }, { type: "deletion" }] };

  it("is active only with every rule and no bypass", () => {
    expect(evaluateRuleset(ruleset, "main").status).toBe("active");
    expect(evaluateRuleset(ruleset, "develop").status).toBe("missing");
    expect(evaluateRuleset({ ...ruleset, rules: [{ type: "pull_request" }], bypass_actors: [{}] }, "main").missing).toContain("no bypass actors");
  });

  it("requires PR reviews, checks and admin enforcement for classic protection", () => {
    expect(evaluateClassic({}).missing).toContain("pull request required");
    expect(evaluateClassic({ required_pull_request_reviews: {}, required_status_checks: { contexts: ["check"] }, enforce_admins: { enabled: true } }).status).toBe("active");
  });
});

describe("agents-md", () => {
  const block = `${BLOCK_START}\nnew\n${BLOCK_END}\n`;

  it("creates, appends and replaces only its own block", () => {
    expect(mergeAgentsMd(null, block)).toContain("# AGENTS.md");
    expect(mergeAgentsMd("# Mine\n\nkeep this\n", block)).toContain("keep this");
    const first = mergeAgentsMd("# Mine\n", `${BLOCK_START}\nold\n${BLOCK_END}\n`);
    const second = mergeAgentsMd(`${first}\nafter\n`, block);
    expect(second).not.toContain("old");
    expect(second).toContain("after");
  });
});

describe("pack resolution", () => {
  const registry = [fakePack("react", ["js-ts"], 0.9), fakePack("js-ts", [], 1), fakePack("nextjs", ["react"], 0), fakePack("node", ["js-ts"], 0)];

  it("activates by confidence, pulls in parents and orders parents first", () => {
    const resolved = resolvePacks(registry, facts);
    expect(resolved.ok && resolved.value.packs.map((pack) => pack.id)).toEqual(["js-ts", "react"]);
    expect(resolved.ok && resolved.value.active.map((pack) => pack.id)).toEqual(["js-ts", "react"]);
  });

  it("activates a child through its own detection and keeps the whole chain", () => {
    const resolved = resolvePacks([...registry.slice(0, 2), fakePack("nextjs", ["react"], 1)], facts);
    expect(resolved.ok && resolved.value.packs.map((pack) => pack.id)).toEqual(["js-ts", "react", "nextjs"]);
  });

  it("fails when a pack extends one that is not registered", () => {
    expect(resolvePacks([fakePack("orphan", ["missing"], 1)], facts).ok).toBe(false);
  });

  it("derives one profile slice per active pack and lists the packs", () => {
    const resolved = resolvePacks(registry, facts);
    const derived = resolved.ok ? deriveProfile(facts, resolved.value.packs, resolved.value.active) : null;
    expect(derived?.packs.map((pack) => pack.id)).toEqual(["js-ts", "react"]);
    expect(derived?.stack).toEqual({ "js-ts": { marker: "js-ts" }, react: { marker: "react" } });
  });

  it("merges probes without repeating paths", () => {
    expect(mergeProbes([CORE_PROBE, CORE_PROBE]).paths).toEqual(CORE_PROBE.paths);
  });
});

describe("parseRemote", () => {
  it("reads https and ssh GitHub remotes", () => {
    expect(parseRemote("https://github.com/acme/app.git")).toEqual({ owner: "acme", repo: "app" });
    expect(parseRemote("git@github.com:acme/app.git")).toEqual({ owner: "acme", repo: "app" });
    expect(parseRemote("https://gitlab.com/a/b")).toBeNull();
  });
});

describe("workflows", () => {
  it("renders a CI from the pack steps with no escape hatch", () => {
    const text = renderCiWorkflow(profile, plan);
    for (const step of ["actions/setup-node", "pnpm run lint", "pnpm run test", "guardrails check --json"]) expect(text).toContain(step);
    expect(text).not.toMatch(/\|\|\s*true|continue-on-error/);
  });

  it("renders one Dependabot entry per ecosystem plus GitHub Actions", () => {
    const text = renderDependabot(profile, { ...plan, dependabot: [...plan.dependabot, { ecosystem: "pip", directory: "/" }] });
    expect(text).toContain('package-ecosystem: "npm"');
    expect(text).toContain('package-ecosystem: "pip"');
    expect(text).toContain('package-ecosystem: "github-actions"');
  });

  it("requires PR and checks, blocks force-push, allows no bypass", () => {
    const ruleset = renderRuleset(profile);
    expect((ruleset["rules"] as { type: string }[]).map((rule) => rule.type)).toEqual(expect.arrayContaining(["pull_request", "required_status_checks", "non_fast_forward", "deletion"]));
    expect(ruleset["bypass_actors"]).toEqual([]);
  });
});

describe("agents-md block", () => {
  it("lists the active packs and explains how to add another language", () => {
    const block = renderAgentsBlock(profile, [fakePack("js-ts", [], 1)], (args) => `guardrails ${args}`);
    expect(block).toContain("### Packs");
    expect(block).toContain("Adding a pack for another language");
  });
});

describe("ratchet", () => {
  const baseline = { version: 1 as const, rules: { "a/x": 5, "a/y": 3, "a/gone": 2 } };

  it("flags a rule whose count grew past its baseline and tolerates debt that did not grow", () => {
    const result = evaluateRatchet({ baseline, counts: { "a/x": 6, "a/y": 2 }, warnRules: ["a/x", "a/y"] });
    expect(result.regressions).toEqual([{ rule: "a/x", count: 6, baseline: 5 }]);
    expect(result.tolerated).toEqual([{ rule: "a/y", count: 2, baseline: 3 }]);
  });

  it("lowers the baseline when debt shrinks and never raises it", () => {
    const result = evaluateRatchet({ baseline, counts: { "a/x": 4, "a/y": 3 }, warnRules: ["a/x", "a/y"] });
    expect(result.next.rules).toEqual({ "a/gone": 2, "a/x": 4, "a/y": 3 });
  });

  it("promotes a rule that reached zero and drops it from the baseline", () => {
    const result = evaluateRatchet({ baseline, counts: { "a/x": 0, "a/y": 1 }, warnRules: ["a/x", "a/y"] });
    expect(result.promotable).toEqual(["a/x"]);
    expect(result.next.rules).toEqual({ "a/gone": 2, "a/y": 1 });
  });

  it("treats a warn rule without a baseline entry as zero allowed", () => {
    expect(evaluateRatchet({ baseline: EMPTY_BASELINE, counts: { "a/z": 1 }, warnRules: ["a/z"] }).regressions).toHaveLength(1);
  });

  it("parses and serializes the baseline without noise", () => {
    expect(parseBaseline({ rules: { b: 2, a: 1, zero: 0, bad: "x" } }).rules).toEqual({ b: 2, a: 1 });
    expect(serializeBaseline(baselineFromCounts({ b: 2, a: 1, zero: 0 }))).toBe('{\n  "version": 1,\n  "rules": {\n    "a": 1,\n    "b": 2\n  }\n}\n');
  });
});

describe("learn", () => {
  const signals = [{ pattern: "\\bany\\b", constraint: "no-any" }, { pattern: "await", constraint: "no-floating-promises" }];

  it("counts signals per constraint with a sample", () => {
    const found = tally(["fix: remove any from parser", "fix: missing await in save", "chore: bump"], signals);
    expect(found["no-any"]?.count).toBe(1);
    expect(found["no-floating-promises"]?.sample).toContain("await");
  });

  it("proposes only constraints that are still pending, biggest evidence first", () => {
    const proposals = proposeInstalls([{ source: "fix-commits", tallies: tally(["any", "any", "await"], signals) }], new Set(["no-any"]));
    expect(proposals.map((item) => item.id)).toEqual(["no-any"]);
    expect(proposals[0]?.command).toBe("guardrails apply no-any");
  });

  it("flags a rule that appears in at least three separate checks", () => {
    const run = (rules: Readonly<Record<string, number>>): { readonly at: string; readonly rules: Readonly<Record<string, number>> } => ({ at: "t", rules });
    const history = [run({ a: 1 }), run({ a: 2, b: 1 }), run({ a: 1 }), run({})];
    expect(proposeRecurring(history).map((item) => item.id)).toEqual(["a"]);
  });

  it("keeps the last 200 history lines and skips corrupt ones", () => {
    const many = Array.from({ length: 205 }, (_, index) => ({ at: String(index), rules: {} }));
    expect(appendHistory(many, { at: "last", rules: {} })).toHaveLength(200);
    expect(parseHistory('{"at":"x","rules":{"a":1}}\nnot json\n{"nope":1}')).toEqual([{ at: "x", rules: { a: 1 } }]);
  });

  it("orders debt by size", () => {
    expect(proposeDebt({ small: 1, big: 9, zero: 0 }).map((item) => item.id)).toEqual(["big", "small"]);
  });
});

describe("init report", () => {
  const summary = { packs: ["js-ts"], applied: [], alreadyInstalled: 0, notApplicable: 0, blocked: [{ id: "codeowners", reason: "needs owner", fix: "pass --owner" }], deferred: [], debt: { "a/x": 3, "a/y": 7 }, errors: 2, install: "pnpm add -D x", changes: [], backups: [] };

  it("lists install first, then blockers, errors, debt biggest first, and never auto-applies the ruleset", () => {
    const steps = nextSteps(summary);
    expect(steps[0]).toContain("pnpm add -D x");
    expect(steps[1]).toContain("codeowners");
    expect(steps.some((step) => step.includes("a/y (7), a/x (3)"))).toBe(true);
    expect(steps.at(-1)).toContain("init never runs it");
    expect(debtTotal(summary.debt)).toBe(10);
  });
});
