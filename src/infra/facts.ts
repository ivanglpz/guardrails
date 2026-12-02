import { ESLINT_FLAT_CONFIGS, PROBE_PATHS, VERSION_PACKAGES } from "../domain/profile.js";
import type { Facts, GitFacts } from "../domain/profile.js";
import { exists, listDir, readJsonRecord, readText } from "./fs.js";
import { runSync } from "./exec.js";

const NEXT_CONFIGS: readonly string[] = ["next.config.ts", "next.config.mjs", "next.config.js"];

function git(root: string, args: readonly string[]): string | null {
  const result = runSync("git", args, root);
  return result.status === 0 ? result.stdout.trim() : null;
}

function baseBranchOf(root: string): string {
  const head = git(root, ["symbolic-ref", "--short", "refs/remotes/origin/HEAD"]);
  if (head !== null && head.startsWith("origin/")) return head.slice("origin/".length);
  return ["main", "master"].find((name) => git(root, ["rev-parse", "--verify", "--quiet", `refs/heads/${name}`]) !== null) ?? "main";
}

export function readGitFacts(root: string): GitFacts {
  if (git(root, ["rev-parse", "--git-dir"]) === null) return { isRepo: false, hooksPath: null, baseBranch: "main", originUrl: null };
  const hooks = git(root, ["config", "--get", "core.hooksPath"]);
  return { isRepo: true, hooksPath: hooks === null || hooks === "" ? null : hooks, baseBranch: baseBranchOf(root), originUrl: git(root, ["remote", "get-url", "origin"]) };
}

function versionOf(root: string, pkg: string): readonly [string, string][] {
  const version = readJsonRecord(root, `node_modules/${pkg}/package.json`)?.["version"];
  return typeof version === "string" ? [[pkg, version]] : [];
}

export function readFacts(root: string): Facts {
  const present = PROBE_PATHS.filter((path) => exists(root, path));
  const flat = ESLINT_FLAT_CONFIGS.find((file) => present.includes(file));
  const next = NEXT_CONFIGS.find((file) => exists(root, file));
  return {
    pkg: readJsonRecord(root, "package.json"),
    tsconfig: readJsonRecord(root, "tsconfig.json"),
    topLevel: listDir(root, "."),
    present,
    versions: Object.fromEntries(VERSION_PACKAGES.flatMap((pkg) => versionOf(root, pkg))),
    eslintConfigText: flat === undefined ? "" : (readText(root, flat) ?? ""),
    nextConfigText: next === undefined ? "" : (readText(root, next) ?? ""),
    workflows: listDir(root, ".github/workflows").filter((file) => /\.ya?ml$/.test(file)),
    git: readGitFacts(root),
  };
}
