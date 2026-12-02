import { execCommand, packageRunCommand } from "./profile-pure.js";
import type { PackageManager, Profile } from "./types.js";

export const CI_FILE = ".github/workflows/guardrails-ci.yml";
export const CI_JOB = "check";

function installCommand(pm: PackageManager): string {
  if (pm === "pnpm") return "pnpm install --frozen-lockfile --ignore-scripts";
  if (pm === "yarn") return "yarn install --frozen-lockfile --ignore-scripts";
  if (pm === "bun") return "bun install --frozen-lockfile";
  return "npm ci --ignore-scripts";
}

function setupSteps(profile: Profile): readonly string[] {
  const pm = profile.packageManager;
  const cache = pm === "bun" ? [] : [`          cache: ${pm}`];
  return [
    "      - uses: actions/checkout@v4",
    ...(pm === "pnpm" ? ["      - uses: pnpm/action-setup@v4"] : []),
    ...(pm === "bun" ? ["      - uses: oven-sh/setup-bun@v2"] : []),
    "      - uses: actions/setup-node@v4",
    "        with:",
    "          node-version: lts/*",
    ...cache,
    `      - run: ${installCommand(pm)}`,
  ];
}

function scriptSteps(profile: Profile, names: readonly (keyof Profile["scripts"])[]): readonly string[] {
  const available = names.filter((name) => profile.scripts[name]);
  return available.map((name) => `      - run: ${packageRunCommand(profile.packageManager, name)}`);
}

export function renderCiWorkflow(profile: Profile, hasExactDeps: boolean, hasBuild: boolean): string {
  return [
    "name: Guardrails CI",
    "",
    "on:",
    "  pull_request:",
    "  push:",
    `    branches: [${profile.git.baseBranch}]`,
    "",
    "concurrency:",
    "  group: guardrails-ci-${{ github.ref }}",
    "  cancel-in-progress: true",
    "",
    "permissions:",
    "  contents: read",
    "",
    "jobs:",
    `  ${CI_JOB}:`,
    "    runs-on: ubuntu-latest",
    "    timeout-minutes: 20",
    "    steps:",
    ...setupSteps(profile),
    ...(hasExactDeps ? ["      - run: node scripts/check-exact-deps.mjs"] : []),
    ...scriptSteps(profile, ["lint", "typecheck", "test"]),
    ...(hasBuild ? [`      - run: ${packageRunCommand(profile.packageManager, "build")}`] : []),
    `      - run: ${execCommand(profile.packageManager, "guardrails", "check --json")}`,
    "",
  ].join("\n");
}

export const ROLLBACK_FILE = ".github/workflows/guardrails-rollback.yml";
export const POST_MERGE_FILE = ".github/workflows/guardrails-post-merge.yml";
export const AUTO_MERGE_FILE = ".github/workflows/guardrails-auto-merge.yml";

export function renderPostMergeWorkflow(profile: Profile, hasBuild: boolean): string {
  return [
    "name: Guardrails post-merge smoke",
    "",
    "on:",
    "  push:",
    `    branches: [${profile.git.baseBranch}]`,
    "",
    "permissions:",
    "  contents: read",
    "  issues: write",
    "",
    "jobs:",
    "  smoke:",
    "    runs-on: ubuntu-latest",
    "    timeout-minutes: 20",
    "    steps:",
    ...setupSteps(profile),
    ...scriptSteps(profile, ["lint", "typecheck", "test"]),
    ...(hasBuild ? [`      - run: ${packageRunCommand(profile.packageManager, "build")}`] : []),
    "      - if: failure()",
    "        env:",
    "          GH_TOKEN: ${{ github.token }}",
    "        run: |",
    '          gh issue create --title "Base branch broken at ${GITHUB_SHA::8}" \\',
    '            --body "The smoke run failed on ${GITHUB_SHA}. Revert with: gh workflow run guardrails-rollback.yml -f sha=${GITHUB_SHA}"',
    "",
  ].join("\n");
}

function rollbackScript(base: string): readonly string[] {
  return [
    '          git config user.name "github-actions[bot]"',
    '          git config user.email "41898282+github-actions[bot]@users.noreply.github.com"',
    '          branch="revert/${SHA::8}"',
    '          git switch -c "$branch"',
    '          if [ "$(git rev-list --parents -n1 "$SHA" | wc -w)" -gt 2 ]; then',
    '            git revert --no-edit -m 1 "$SHA"',
    "          else",
    '            git revert --no-edit "$SHA"',
    "          fi",
    '          git push origin "$branch"',
    `          gh pr create --base ${base} --head "$branch" --title "revert: $SHA" --body "Reverts $SHA. It merges only when CI is green."`,
  ];
}

export function renderRollbackWorkflow(profile: Profile): string {
  const base = profile.git.baseBranch;
  return [
    "name: Guardrails rollback",
    "",
    "on:",
    "  workflow_dispatch:",
    "    inputs:",
    "      sha:",
    `        description: Commit on ${base} to revert`,
    "        required: true",
    "",
    "permissions:",
    "  contents: write",
    "  pull-requests: write",
    "",
    "jobs:",
    "  revert:",
    "    runs-on: ubuntu-latest",
    "    steps:",
    "      - uses: actions/checkout@v4",
    "        with:",
    `          ref: ${base}`,
    "          fetch-depth: 0",
    "      - env:",
    "          SHA: ${{ inputs.sha }}",
    "          GH_TOKEN: ${{ github.token }}",
    "        run: |",
    ...rollbackScript(base),
    "",
  ].join("\n");
}

export function renderAutoMergeWorkflow(): string {
  return [
    "name: Guardrails auto-merge",
    "",
    "on:",
    "  pull_request:",
    "    types: [opened, reopened, ready_for_review, labeled]",
    "",
    "permissions:",
    "  contents: write",
    "  pull-requests: write",
    "",
    "jobs:",
    "  auto-merge:",
    "    if: ${{ !github.event.pull_request.draft && contains(github.event.pull_request.labels.*.name, 'automerge') }}",
    "    runs-on: ubuntu-latest",
    "    steps:",
    "      - env:",
    "          GH_TOKEN: ${{ github.token }}",
    "          PR_URL: ${{ github.event.pull_request.html_url }}",
    "        run: gh pr merge --auto --squash \"$PR_URL\"",
    "",
  ].join("\n");
}

export function renderDependabot(profile: Profile): string {
  return [
    "version: 2",
    "updates:",
    '  - package-ecosystem: "npm"',
    '    directory: "/"',
    "    schedule:",
    '      interval: "weekly"',
    "    open-pull-requests-limit: 5",
    `    target-branch: "${profile.git.baseBranch}"`,
    '  - package-ecosystem: "github-actions"',
    '    directory: "/"',
    "    schedule:",
    '      interval: "weekly"',
    `    target-branch: "${profile.git.baseBranch}"`,
    "",
  ].join("\n");
}

export function renderPrTemplate(): string {
  return [
    "## What and why",
    "",
    "## Checklist",
    "",
    "- [ ] `guardrails check --json` returns `verdict: clean`",
    "- [ ] No `eslint-disable`, `@ts-ignore` or `any` was added to silence a rule",
    "- [ ] No rule was moved from `error` to `warn` or removed",
    "- [ ] Tests cover the behaviour that changed",
    "- [ ] The branch is `type/kebab` and this PR targets the base branch",
    "- [ ] Rollback is a plain revert of this PR (no data migration or manual step)",
    "",
  ].join("\n");
}

export function renderRuleset(profile: Profile): Readonly<Record<string, unknown>> {
  return {
    name: "guardrails-base",
    target: "branch",
    enforcement: "active",
    conditions: { ref_name: { include: [`refs/heads/${profile.git.baseBranch}`], exclude: [] } },
    bypass_actors: [],
    rules: [
      { type: "deletion" },
      { type: "non_fast_forward" },
      {
        type: "pull_request",
        parameters: {
          required_approving_review_count: 0,
          dismiss_stale_reviews_on_push: true,
          require_code_owner_review: false,
          require_last_push_approval: false,
          required_review_thread_resolution: true,
        },
      },
      {
        type: "required_status_checks",
        parameters: { strict_required_status_checks_policy: true, required_status_checks: [{ context: CI_JOB }] },
      },
    ],
  };
}

export const PROTECTION_DIR = ".guardrails/github";
export const RULESET_FILE = `${PROTECTION_DIR}/ruleset.json`;
export const PROTECTION_SCRIPT = `${PROTECTION_DIR}/branch-protection.sh`;

export function renderProtectionScript(): string {
  return [
    "#!/bin/sh",
    "set -eu",
    'dir=$(cd "$(dirname "$0")" && pwd)',
    'repo=$(gh repo view --json nameWithOwner --jq .nameWithOwner)',
    'existing=$(gh api "repos/$repo/rulesets" --jq \'.[] | select(.name == "guardrails-base") | .id\')',
    'if [ -n "$existing" ]; then',
    '  gh api --method PUT "repos/$repo/rulesets/$existing" --input "$dir/ruleset.json"',
    "else",
    '  gh api --method POST "repos/$repo/rulesets" --input "$dir/ruleset.json"',
    "fi",
    'gh api --method PATCH "repos/$repo" -f allow_auto_merge=true -f delete_branch_on_merge=true -f allow_squash_merge=true > /dev/null',
    "",
  ].join("\n");
}
