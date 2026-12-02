import { join } from "node:path";
import { GuardrailsError } from "../errors.js";
import type { Check, Profile } from "../types.js";
import { exists, readJsonRecord, readText, writeIfAbsent, writeManaged } from "../lib/fs.js";
import { stringifyJson } from "../lib/json.js";
import { run } from "../lib/exec.js";
import { outcome } from "./types.js";
import type { Constraint, Ctx } from "./types.js";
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
  renderPostMergeWorkflow,
  renderPrTemplate,
  renderProtectionScript,
  renderRollbackWorkflow,
  renderRuleset,
} from "./workflows.js";

const FORBIDDEN_IN_CI = [/\|\|\s*true/, /continue-on-error/, /--no-verify/];

function hasBuildScript(root: string): boolean {
  const scripts = readJsonRecord(root, "package.json")?.["scripts"];
  return typeof scripts === "object" && scripts !== null && "build" in scripts;
}

function fileChecks(root: string, files: readonly string[]): Check[] {
  return files.map((file) => ({ name: `${file} exists`, ok: exists(root, file), detail: file }));
}

function noEscapes(root: string, file: string): Check {
  const text = readText(root, file) ?? "";
  const found = FORBIDDEN_IN_CI.filter((pattern) => pattern.test(text)).map((pattern) => pattern.source);
  return { name: `${file} has no escape hatches`, ok: found.length === 0, detail: found.length === 0 ? "no `|| true`, continue-on-error or --no-verify" : `found: ${found.join(", ")}` };
}

export const ciWorkflow: Constraint = {
  id: "ci-workflow",
  title: "Blocking CI on every PR: lint, typecheck, tests, build, guardrails check",
  layer: "ci",
  why: "The last automatic gate before the base branch; nothing red can merge.",
  notApplicable: () => null,
  requires: (profile) => (profile.guardrails.installed ? [] : [{ pkg: "guardrails", reason: "the CI step runs `guardrails check --json`; add this CLI as a devDependency (link: or git URL until it is published)" }]),
  isInstalled: ({ root }) => exists(root, CI_FILE),
  install: ({ root, profile }) => {
    if (!profile.scripts.lint && !profile.scripts.typecheck) {
      throw new GuardrailsError("not-applicable", "ci-workflow needs lint and typecheck scripts in package.json", { file: "package.json", rule: "ci-workflow", fix: "Run `guardrails apply pkg-scripts` first." });
    }
    const content = renderCiWorkflow(profile, exists(root, "scripts/check-exact-deps.mjs"), hasBuildScript(root));
    return outcome([writeIfAbsent(root, CI_FILE, content, "ci-workflow")], ["Mark the job `check` as a required status check: `guardrails apply branch-protection` does it in the ruleset."]);
  },
  verify: ({ root }) => [
    ...fileChecks(root, [CI_FILE]),
    noEscapes(root, CI_FILE),
    { name: "job check runs guardrails check --json", ok: (readText(root, CI_FILE) ?? "").includes("guardrails check --json"), detail: CI_FILE },
  ],
};

export const autoMerge: Constraint = {
  id: "auto-merge",
  title: "Auto-merge only when every required check is green",
  layer: "github",
  why: "`gh pr merge --auto` waits for the required checks, so a green PR merges without a human and a red one never does.",
  notApplicable: () => null,
  requires: () => [],
  isInstalled: ({ root }) => exists(root, AUTO_MERGE_FILE),
  install: ({ root }) => outcome([writeIfAbsent(root, AUTO_MERGE_FILE, renderAutoMergeWorkflow(), "auto-merge")], ["Label a PR `automerge` (or run `gh pr merge --auto --squash`) to queue it. Requires `allow_auto_merge` on the repo: branch-protection sets it."]),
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
  install: ({ root, profile }) =>
    outcome(
      [
        writeIfAbsent(root, ROLLBACK_FILE, renderRollbackWorkflow(profile), "rollback"),
        writeIfAbsent(root, POST_MERGE_FILE, renderPostMergeWorkflow(profile, hasBuildScript(root)), "rollback"),
      ],
      ["Enable Settings > Actions > Allow GitHub Actions to create pull requests so the rollback workflow can open the revert PR."],
    ),
  verify: ({ root }) => [...fileChecks(root, [ROLLBACK_FILE, POST_MERGE_FILE]), noEscapes(root, POST_MERGE_FILE)],
};

export const dependabot: Constraint = {
  id: "dependabot",
  title: "Dependabot PRs for npm and GitHub Actions",
  layer: "github",
  why: "Dependency updates arrive as PRs that go through the same blocking CI.",
  notApplicable: () => null,
  requires: () => [],
  isInstalled: ({ root }) => exists(root, ".github/dependabot.yml"),
  install: ({ root, profile }) => outcome([writeIfAbsent(root, ".github/dependabot.yml", renderDependabot(profile), "dependabot")]),
  verify: ({ root }) => fileChecks(root, [".github/dependabot.yml"]),
};

export const codeowners: Constraint = {
  id: "codeowners",
  title: "CODEOWNERS",
  layer: "github",
  why: "Every change has a named owner, so reviews and alerts reach a person.",
  notApplicable: () => null,
  requires: () => [],
  isInstalled: ({ root }) => exists(root, ".github/CODEOWNERS"),
  install: ({ root, owner }) => {
    if (owner === undefined || !/^@[\w.-]+(\/[\w.-]+)?$/.test(owner)) {
      throw new GuardrailsError("usage", "codeowners needs the GitHub owner: --owner @user or --owner @org/team", { rule: "codeowners", fix: "Run `guardrails apply codeowners --owner @your-user`." });
    }
    return outcome([writeIfAbsent(root, ".github/CODEOWNERS", `* ${owner}\n`, "codeowners")]);
  },
  verify: ({ root }) => [{ name: "CODEOWNERS has an owner line", ok: /^\*\s+@/m.test(readText(root, ".github/CODEOWNERS") ?? ""), detail: ".github/CODEOWNERS" }],
};

export const prTemplate: Constraint = {
  id: "pr-template",
  title: "Pull request template with the guardrails checklist",
  layer: "github",
  why: "The checklist makes the agent state what it checked and what it did not touch.",
  notApplicable: () => null,
  requires: () => [],
  isInstalled: ({ root }) => exists(root, ".github/pull_request_template.md"),
  install: ({ root }) => outcome([writeIfAbsent(root, ".github/pull_request_template.md", renderPrTemplate(), "pr-template")]),
  verify: ({ root }) => [...fileChecks(root, [".github/pull_request_template.md"]), { name: "has checklist items", ok: (readText(root, ".github/pull_request_template.md") ?? "").includes("- [ ]"), detail: "checklist" }],
};

export function protectionCommand(profile: Profile): string {
  return profile.git.remote === null ? `sh ${PROTECTION_SCRIPT}` : `sh ${PROTECTION_SCRIPT}   # targets ${profile.git.remote.owner}/${profile.git.remote.repo}`;
}

export const branchProtection: Constraint = {
  id: "branch-protection",
  title: "Base branch protected: PR required, checks required, branch up to date, no force-push, no bypass",
  layer: "github",
  why: "The agent can only reach the base branch through a PR that passed CI.",
  notApplicable: (profile) => (profile.git.isRepo ? null : "not a git repository"),
  requires: () => [],
  isInstalled: ({ root }) => exists(root, PROTECTION_SCRIPT) && exists(root, RULESET_FILE),
  install: (ctx: Ctx) => {
    const { root, profile } = ctx;
    const changes = [
      writeManaged(root, RULESET_FILE, stringifyJson(renderRuleset(profile))),
      writeManaged(root, PROTECTION_SCRIPT, renderProtectionScript(), 0o755),
    ];
    if (ctx.execute !== true) {
      return outcome(changes, [`Not applied to GitHub. When Ivan asks for it, run: ${protectionCommand(profile)} (or \`guardrails apply branch-protection --execute\`). Needs gh authenticated with admin rights on the repo.`]);
    }
    if (profile.git.remote === null) {
      throw new GuardrailsError("not-applicable", "no GitHub remote named origin", { rule: "branch-protection", fix: "Add the remote (`git remote add origin <url>`) and run again." });
    }
    const result = run("sh", [join(root, PROTECTION_SCRIPT)], root);
    if (result.status !== 0) {
      throw new GuardrailsError("verify-failed", `gh api failed: ${result.stderr.trim()}`, { file: PROTECTION_SCRIPT, fix: "Check `gh auth status` and that you have admin rights on the repo." });
    }
    return outcome(changes, ["Ruleset guardrails-base applied on GitHub."]);
  },
  verify: ({ root, profile }) => {
    const syntax = run("sh", ["-n", join(root, PROTECTION_SCRIPT)], root);
    const ruleset = readJsonRecord(root, RULESET_FILE);
    const text = JSON.stringify(ruleset ?? {});
    return [
      { name: "protection script syntax", ok: syntax.status === 0, detail: syntax.status === 0 ? "sh -n passed" : syntax.stderr.trim() },
      { name: "ruleset targets the base branch", ok: text.includes(`refs/heads/${profile.git.baseBranch}`), detail: profile.git.baseBranch },
      { name: "ruleset requires PR, checks, no force-push, no deletion", ok: ["pull_request", "required_status_checks", "non_fast_forward", "deletion"].every((type) => text.includes(`"${type}"`)), detail: RULESET_FILE },
      { name: "ruleset has no bypass actors", ok: text.includes('"bypass_actors":[]'), detail: "bypass_actors is empty" },
    ];
  },
};

export const GITHUB_CONSTRAINTS: readonly Constraint[] = [ciWorkflow, branchProtection, autoMerge, rollback, dependabot, codeowners, prTemplate];
