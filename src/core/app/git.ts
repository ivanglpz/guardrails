import { appError } from "../domain/errors.js";
import type { AppError } from "../domain/errors.js";
import { andThen, collect, err, map, ok } from "../domain/result.js";
import type { Result } from "../domain/result.js";
import type { Change, Check, Profile } from "../domain/types.js";
import { readAsset } from "../infra/assets.js";
import { preCommitScript } from "./hooks-script.js";
import { exists, writeIfAbsent } from "../infra/fs.js";
import { gitConfigGet, gitConfigSet, runCommitMsgHook, shellSyntax } from "../infra/hooks.js";
import { installed } from "../domain/constraint.js";
import type { Constraint, Ctx, Installed } from "../domain/constraint.js";

export const HOOKS_DIR = ".githooks";

const notApplicable = (profile: Profile): string | null => (profile.git.isRepo ? null : "not a git repository");

function hooksActive(ctx: Ctx): boolean {
  return ctx.profile.git.hooksPath === HOOKS_DIR || ctx.packs.some((pack) => pack.hooks?.bootstrap?.active(ctx) === true);
}

function activateHooks(ctx: Ctx): Result<readonly Change[], AppError> {
  const { root, profile } = ctx;
  if (profile.git.hooksPath === HOOKS_DIR) return ok([]);
  if (profile.git.hooksPath !== null) {
    return err(
      appError("conflict", `core.hooksPath already points to ${profile.git.hooksPath}`, {
        file: `${profile.git.hooksPath}/pre-commit`,
        fix: `Copy the guardrails hook into ${profile.git.hooksPath}/ by hand (see catalog-assets/githooks in the guardrails package), or run \`git config core.hooksPath ${HOOKS_DIR}\` yourself if you want to move the hooks.`,
      }),
    );
  }
  const result = gitConfigSet(root, "core.hooksPath", HOOKS_DIR);
  return result.ok ? ok([{ path: ".git/config (core.hooksPath)", action: "updated" }]) : err(appError("verify-failed", `git config core.hooksPath failed: ${result.detail}`, { fix: `Run \`git config core.hooksPath ${HOOKS_DIR}\` in the repo.` }));
}

function ensureBootstrap(ctx: Ctx): Result<readonly Change[], AppError> {
  const steps = ctx.packs.flatMap((pack) => {
    const bootstrap = pack.hooks?.bootstrap;
    return bootstrap === null || bootstrap === undefined ? [] : [bootstrap.ensure(ctx)];
  });
  return map(collect(steps), (lists) => lists.flat());
}

function installHook(ctx: Ctx, name: string, content: string): Installed {
  return andThen(writeIfAbsent(ctx.root, `${HOOKS_DIR}/${name}`, content, `git-${name}`, 0o755), (file) =>
    andThen(activateHooks(ctx), (hooks) => andThen(ensureBootstrap(ctx), (boot) => installed([file, ...hooks, ...boot]))),
  );
}

function hookChecks(ctx: Ctx, name: string): readonly Check[] {
  const syntax = shellSyntax(ctx.root, `${HOOKS_DIR}/${name}`);
  const hooksPath = gitConfigGet(ctx.root, "core.hooksPath");
  return [
    { name: `${name} exists`, ok: exists(ctx.root, `${HOOKS_DIR}/${name}`), detail: `${HOOKS_DIR}/${name}` },
    { name: `${name} shell syntax`, ok: syntax.ok, detail: syntax.detail },
    { name: "core.hooksPath", ok: hooksPath === HOOKS_DIR, detail: hooksPath === "" ? "unset" : hooksPath },
  ];
}

export const gitPreCommit: Constraint = {
  id: "git-pre-commit",
  title: "pre-commit runs the linters on staged files and the typechecks",
  layer: "git-hook",
  why: "A commit that fails lint or types never leaves the agent's machine.",
  notApplicable,
  requires: () => [],
  isInstalled: (ctx) => exists(ctx.root, `${HOOKS_DIR}/pre-commit`) && hooksActive(ctx),
  install: (ctx) => installHook(ctx, "pre-commit", preCommitScript(ctx.profile, ctx.packs)),
  verify: (ctx) => hookChecks(ctx, "pre-commit"),
};

export const gitCommitMsg: Constraint = {
  id: "git-commit-msg",
  title: "commit-msg enforces Conventional Commits",
  layer: "git-hook",
  why: "A predictable history makes reverts and releases mechanical.",
  notApplicable,
  requires: () => [],
  isInstalled: (ctx) => exists(ctx.root, `${HOOKS_DIR}/commit-msg`) && hooksActive(ctx),
  install: (ctx) => installHook(ctx, "commit-msg", readAsset("githooks/commit-msg")),
  verify: (ctx) => {
    const hook = `${HOOKS_DIR}/commit-msg`;
    const rejects = runCommitMsgHook(ctx.root, hook, "did some stuff");
    const accepts = runCommitMsgHook(ctx.root, hook, "feat(core): add thing");
    return [
      ...hookChecks(ctx, "commit-msg"),
      { name: "commit-msg rejects a free-form subject", ok: rejects !== 0, detail: `exit ${rejects}` },
      { name: "commit-msg accepts a Conventional Commit", ok: accepts === 0, detail: `exit ${accepts}` },
    ];
  },
};
