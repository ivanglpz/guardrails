import { describe, expect, it } from "vitest";
import { DENY_BYPASS, coveredBy, hasCheckHook, hookCommands, missingDeny, runsCheck, scriptPaths, withCheckHook, withDeny } from "./claude-settings.js";

const hookSettings = (command: string): Readonly<Record<string, unknown>> => ({ hooks: { PostToolUse: [{ matcher: "Edit", hooks: [{ type: "command", command }] }] } });

describe("existing check hooks", () => {
  it("recognises package-manager and script forms of guardrails check", () => {
    ["bun run guardrails check --json", "pnpm exec guardrails self-check", "node node_modules/guardrails/dist/cli.js check", '"$CLAUDE_PROJECT_DIR"/.claude/hooks/guardrails-check.sh'].forEach((command) => {
      expect(runsCheck(command)).toBe(true);
      expect(hasCheckHook(hookSettings(command))).toBe(true);
    });
    expect(hasCheckHook(hookSettings("echo done"))).toBe(false);
    expect(hasCheckHook(null)).toBe(false);
  });

  it("lists commands and the script paths inside them", () => {
    expect(hookCommands(hookSettings("a.sh"))).toEqual(["a.sh"]);
    expect(scriptPaths('"$CLAUDE_PROJECT_DIR"/.claude/hooks/x.sh --flag')).toEqual([".claude/hooks/x.sh"]);
    expect(scriptPaths("bun run guardrails check")).toEqual([]);
  });

  it("adds the hook once and not at all when another hook already covers it", () => {
    const added = withCheckHook({});
    expect(hasCheckHook(added)).toBe(true);
    expect(withCheckHook(added)).toBe(added);
    expect(withCheckHook({}, true)).toEqual({});
  });
});

describe("deny rules", () => {
  it("treats a broader glob as covering a required entry", () => {
    expect(coveredBy(["Bash(git push*)"], "Bash(git push origin main*)")).toBe(true);
    expect(coveredBy(["Bash(git push --force*)"], "Bash(git push * -f*)")).toBe(false);
  });

  it("adds only what is not covered and never duplicates", () => {
    const settings = { permissions: { deny: ["Bash(git push*)"] } };
    expect(missingDeny(settings)).not.toContain("Bash(git push origin main*)");
    expect(missingDeny(null)).toEqual(DENY_BYPASS);
    const merged = withDeny(settings);
    expect(withDeny(merged)).toEqual(merged);
  });
});
