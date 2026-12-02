import { describe, expect, it } from "vitest";
import { BLOCK_END, BLOCK_START, mergeAgentsMd } from "./agents-md.js";
import { mergeChanges } from "./changes.js";
import { DENY_BYPASS, hasCheckHook, withCheckHook, withDeny } from "./claude-settings.js";
import { parseTscOutput } from "./diagnostics.js";
import { findDisableDirectives } from "./disables.js";
import { renderPluginIndex, wireConfigText } from "./eslint-state.js";
import { stripJsonComments } from "./json.js";
import { evaluateClassic, evaluateRuleset } from "./protection.js";
import { andThen, collect, err, ok } from "./result.js";
import { renderRule, renderRuleTest } from "./rule-templates.js";
import { missingStrictOptions } from "./ts-options.js";
import { renderCiWorkflow, renderRuleset } from "./workflows.js";
import type { Profile } from "./types.js";

const profile = {
  packageManager: "pnpm",
  scripts: { lint: true, typecheck: true, test: true, build: true },
  git: { isRepo: true, hooksPath: null, baseBranch: "main", remote: null },
} as unknown as Profile;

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

describe("strict options and tsc output", () => {
  it("lists missing strict options", () => {
    expect(missingStrictOptions({ strict: true })).toContain("noUncheckedIndexedAccess");
  });

  it("parses tsc diagnostics", () => {
    expect(parseTscOutput("src/a.ts(3,5): error TS2322: Type 'x' is not assignable.")).toEqual([{ file: "src/a.ts", line: 3, column: 5, code: "TS2322", message: "Type 'x' is not assignable." }]);
  });
});

describe("eslint wiring", () => {
  it("adds the import and spreads the config", () => {
    const next = wireConfigText('import a from "a";\nexport default defineConfig([\n  a,\n]);\n');
    expect(next).toContain('import { guardrailsConfig } from "./eslint/guardrails/config.mjs";');
    expect(next).toContain("  ...guardrailsConfig,");
    expect(wireConfigText("module.exports = {};")).toBeNull();
  });

  it("registers every rule file by id", () => {
    const index = renderPluginIndex(["b", "a"]);
    expect(index.indexOf('"a"')).toBeLessThan(index.indexOf('"b"'));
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

describe("disable directives", () => {
  it("separates directives with and without a reason", () => {
    expect(findDisableDirectives("// eslint-disable-next-line no-console\n// eslint-disable-next-line no-console -- needed here\n/* eslint-disable no-console */")).toEqual([
      { line: 1, hasReason: false },
      { line: 2, hasReason: true },
      { line: 3, hasReason: false },
    ]);
  });
});

describe("disable directives in strings", () => {
  it("ignores directives that only appear inside string literals", () => {
    expect(findDisableDirectives('const probe = "// eslint-disable-next-line no-console";')).toEqual([]);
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

describe("workflows", () => {
  it("renders a CI with every gate and no escape hatch", () => {
    const text = renderCiWorkflow(profile, true, true);
    for (const step of ["check-exact-deps", "pnpm run lint", "pnpm run typecheck", "pnpm run test", "pnpm run build", "guardrails check --json"]) expect(text).toContain(step);
    expect(text).not.toMatch(/\|\|\s*true|continue-on-error/);
  });

  it("requires PR and checks, blocks force-push, allows no bypass", () => {
    const ruleset = renderRuleset(profile);
    expect((ruleset["rules"] as { type: string }[]).map((rule) => rule.type)).toEqual(expect.arrayContaining(["pull_request", "required_status_checks", "non_fast_forward", "deletion"]));
    expect(ruleset["bypass_actors"]).toEqual([]);
  });
});

describe("rule templates", () => {
  const spec = { name: "no-fetch", message: 'Use the "service" layer', selector: "CallExpression[callee.name='fetch']", bad: "fetch(u);", good: "getUser(1);" };

  it("embeds message and selector as JSON strings and marks skeletons", () => {
    expect(renderRule(spec)).toContain(JSON.stringify(spec.selector));
    expect(renderRule({ ...spec, selector: null })).toContain("IMPLEMENTED = false");
    expect(renderRuleTest(spec)).toContain('messageId: "violation"');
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
