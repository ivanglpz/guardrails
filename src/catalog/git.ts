import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { GuardrailsError } from "../errors.js";
import type { Change, Check, Profile } from "../types.js";
import { readAsset } from "../lib/assets.js";
import { exists, readJsonRecord, writeIfAbsent } from "../lib/fs.js";
import { editJsonFile, objectAt } from "../lib/json-edit.js";
import { run } from "../lib/exec.js";
import { outcome } from "./types.js";
import type { Constraint, Ctx, InstallOutcome } from "./types.js";

export const HOOKS_DIR = ".githooks";
const PREPARE = `git config core.hooksPath ${HOOKS_DIR} || true`;

function notApplicable(profile: Profile): string | null {
  return profile.git.isRepo ? null : "not a git repository";
}

function activateHooks(ctx: Ctx): Change[] {
  const { root, profile } = ctx;
  if (profile.git.hooksPath === HOOKS_DIR) return [];
  if (profile.git.hooksPath !== null) {
    throw new GuardrailsError("conflict", `core.hooksPath already points to ${profile.git.hooksPath}`, {
      file: `${profile.git.hooksPath}/pre-commit`,
      fix: `Copy the guardrails hook into ${profile.git.hooksPath}/ by hand (see catalog-assets/githooks in the guardrails package), or run \`git config core.hooksPath ${HOOKS_DIR}\` yourself if you want to move the hooks.`,
    });
  }
  const result = run("git", ["config", "core.hooksPath", HOOKS_DIR], root);
  if (result.status !== 0) {
    throw new GuardrailsError("verify-failed", `git config core.hooksPath failed: ${result.stderr.trim()}`, { fix: `Run \`git config core.hooksPath ${HOOKS_DIR}\` in the repo.` });
  }
  return [{ path: ".git/config (core.hooksPath)", action: "updated" }];
}

function ensurePrepare(root: string): Change[] {
  const pkg = readJsonRecord(root, "package.json");
  const scripts = pkg === null ? {} : objectAt(pkg, "scripts");
  if (typeof scripts["prepare"] === "string") return [];
  return [editJsonFile(root, "package.json", (value) => ({ ...value, scripts: { ...objectAt(value, "scripts"), prepare: PREPARE } }), false)];
}

function installHook(ctx: Ctx, name: string): InstallOutcome {
  const file = writeIfAbsent(ctx.root, `${HOOKS_DIR}/${name}`, readAsset(`githooks/${name}`), `git-${name}`, 0o755);
  const hooks = activateHooks(ctx);
  const prepare = ensurePrepare(ctx.root);
  return outcome([file, ...hooks, ...prepare]);
}

function hookChecks(ctx: Ctx, name: string): Check[] {
  const path = join(ctx.root, HOOKS_DIR, name);
  const syntax = run("sh", ["-n", path], ctx.root);
  const hooksPath = run("git", ["config", "--get", "core.hooksPath"], ctx.root).stdout.trim();
  return [
    { name: `${name} exists`, ok: exists(ctx.root, `${HOOKS_DIR}/${name}`), detail: `${HOOKS_DIR}/${name}` },
    { name: `${name} shell syntax`, ok: syntax.status === 0, detail: syntax.status === 0 ? "sh -n passed" : syntax.stderr.trim() },
    { name: "core.hooksPath", ok: hooksPath === HOOKS_DIR, detail: hooksPath === "" ? "unset" : hooksPath },
  ];
}

export const gitPreCommit: Constraint = {
  id: "git-pre-commit",
  title: "pre-commit runs eslint on staged files and the typecheck",
  layer: "git-hook",
  why: "A commit that fails lint or types never leaves the agent's machine.",
  notApplicable,
  requires: () => [],
  isInstalled: ({ root, profile }) => exists(root, `${HOOKS_DIR}/pre-commit`) && profile.git.hooksPath === HOOKS_DIR,
  install: (ctx) => installHook(ctx, "pre-commit"),
  verify: (ctx) => hookChecks(ctx, "pre-commit"),
};

function commitMsgBehaviour(ctx: Ctx): Check[] {
  const dir = mkdtempSync(join(tmpdir(), "guardrails-"));
  const attempt = (subject: string): number => {
    const file = join(dir, "msg");
    writeFileSync(file, `${subject}\n`);
    return run("sh", [join(ctx.root, HOOKS_DIR, "commit-msg"), file], ctx.root).status;
  };
  const rejects = attempt("did some stuff");
  const accepts = attempt("feat(core): add thing");
  return [
    { name: "commit-msg rejects a free-form subject", ok: rejects !== 0, detail: `exit ${rejects}` },
    { name: "commit-msg accepts a Conventional Commit", ok: accepts === 0, detail: `exit ${accepts}` },
  ];
}

export const gitCommitMsg: Constraint = {
  id: "git-commit-msg",
  title: "commit-msg enforces Conventional Commits",
  layer: "git-hook",
  why: "A predictable history makes reverts and releases mechanical.",
  notApplicable,
  requires: () => [],
  isInstalled: ({ root, profile }) => exists(root, `${HOOKS_DIR}/commit-msg`) && profile.git.hooksPath === HOOKS_DIR,
  install: (ctx) => installHook(ctx, "commit-msg"),
  verify: (ctx) => [...hookChecks(ctx, "commit-msg"), ...commitMsgBehaviour(ctx)],
};
