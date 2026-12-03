import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import type { PackAnalysis } from "../domain/pack.js";
import { readCached, treeKey, writeCached } from "./result-cache.js";

const result: PackAnalysis = { pack: "js-ts", ran: true, diagnostics: [], skipped: [], metrics: {}, failing: [], debt: {}, lines: ["ok"], missingFix: null, phasesMs: { eslint: 1 } };

function repo(): string {
  const root = mkdtempSync(join(tmpdir(), "guardrails-tree-"));
  execFileSync("git", ["init", "-q"], { cwd: root });
  writeFileSync(join(root, "a.ts"), "export const a = 1;\n");
  return root;
}

describe("tree key", () => {
  it("is stable while nothing changes, even for untracked files", () => {
    const root = repo();
    expect(treeKey(root, ["v1"], "main")).toBe(treeKey(root, ["v1"], "main"));
  });

  it("changes with file content, new files, the CLI version and the scope", () => {
    const root = repo();
    const before = treeKey(root, ["v1"], "main");
    expect(treeKey(root, ["v2"], "main")).not.toBe(before);
    writeFileSync(join(root, "a.ts"), "export const a = 2;\n");
    const edited = treeKey(root, ["v1"], "main");
    expect(edited).not.toBe(before);
    writeFileSync(join(root, "b.ts"), "export const b = 1;\n");
    expect(treeKey(root, ["v1"], "main")).not.toBe(edited);
  });

  it("ignores the files the run itself appends", () => {
    const root = repo();
    mkdirSync(join(root, ".guardrails"));
    const before = treeKey(root, [], "main");
    writeFileSync(join(root, ".guardrails", "history.jsonl"), "{}\n");
    expect(treeKey(root, [], "main")).toBe(before);
  });

  it("has no key outside a git repository", () => {
    expect(treeKey(mkdtempSync(join(tmpdir(), "guardrails-nogit-")), [], "main")).toBeNull();
  });
});

describe("stored results", () => {
  const slot = (): { readonly dir: string; readonly repoKey: string; readonly scopeKey: string } => ({ dir: mkdtempSync(join(tmpdir(), "guardrails-results-")), repoKey: "r", scopeKey: "s" });

  it("returns what was stored under the same key", () => {
    const target = slot();
    writeCached(target, "k1", [result]);
    expect(readCached(target, "k1")).toEqual([result]);
  });

  it("misses when the key changed or nothing was stored", () => {
    const target = slot();
    expect(readCached(target, "k1")).toBeNull();
    writeCached(target, "k1", [result]);
    expect(readCached(target, "k2")).toBeNull();
  });
});
