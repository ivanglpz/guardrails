import type { Profile } from "./types.js";

export const CI_FILE = ".github/workflows/guardrails-ci.yml";
export const CI_JOB = "check";
export const STATIC_JOB = "static";
export const VERIFY_JOB = "verify";
export const STATUS_JOB = "status";
export const RATCHET_JOB = "ratchet";

export interface CiPlan {
  readonly setup: readonly string[];
  readonly steps: readonly string[];
  readonly ciSteps: readonly string[];
  readonly cliCheck: string;
  readonly cliRatchet: string;
  readonly shards: number;
  readonly cliStatus: string;
  readonly dependabot: readonly { readonly ecosystem: string; readonly directory: string }[];
}

const CHECKOUT_FULL: readonly string[] = ["      - uses: actions/checkout@v4", "        with:", "          fetch-depth: 0"];

export function statusJob(plan: CiPlan): readonly string[] {
  return [
    "",
    `  ${STATUS_JOB}:`,
    `    needs: ${CI_JOB}`,
    "    if: ${{ always() && github.event_name == 'pull_request' }}",
    "    runs-on: ubuntu-latest",
    "    timeout-minutes: 10",
    "    permissions:",
    "      contents: read",
    "      actions: read",
    "      checks: read",
    "      pull-requests: write",
    "    steps:",
    "      - uses: actions/checkout@v4",
    ...plan.setup,
    "      - env:",
    "          GH_TOKEN: ${{ github.token }}",
    `        run: ${plan.cliStatus} --pr \${{ github.event.pull_request.number }} > guardrails-diagnostics.json`,
    "      - if: ${{ always() }}",
    "        uses: actions/upload-artifact@v4",
    "        with:",
    "          name: guardrails-diagnostics",
    "          path: guardrails-diagnostics.json",
    "          if-no-files-found: ignore",
  ];
}

export function ensureStatusJob(text: string, plan: CiPlan): string {
  const withDepth = text.includes("fetch-depth") ? text : text.replace("      - uses: actions/checkout@v4\n      - ", `${CHECKOUT_FULL.join("\n")}\n      - `);
  return withDepth.includes(`\n  ${STATUS_JOB}:`) ? withDepth : `${withDepth.trimEnd()}\n${statusJob(plan).join("\n")}\n`;
}

const CACHE_DIR = "${{ runner.temp }}/ci-cache";

function cacheStep(name: string): readonly string[] {
  const key = `${name}-\${{ runner.os }}-\${{ hashFiles('**/*lock*') }}-\${{ github.base_ref || github.ref_name }}`;
  return ["      - uses: actions/cache@v4", "        with:", `          path: ${CACHE_DIR}`, `          key: ${key}-\${{ github.sha }}`, "          restore-keys: |", `            ${key}-`];
}

function staticJob(plan: CiPlan): readonly string[] {
  const sharded = plan.shards > 1;
  return [
    `  ${STATIC_JOB}:`,
    ...(sharded ? ["    name: static (${{ matrix.shard }})"] : []),
    "    runs-on: ubuntu-latest",
    "    timeout-minutes: 20",
    ...(sharded ? ["    strategy:", "      fail-fast: false", "      matrix:", `        shard: [${Array.from({ length: plan.shards }, (_, index) => String(index)).join(", ")}]`] : []),
    "    steps:",
    ...CHECKOUT_FULL,
    "      - name: Directory for the CLI cache",
    `        run: echo "GUARDRAILS_CACHE_DIR=${CACHE_DIR}/guardrails" >> "$GITHUB_ENV"`,
    ...plan.setup,
    ...cacheStep(sharded ? "static-${{ matrix.shard }}" : "static"),
    `      - run: ${plan.cliCheck}${sharded ? ` --shard \${{ matrix.shard }}/${String(plan.shards)} --counts-out ${COUNTS_FILE}` : ""}`,
    ...(sharded ? uploadCounts() : []),
  ];
}

const COUNTS_FILE = "guardrails-ratchet-${{ matrix.shard }}.json";

function uploadCounts(): readonly string[] {
  return ["      - if: ${{ always() }}", "        uses: actions/upload-artifact@v4", "        with:", "          name: guardrails-ratchet-${{ matrix.shard }}", `          path: ${COUNTS_FILE}`, "          if-no-files-found: ignore"];
}

function ratchetJob(plan: CiPlan): readonly string[] {
  return plan.shards <= 1
    ? []
    : [
        "",
        `  ${RATCHET_JOB}:`,
        `    needs: ${STATIC_JOB}`,
        "    if: ${{ always() }}",
        "    runs-on: ubuntu-latest",
        "    timeout-minutes: 10",
        "    steps:",
        ...CHECKOUT_FULL,
        ...plan.setup,
        "      - uses: actions/download-artifact@v4",
        "        with:",
        "          pattern: guardrails-ratchet-*",
        "          path: guardrails-ratchet",
        "          merge-multiple: true",
        `      - run: ${plan.cliRatchet}`,
      ];
}

export function ensureRatchetJob(text: string, plan: CiPlan): string {
  const shard = /^(\s*- run: .*--shard \$\{\{ matrix\.shard \}\}\/\d+)(?! --counts-out)$/m;
  if (plan.shards <= 1 || !shard.test(text) || text.includes(`\n  ${RATCHET_JOB}:`)) return text;
  const withCounts = text.replace(shard, (line) => [`${line} --counts-out ${COUNTS_FILE}`, ...uploadCounts()].join("\n"));
  const withNeeds = withCounts.replace(/needs: \[static(, verify)?\]/, (_, verify: string | undefined) => `needs: [static, ${RATCHET_JOB}${verify ?? ""}]`);
  return `${withNeeds.trimEnd()}\n${ratchetJob(plan).join("\n")}\n`;
}

function verifyJob(plan: CiPlan): readonly string[] {
  return plan.ciSteps.length === 0 ? [] : ["", `  ${VERIFY_JOB}:`, "    runs-on: ubuntu-latest", "    timeout-minutes: 20", "    steps:", "      - uses: actions/checkout@v4", ...plan.setup, ...plan.ciSteps];
}

function aggregatorJob(plan: CiPlan): readonly string[] {
  const needs = [STATIC_JOB, ...(plan.shards > 1 ? [RATCHET_JOB] : []), ...(plan.ciSteps.length === 0 ? [] : [VERIFY_JOB])];
  return [
    "",
    `  ${CI_JOB}:`,
    `    name: ${CI_JOB}`,
    "    if: ${{ always() }}",
    `    needs: [${needs.join(", ")}]`,
    "    runs-on: ubuntu-latest",
    "    steps:",
    "      - name: Every job succeeded",
    "        env:",
    "          RESULTS: ${{ join(needs.*.result, ' ') }}",
    "        run: |",
    '          echo "results: $RESULTS"',
    "          for result in $RESULTS; do",
    '            [ "$result" = "success" ] || { echo "::error::a job did not finish in success ($result)"; exit 1; }',
    "          done",
  ];
}

export function renderCiWorkflow(profile: Profile, plan: CiPlan): string {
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
    ...staticJob(plan),
    ...verifyJob(plan),
    ...ratchetJob(plan),
    ...aggregatorJob(plan),
    ...statusJob(plan),
    "",
  ].join("\n");
}

export const ROLLBACK_FILE = ".github/workflows/guardrails-rollback.yml";
export const POST_MERGE_FILE = ".github/workflows/guardrails-post-merge.yml";
export const AUTO_MERGE_FILE = ".github/workflows/guardrails-auto-merge.yml";

export function renderPostMergeWorkflow(profile: Profile, plan: CiPlan): string {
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
    "      - uses: actions/checkout@v4",
    ...plan.setup,
    ...plan.steps,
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

export function renderDependabot(profile: Profile, plan: CiPlan): string {
  const entry = (ecosystem: string, directory: string, limit: boolean): readonly string[] => [
    `  - package-ecosystem: "${ecosystem}"`,
    `    directory: "${directory}"`,
    "    schedule:",
    '      interval: "weekly"',
    ...(limit ? ["    open-pull-requests-limit: 5"] : []),
    `    target-branch: "${profile.git.baseBranch}"`,
  ];
  return [
    "version: 2",
    "updates:",
    ...plan.dependabot.flatMap((item) => entry(item.ecosystem, item.directory, true)),
    ...entry("github-actions", "/", false),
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
        parameters: { strict_required_status_checks_policy: true, required_status_checks: [{ context: CI_JOB }, { context: STATUS_JOB }] },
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

export function ensureCiStep(text: string, step: string, anchor: string): string {
  const lines = text.split("\n");
  if (lines.some((line) => line.trim() === step.trim())) return text;
  const at = lines.findIndex((line) => line.includes(anchor));
  return at === -1 ? `${text.trimEnd()}\n${step}\n` : [...lines.slice(0, at), step, ...lines.slice(at)].join("\n");
}
