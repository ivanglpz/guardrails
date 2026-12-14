import { appError } from "../domain/errors.js";
import { shardsFor } from "../domain/shard.js";
import { trackedSourceFiles } from "../infra/tracked.js";
import { stringifyJson } from "../domain/json.js";
import { andThen, err, map } from "../domain/result.js";
import type { Check, Profile } from "../domain/types.js";
import {
  AUTO_MERGE_FILE,
  CI_FILE,
  POST_MERGE_FILE,
  PROTECTION_SCRIPT,
  RULESET_FILE,
  ROLLBACK_FILE,
  renderAutoMergeWorkflow,
  renderCiWorkflow,
  renderDependabot,
  STATUS_JOB,
  ensureStatusJob,
  ensureRatchetJob,
  RATCHET_JOB,
  renderPostMergeWorkflow,
  renderPrTemplate,
  renderProtectionScript,
  renderRollbackWorkflow,
  renderRuleset,
} from "../domain/workflows.js";
import { exists, readJsonRecord, readText, writeIfAbsent, writeManaged } from "../infra/fs.js";
import { runShellScript, shellSyntax } from "../infra/hooks.js";
import { installed } from "../domain/constraint.js";
import { ciPlan, commandsOf } from "./ci-plan.js";
import type { Constraint, Ctx, Installed } from "../domain/constraint.js";

const FORBIDDEN_IN_CI: readonly RegExp[] = [/\|\|\s*true/, /continue-on-error/, /--no-verify/];

const fileChecks = (root: string, files: readonly string[]): readonly Check[] => files.map((file) => ({ name: `${file} exists`, ok: exists(root, file), detail: file }));

function noEscapes(root: string, file: string): Check {
  const text = readText(root, file) ?? "";
  const found = FORBIDDEN_IN_CI.filter((pattern) => pattern.test(text)).map((pattern) => pattern.source);
  return { name: `${file} has no escape hatches`, ok: found.length === 0, detail: found.length === 0 ? "no `|| true`, continue-on-error or --no-verify" : `found: ${found.join(", ")}` };
}

function simple(id: string, title: string, why: string, file: string, render: (ctx: Ctx) => string, notes: readonly string[] = []): Constraint {
  return {
    id,
    title,
    layer: "github",
    why,
    notApplicable: () => null,
    requires: () => [],
    isInstalled: ({ root }) => exists(root, file),
    install: (ctx) => andThen(writeIfAbsent(ctx.root, file, render(ctx), id), (change) => installed([change], notes)),
    verify: ({ root }) => fileChecks(root, [file]),
  };
}

const SHARD_COUNT = /--shard \$\{\{ matrix\.shard \}\}\/(\d+)/;

const shardsOf = (text: string): number => Number(SHARD_COUNT.exec(text)?.[1] ?? 1);

const missingRatchet = (text: string): boolean => shardsOf(text) > 1 && !text.includes(`\n  ${RATCHET_JOB}:`);

export const ciWorkflow: Constraint = {
  id: "ci-workflow",
  title: "Blocking CI on every PR: lint, typecheck, tests, build, guardrails check",
  layer: "ci",
  why: "The last automatic gate before the base branch; nothing red can merge.",
  notApplicable: () => null,
  requires: (profile, packs) => commandsOf(packs)?.cliRequirement(profile) ?? [],
  isInstalled: ({ root }) => exists(root, CI_FILE) && !missingRatchet(readText(root, CI_FILE) ?? ""),
  install: (ctx) => {
    const current = readText(ctx.root, CI_FILE);
    if (current !== null) return installed([writeManaged(ctx.root, CI_FILE, ensureRatchetJob(current, ciPlan(ctx.profile, ctx.packs, shardsOf(current))))], ["The sharded static jobs now upload their counts and the `ratchet` job sums them against the baseline."]);
    const blocked = ctx.packs.flatMap((pack) => {
      const error = pack.ci?.preflight(ctx.profile) ?? null;
      return error === null ? [] : [error];
    })[0];
    return blocked !== undefined
      ? err(blocked)
      : andThen(writeIfAbsent(ctx.root, CI_FILE, renderCiWorkflow(ctx.profile, ciPlan(ctx.profile, ctx.packs, shardsFor(trackedSourceFiles(ctx.root).length))), "ci-workflow"), (change) =>
          installed([change], ["Mark the job `check` as a required status check: `guardrails apply branch-protection` does it in the ruleset."]),
        );
  },
  verify: ({ root }) => [
    ...fileChecks(root, [CI_FILE]),
    noEscapes(root, CI_FILE),
    { name: "job check runs guardrails check --json", ok: (readText(root, CI_FILE) ?? "").includes("guardrails check --json"), detail: CI_FILE },
    { name: "sharded runs sum the ratchet in a ratchet job", ok: !missingRatchet(readText(root, CI_FILE) ?? ""), detail: CI_FILE },
  ],
};

const statusInstalled = (root: string): boolean => (readText(root, CI_FILE) ?? "").includes(`\n  ${STATUS_JOB}:`);

export const prFeedback: Constraint = {
  id: "pr-feedback",
  title: "PR diagnostics: one updating comment, a JSON artifact and a required `status` check",
  layer: "ci",
  why: "The agent reads what failed in the PR as structured JSON (file, line, rule or test, fix) instead of scrolling logs, and the final state is a required check.",
  notApplicable: () => null,
  requires: (profile, packs) => commandsOf(packs)?.cliRequirement(profile) ?? [],
  isInstalled: ({ root }) => statusInstalled(root),
  install: (ctx) => {
    const text = readText(ctx.root, CI_FILE);
    return text === null
      ? err(appError("not-applicable", `${CI_FILE} does not exist`, { file: CI_FILE, rule: "pr-feedback", fix: "Run `guardrails apply ci-workflow` first; it already includes the status job." }))
      : installed([writeManaged(ctx.root, CI_FILE, ensureStatusJob(text, ciPlan(ctx.profile, ctx.packs)))], ["Re-run `guardrails apply branch-protection` so `status` becomes a required check."]);
  },
  verify: ({ root }) => {
    const text = readText(root, CI_FILE) ?? "";
    return [
      { name: "job status runs pr-status with --comment", ok: statusInstalled(root) && text.includes("pr-status") && text.includes("--comment"), detail: CI_FILE },
      { name: "diagnostics uploaded as artifact", ok: text.includes("upload-artifact"), detail: "guardrails-diagnostics" },
      noEscapes(root, CI_FILE),
    ];
  },
};

export const autoMerge: Constraint = {
  ...simple("auto-merge", "Auto-merge only when every required check is green", "`gh pr merge --auto` waits for the required checks, so a green PR merges without a human and a red one never does.", AUTO_MERGE_FILE, () => renderAutoMergeWorkflow(), [
    "Label a PR `automerge` (or run `gh pr merge --auto --squash`) to queue it. Requires `allow_auto_merge` on the repo: branch-protection sets it.",
  ]),
  verify: ({ root }) => [...fileChecks(root, [AUTO_MERGE_FILE]), { name: "uses --auto", ok: (readText(root, AUTO_MERGE_FILE) ?? "").includes("gh pr merge --auto"), detail: AUTO_MERGE_FILE }],
};

export const rollback: Constraint = {
  id: "rollback",
  title: "Safe rollback: one-click revert PR and a post-merge smoke that reports a broken base",
  layer: "github",
  why: "A broken base must be noticed within minutes and undone by a revert that goes through the same CI.",
  notApplicable: () => null,
  requires: () => [],
  isInstalled: ({ root }) => exists(root, ROLLBACK_FILE) && exists(root, POST_MERGE_FILE),
  install: ({ root, profile, packs }) =>
    andThen(writeIfAbsent(root, ROLLBACK_FILE, renderRollbackWorkflow(profile), "rollback"), (revert) =>
      andThen(writeIfAbsent(root, POST_MERGE_FILE, renderPostMergeWorkflow(profile, ciPlan(profile, packs)), "rollback"), (smoke) =>
        installed([revert, smoke], ["Enable Settings > Actions > Allow GitHub Actions to create pull requests so the rollback workflow can open the revert PR."]),
      ),
    ),
  verify: ({ root }) => [...fileChecks(root, [ROLLBACK_FILE, POST_MERGE_FILE]), noEscapes(root, POST_MERGE_FILE)],
};

export const dependabot = simple("dependabot", "Dependabot PRs for each ecosystem and GitHub Actions", "Dependency updates arrive as PRs that go through the same blocking CI.", ".github/dependabot.yml", ({ profile, packs }) => renderDependabot(profile, ciPlan(profile, packs)));

export const codeowners: Constraint = {
  id: "codeowners",
  title: "CODEOWNERS",
  layer: "github",
  why: "Every change has a named owner, so reviews and alerts reach a person.",
  notApplicable: () => null,
  requires: () => [],
  isInstalled: ({ root }) => exists(root, ".github/CODEOWNERS"),
  install: ({ root, owner }) =>
    owner === undefined || !/^@[\w.-]+(\/[\w.-]+)?$/.test(owner)
      ? err(appError("usage", "codeowners needs the GitHub owner: --owner @user or --owner @org/team", { rule: "codeowners", fix: "Run `guardrails apply codeowners --owner @your-user`." }))
      : andThen(writeIfAbsent(root, ".github/CODEOWNERS", `* ${owner}\n`, "codeowners"), (change) => installed([change])),
  verify: ({ root }) => [{ name: "CODEOWNERS has an owner line", ok: /^\*\s+@/m.test(readText(root, ".github/CODEOWNERS") ?? ""), detail: ".github/CODEOWNERS" }],
};

export const prTemplate: Constraint = {
  ...simple("pr-template", "Pull request template with the guardrails checklist", "The checklist makes the agent state what it checked and what it did not touch.", ".github/pull_request_template.md", () => renderPrTemplate()),
  verify: ({ root }) => [...fileChecks(root, [".github/pull_request_template.md"]), { name: "has checklist items", ok: (readText(root, ".github/pull_request_template.md") ?? "").includes("- [ ]"), detail: "checklist" }],
};

function protectionCommand(profile: Profile): string {
  return profile.git.remote === null ? `sh ${PROTECTION_SCRIPT}` : `sh ${PROTECTION_SCRIPT}   # targets ${profile.git.remote.owner}/${profile.git.remote.repo}`;
}

function executeProtection(ctx: Ctx): Installed {
  if (ctx.profile.git.remote === null) return err(appError("not-applicable", "no GitHub remote named origin", { rule: "branch-protection", fix: "Add the remote (`git remote add origin <url>`) and run again." }));
  const result = runShellScript(ctx.root, PROTECTION_SCRIPT);
  return result.ok ? installed([], ["Ruleset guardrails-base applied on GitHub."]) : err(appError("verify-failed", `gh api failed: ${result.detail}`, { file: PROTECTION_SCRIPT, fix: "Check `gh auth status` and that you have admin rights on the repo." }));
}

export const branchProtection: Constraint = {
  id: "branch-protection",
  title: "Base branch protected: PR required, checks required, branch up to date, no force-push, no bypass",
  layer: "github",
  why: "The agent can only reach the base branch through a PR that passed CI.",
  notApplicable: (profile) => (profile.git.isRepo ? null : "not a git repository"),
  requires: () => [],
  isInstalled: ({ root }) => exists(root, PROTECTION_SCRIPT) && exists(root, RULESET_FILE),
  install: (ctx) => {
    const changes = [writeManaged(ctx.root, RULESET_FILE, stringifyJson(renderRuleset(ctx.profile))), writeManaged(ctx.root, PROTECTION_SCRIPT, renderProtectionScript(), 0o755)];
    if (ctx.execute !== true) {
      return installed(changes, [`Not applied to GitHub. When Ivan asks for it, run: ${protectionCommand(ctx.profile)} (or \`guardrails apply branch-protection --execute\`). Needs gh authenticated with admin rights on the repo.`]);
    }
    return map(executeProtection(ctx), (done) => ({ ...done, changes }));
  },
  verify: ({ root, profile }) => {
    const syntax = shellSyntax(root, PROTECTION_SCRIPT);
    const text = JSON.stringify(readJsonRecord(root, RULESET_FILE) ?? {});
    return [
      { name: "protection script syntax", ok: syntax.ok, detail: syntax.detail },
      { name: "ruleset targets the base branch", ok: text.includes(`refs/heads/${profile.git.baseBranch}`), detail: profile.git.baseBranch },
      { name: "ruleset requires PR, checks, no force-push, no deletion", ok: ["pull_request", "required_status_checks", "non_fast_forward", "deletion"].every((type) => text.includes(`"${type}"`)), detail: RULESET_FILE },
      { name: "ruleset has no bypass actors", ok: text.includes('"bypass_actors":[]'), detail: "bypass_actors is empty" },
    ];
  },
};

export const GITHUB_CONSTRAINTS: readonly Constraint[] = Object.freeze([ciWorkflow, prFeedback, branchProtection, autoMerge, rollback, dependabot, codeowners, prTemplate]);
