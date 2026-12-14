import { basename } from "node:path";
import { CONFIG_PATH, parseConfig } from "../domain/config.js";
import { resolveBaseBranch } from "./base-branch.js";
import { CORE_PROBE, mergeProbes } from "../domain/facts.js";
import type { Facts, GitFacts, Probe } from "../domain/facts.js";
import type { JsonObject } from "../domain/types.js";
import { exists, listDir, readJsonRecord, readText } from "./fs.js";
import { runSync } from "./exec.js";

function git(root: string, args: readonly string[]): string | null {
  const result = runSync("git", args, root);
  return result.status === 0 ? result.stdout.trim() : null;
}

const DEFAULT_BRANCHES: readonly string[] = ["main", "master"];

function branchExists(root: string, ref: string): boolean {
  return git(root, ["rev-parse", "--verify", "--quiet", ref]) !== null;
}

function baseBranchOf(root: string): string {
  const remote = DEFAULT_BRANCHES.find((name) => branchExists(root, `refs/remotes/origin/${name}`));
  if (remote !== undefined) return remote;
  const head = git(root, ["symbolic-ref", "--short", "refs/remotes/origin/HEAD"]);
  if (head !== null && head.startsWith("origin/")) return head.slice("origin/".length);
  return DEFAULT_BRANCHES.find((name) => branchExists(root, `refs/heads/${name}`)) ?? "main";
}

export function readGitFacts(root: string): GitFacts {
  if (git(root, ["rev-parse", "--git-dir"]) === null) return { isRepo: false, hooksPath: null, baseBranch: "main", originUrl: null };
  const hooks = git(root, ["config", "--get", "core.hooksPath"]);
  return { isRepo: true, hooksPath: hooks === null || hooks === "" ? null : hooks, baseBranch: baseBranchOf(root), originUrl: git(root, ["remote", "get-url", "origin"]) };
}

const SKIPPED_DIRS: readonly string[] = ["node_modules", ".git", "dist", "build", ".next"];

function dirsUnder(root: string, rel: string, depth: number): readonly string[] {
  if (depth === 0) return [];
  return listDir(root, rel)
    .filter((name) => !SKIPPED_DIRS.includes(name) && !name.includes("."))
    .map((name) => `${rel}/${name}`)
    .flatMap((child) => [child, ...dirsUnder(root, child, depth - 1)]);
}

function jsonEntries(root: string, paths: readonly string[]): Readonly<Record<string, JsonObject>> {
  return Object.fromEntries(paths.flatMap((path) => {
    const value = readJsonRecord(root, path);
    return value === null ? [] : [[path, value] as const];
  }));
}

function textEntries(root: string, paths: readonly string[]): Readonly<Record<string, string>> {
  return Object.fromEntries(paths.flatMap((path) => {
    const value = readText(root, path);
    return value === null ? [] : [[path, value] as const];
  }));
}

const CODE_SKIP: readonly string[] = [...SKIPPED_DIRS, ".expo", "ios", "android", "coverage", "out", "pods", "Pods"];
const CODE_FILE = /\.(ts|tsx)$/;
const CODE_DEPTH = 6;

function hasCode(root: string, rel: string, depth: number): boolean {
  if (depth === 0) return false;
  return listDir(root, rel).some((name) => {
    if (CODE_SKIP.includes(name) || name.startsWith(".")) return false;
    const child = `${rel}/${name}`;
    return CODE_FILE.test(name) ? !name.endsWith(".d.ts") : !name.includes(".") && hasCode(root, child, depth - 1);
  });
}

function codeDirsOf(root: string, topLevel: readonly string[]): readonly string[] {
  return topLevel.filter((name) => !name.includes(".") && !CODE_SKIP.includes(name) && hasCode(root, name, CODE_DEPTH));
}

export function readFacts(root: string, packProbes: readonly Probe[]): Facts {
  const probe = mergeProbes([CORE_PROBE, ...packProbes]);
  const json = jsonEntries(root, probe.json);
  const config = parseConfig(json[CONFIG_PATH]);
  const topLevel = listDir(root, ".");
  const git = readGitFacts(root);
  return {
    rootName: basename(root),
    topLevel,
    present: probe.paths.filter((path) => exists(root, path)),
    json,
    text: textEntries(root, probe.text),
    tree: probe.tree.flatMap((entry) => exists(root, entry.root) ? [entry.root, ...dirsUnder(root, entry.root, entry.depth)] : []),
    workflows: listDir(root, ".github/workflows").filter((file) => /\.ya?ml$/.test(file)),
    git: { ...git, baseBranch: resolveBaseBranch(root, config) ?? git.baseBranch },
    config,
    codeDirs: codeDirsOf(root, topLevel),
  };
}
