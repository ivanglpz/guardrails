import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, matchesGlob } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { existingCheckHook, claudeCheckOnEdit, claudeDenyBypass } from "../core/app/claude.js";
import { catalogOf } from "../core/app/catalog.js";
import { planCommand } from "../core/app/commands/plan.js";
import { ratchetCommand } from "../core/app/commands/ratchet.js";
import { buildSession } from "../core/app/session.js";
import type { Session } from "../core/app/session.js";
import type { ParsedArgs } from "../core/app/args.js";
import { missingDeny, withCheckHook, withDeny } from "../core/domain/claude-settings.js";
import { isRecord } from "../core/domain/json.js";
import type { Constraint } from "../core/domain/constraint.js";
import { testsLocation } from "../core/domain/config.js";
import { PACKS } from "./index.js";
import { jsTs, routeGlobsOf } from "./js-ts/domain/data.js";
import { missingTests, testCandidates } from "./js-ts/domain/pr-tests.js";
import { findOverrides, withoutIgnored } from "./js-ts/domain/report.js";
import { jsTsPack } from "./js-ts/index.js";
import { reactOf } from "./react/domain/data.js";
import { detectCompiler } from "./react/domain/compiler.js";
import { hooksPluginOf } from "./react/domain/hooks-plugin.js";

function createTracker(): { readonly add: (dir: string) => void; readonly clear: () => void } {
  const dirs = new Set<string>();
  return {
    add: (dir) => {
      dirs.add(dir);
    },
    clear: () => {
      dirs.forEach((dir) => {
        rmSync(dir, { recursive: true, force: true });
      });
    },
  };
}

const tracker = createTracker();

function fixture(files: Readonly<Record<string, string>>): string {
  const root = mkdtempSync(join(tmpdir(), "guardrails-expo-"));
  tracker.add(root);
  Object.entries(files).forEach(([path, text]) => {
    mkdirSync(dirname(join(root, path)), { recursive: true });
    writeFileSync(join(root, path), text);
  });
  return root;
}

const PACKAGE = JSON.stringify({
  name: "expo-demo",
  packageManager: "bun@1.3.0",
  scripts: { lint: "eslint .", typecheck: "tsc --noEmit", test: "jest --coverage" },
  dependencies: { expo: "56.0.0", "expo-router": "7.0.0", react: "19.2.0", "react-native": "0.85.0" },
  devDependencies: { typescript: "6.0.3", eslint: "10.16.0", "eslint-config-expo": "10.0.0" },
});

const CODE = "export const value = 1;\n";
const SCREEN = "export default function Screen() {\n  return null;\n}\n";

const BASE: Readonly<Record<string, string>> = {
  "package.json": PACKAGE,
  "bun.lock": "",
  "tsconfig.json": JSON.stringify({ compilerOptions: { strict: true }, include: ["**/*.ts", "**/*.tsx", ".expo/types/**/*.ts", "expo-env.d.ts"] }),
  "app.config.js": 'module.exports = { expo: { experiments: { typedRoutes: true, reactCompiler: true } } };\n',
  ".env.version": "EXPO_PUBLIC_VERSION=1.2.3\n",
  "app/_layout.tsx": SCREEN,
  "app/index.tsx": SCREEN,
  "app/[id].tsx": SCREEN,
  "app/(tabs)/home.tsx": SCREEN,
  "app/+html.tsx": SCREEN,
  "app/+not-found.tsx": SCREEN,
  "app/api/hello+api.ts": CODE,
  "src/lib/math.ts": CODE,
  "components/Button.tsx": SCREEN,
  "tests/src/lib/math.test.ts": CODE,
  ".expo/types/router.d.ts": CODE,
  "ios/Pods/Generated.ts": CODE,
  "android/build/Generated.ts": CODE,
  "scripts/tool.ts": CODE,
  "babel.config.js": "module.exports = {};\n",
  ".guardrails/config.json": JSON.stringify({
    ignoreRules: ["guardrails/no-let"],
    declined: { "auto-merge": "the team merges by hand", "exact-deps": "ranges are fine here", tests: "no test gate yet" },
    tests: { location: "mirror:tests" },
    baseBranch: { pattern: "release/{EXPO_PUBLIC_VERSION}", from: ".env.version" },
  }),
  ".claude/settings.json": JSON.stringify({
    permissions: { deny: ["Bash(git push --force*)", "Bash(git push*--no-verify*)"] },
    hooks: { PostToolUse: [{ matcher: "Edit|Write", hooks: [{ type: "command", command: "bun run guardrails check --json" }] }] },
  }),
};

const ROOT = (() => fixture(BASE))();

function sessionOf(root: string): Session {
  const session = buildSession(root, PACKS);
  if (!session.ok) throw new Error(session.error.message);
  return session.value;
}

const constraint = (session: Session, id: string): Constraint => {
  const found = catalogOf(session.packs).find((entry) => entry.constraint.id === id);
  if (found === undefined) throw new Error(`no constraint ${id}`);
  return found.constraint;
};

afterAll(() => {
  tracker.clear();
});

describe("1. source roots on an Expo Router repo", () => {
  it("covers app, src and the other code folders, and leaves out tests, configs and generated folders", () => {
    const { paths } = jsTs(sessionOf(ROOT).profile);
    expect(paths.sourceRoots).toEqual(expect.arrayContaining(["src", "app", "components"]));
    expect(paths.sourceGlobs).toContain("app/**/*.{ts,tsx}");
    expect(paths.sourceGlobs).toContain("src/**/*.{ts,tsx}");
    ["tests", "ios", "android", ".expo", "scripts", "node_modules", "dist"].forEach((dir) => { expect(paths.sourceRoots).not.toContain(dir); });
  });

  it("re-lists the lint rules as a gap when their files do not include every root", () => {
    const root = fixture({
      ...BASE,
      "eslint/guardrails/rules.json": JSON.stringify({ version: 1, typedParser: false, linterOptions: {}, rules: { "@typescript-eslint/no-explicit-any": { level: "error", files: ["src/**/*.{ts,tsx}"] } } }),
    });
    const session = sessionOf(root);
    const ctx = { root, profile: session.profile, packs: session.packs };
    expect(constraint(session, "no-any").isInstalled(ctx)).toBe(false);
  });
});

describe("2. Expo Router route files", () => {
  const globs = routeGlobsOf(sessionOf(ROOT).profile);
  const exempt = (file: string): boolean => globs.some((glob) => matchesGlob(file, glob));

  it("exempts every route file in app/ from no-default-export", () => {
    ["app/_layout.tsx", "app/index.tsx", "app/[id].tsx", "app/(tabs)/home.tsx", "app/+html.tsx", "app/+not-found.tsx", "app/api/hello+api.ts"].forEach((file) => { expect(exempt(file)).toBe(true); });
  });

  it("keeps the rule for code outside the route folder", () => {
    ["src/lib/math.ts", "components/Button.tsx"].forEach((file) => { expect(exempt(file)).toBe(false); });
  });
});

describe("3. React Compiler", () => {
  it("detects experiments.reactCompiler in app.config.js and installs no-manual-memoization", () => {
    const session = sessionOf(ROOT);
    expect(reactOf(session.profile).compiler).toBe(true);
    expect(constraint(session, "no-manual-memoization").notApplicable(session.profile)).toBeNull();
  });

  it("detects it in app.json, app.config.ts and the babel plugin, and ignores false", () => {
    expect(detectCompiler(new Set(), {}, { expo: { experiments: { reactCompiler: true } } })).toBe(true);
    expect(detectCompiler(new Set(), {}, { experiments: { reactCompiler: { compilationMode: "all" } } })).toBe(true);
    expect(detectCompiler(new Set(), { "app.config.ts": "export default { experiments: { reactCompiler: true } };" }, undefined)).toBe(true);
    expect(detectCompiler(new Set(["babel-plugin-react-compiler"]), {}, undefined)).toBe(true);
    expect(detectCompiler(new Set(), { "app.config.js": "experiments: { reactCompiler: false }" }, { expo: { experiments: { reactCompiler: false } } })).toBe(false);
  });
});

describe("4. project overrides and react-hooks ownership", () => {
  it("reports a rule the project config lowers below the level guardrails registers", () => {
    const found = findOverrides({ "react-hooks/exhaustive-deps": "error", "guardrails/no-let": "error", "no-console": "warn" }, { "react-hooks/exhaustive-deps": "warn", "guardrails/no-let": "error", "no-console": "off" });
    expect(found).toEqual([
      { rule: "react-hooks/exhaustive-deps", expected: "error", actual: "warn" },
      { rule: "no-console", expected: "warn", actual: "off" },
    ]);
  });

  it("takes the react-hooks rules into guardrails (ratchet) on an Expo repo", () => {
    const session = sessionOf(ROOT);
    expect(reactOf(session.profile).hooksPlugin).toBe(true);
    expect(constraint(session, "react-hooks-exhaustive-deps").notApplicable(session.profile)).toBeNull();
    expect(constraint(session, "react-hooks-set-state-in-effect").notApplicable(session.profile)).toBeNull();
  });

  it("only owns set-state-in-effect when the plugin has it", () => {
    expect(hooksPluginOf(new Set(["eslint-plugin-react-hooks"]), "5.2.0")).toEqual({ hooksPlugin: true, hooksSetState: false });
    expect(hooksPluginOf(new Set(["eslint-plugin-react-hooks"]), "7.0.0")).toEqual({ hooksPlugin: true, hooksSetState: true });
    expect(hooksPluginOf(new Set(), null)).toEqual({ hooksPlugin: false, hooksSetState: false });
  });
});

describe("5. ratchet summed across shards", () => {
  const shardFile = (index: number, count: number): string => JSON.stringify({ version: 1, shard: { index, count: 3 }, packs: { "js-ts": { "guardrails/no-member-assignment": count } } });
  const args = (root: string, files: readonly string[]): ParsedArgs => ({ command: "ratchet", positionals: files, flags: {}, json: true, cwd: root });

  const ratchetRoot = (): string =>
    fixture({
      ...BASE,
      "eslint/guardrails/rules.json": JSON.stringify({ version: 1, typedParser: false, linterOptions: {}, rules: { "guardrails/no-member-assignment": { level: "warn", files: ["src/**/*.{ts,tsx}"] } } }),
      ".guardrails/baseline.json": JSON.stringify({ version: 1, rules: { "guardrails/no-member-assignment": 11 } }),
      "shards/0.json": shardFile(0, 5),
      "shards/1.json": shardFile(1, 4),
      "shards/2.json": shardFile(2, 3),
    });

  it("catches a global rise that no single shard shows (12 against a baseline of 11)", () => {
    const root = ratchetRoot();
    const result = ratchetCommand(args(root, ["shards/0.json", "shards/1.json", "shards/2.json"]), PACKS);
    expect(result.ok && result.value.exit).toBe(1);
    expect(result.ok && result.value.text).toContain("ratchet/guardrails/no-member-assignment");
    const session = sessionOf(root);
    const each = [5, 4, 3].map((count) => jsTsPack.ratchet?.({ root, profile: session.profile, packs: session.packs }, { "guardrails/no-member-assignment": count }) ?? []);
    expect(each.every((diagnostics) => diagnostics.length === 0)).toBe(true);
  });

  it("passes when the summed count stays inside the baseline", () => {
    const root = ratchetRoot();
    writeFileSync(join(root, "shards/2.json"), shardFile(2, 2));
    const result = ratchetCommand(args(root, ["shards/0.json", "shards/1.json", "shards/2.json"]), PACKS);
    expect(result.ok && result.value.exit).toBe(0);
  });

  it("refuses to compare when a shard is missing", () => {
    const result = ratchetCommand(args(ratchetRoot(), ["shards/0.json", "shards/2.json"]), PACKS);
    expect(result.ok).toBe(false);
  });
});

describe("6. tests location", () => {
  const mirror = testsLocation(sessionOf(ROOT).profile.config);

  it("reads mirror:tests from the config", () => {
    expect(mirror).toEqual({ kind: "mirror", dir: "tests" });
  });

  it("looks for the test under the mirror folder with the same path", () => {
    expect(testCandidates("src/lib/math.ts", mirror)).toContain("tests/src/lib/math.test.ts");
    expect(testCandidates("src/lib/math.ts")).toContain("src/lib/math.test.ts");
  });

  it("does not ask for a colocated test when the mirror one exists, and still asks when it does not", () => {
    const present = (path: string): boolean => path === "tests/src/lib/math.test.ts";
    const source = (): string => "export const a = () => 1;";
    expect(missingTests(["src/lib/math.ts", "src/lib/other.ts"], present, source, mirror)).toEqual(["src/lib/other.ts"]);
    expect(missingTests(["src/lib/math.ts"], present, source)).toEqual(["src/lib/math.ts"]);
    expect(missingTests(["tests/src/lib/math.ts"], () => false, source, mirror)).toEqual([]);
  });
});

describe("7. ignored rules", () => {
  it("drops ignored lint violations before they count anywhere", () => {
    const lint = {
      ran: true,
      error: null,
      violations: [
        { file: "a.ts", line: 1, column: 1, rule: "guardrails/no-let", message: "m", severity: "warn" as const },
        { file: "a.ts", line: 2, column: 1, rule: "no-console", message: "m", severity: "error" as const },
      ],
      fatal: [],
    };
    const config = sessionOf(ROOT).profile.config;
    const kept = withoutIgnored(lint, (rule) => config.ignoreRules.includes(rule));
    expect(kept?.violations.map((item) => item.rule)).toEqual(["no-console"]);
  });
});

describe("8. existing Claude hooks and deny rules", () => {
  it("recognises a hook that already runs guardrails check and does not duplicate it", () => {
    const session = sessionOf(ROOT);
    const ctx = { root: ROOT, profile: session.profile, packs: session.packs };
    expect(claudeCheckOnEdit.isInstalled(ctx)).toBe(true);
    const settings = { hooks: { PostToolUse: [{ hooks: [{ type: "command", command: "bunx guardrails check --json" }] }] } };
    expect(JSON.stringify(withCheckHook(settings))).toBe(JSON.stringify(settings));
  });

  it("recognises a hook script that runs guardrails check", () => {
    const root = fixture({ ".claude/hooks/after-edit.sh": "#!/bin/sh\nbunx guardrails check --json\n" });
    const settings = { hooks: { PostToolUse: [{ hooks: [{ type: "command", command: '"$CLAUDE_PROJECT_DIR"/.claude/hooks/after-edit.sh' }] }] } };
    expect(existingCheckHook(root, settings)).toBe(true);
    expect(existingCheckHook(root, { hooks: { PostToolUse: [{ hooks: [{ type: "command", command: "echo hi" }] }] } })).toBe(false);
  });

  it("counts deny rules that already cover a required entry and only adds the rest", () => {
    const settings = JSON.parse(JSON.stringify({ permissions: { deny: ["Bash(git push --force*)", "Bash(git push*--no-verify*)"] } })) as Record<string, unknown>;
    const missing = missingDeny(settings);
    expect(missing).not.toContain("Bash(git push --force*)");
    expect(missing).not.toContain("Bash(git push *--no-verify*)");
    expect(missing).toContain("Bash(git push origin main*)");
    const merged = withDeny(settings);
    const deny = isRecord(merged["permissions"]) && Array.isArray(merged["permissions"]["deny"]) ? (merged["permissions"]["deny"] as readonly string[]) : [];
    expect(deny.filter((entry) => entry === "Bash(git push --force*)")).toHaveLength(1);
    expect(claudeDenyBypass.isInstalled({ root: ROOT, profile: sessionOf(ROOT).profile, packs: sessionOf(ROOT).packs })).toBe(false);
  });
});

describe("9. dynamic base branch and declined constraints", () => {
  it("resolves release/X.Y.Z from EXPO_PUBLIC_VERSION in .env.version", () => {
    expect(sessionOf(ROOT).profile.git.baseBranch).toBe("release/1.2.3");
  });

  it("resolves the base branch from a command", () => {
    const root = fixture({ ...BASE, ".guardrails/config.json": JSON.stringify({ baseBranch: { command: "echo release/9.9.9" } }) });
    expect(sessionOf(root).profile.git.baseBranch).toBe("release/9.9.9");
  });

  it("shows declined constraints as declined, not as gaps, in plan", () => {
    const result = planCommand({ command: "plan", positionals: [], flags: {}, json: true, cwd: ROOT }, PACKS);
    const items = result.ok && Array.isArray(result.value.data["items"]) ? (result.value.data["items"] as readonly unknown[]).filter(isRecord) : [];
    const statusOf = (id: string): unknown => items.find((item) => item["id"] === id)?.["status"];
    expect(statusOf("auto-merge")).toBe("declined");
    expect(statusOf("exact-deps")).toBe("declined");
    expect(statusOf("tests")).toBe("declined");
    expect(items.find((item) => item["id"] === "auto-merge")?.["reason"]).toBe("the team merges by hand");
    expect(items.some((item) => item["status"] === "gap")).toBe(true);
  });
});

beforeAll(() => {
  sessionOf(ROOT);
});
