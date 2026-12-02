# AGENTS.md

<!-- guardrails:start -->
## Guardrails: the environment validates, you generate

You write code; this repo's tooling decides if it is correct. Never judge your own output. Run the loop below and fix what it reports. All commands take `--json`, never ask questions, and never delete or overwrite files they do not own.

### Flow

1. `pnpm exec guardrails detect --json`: read the repo and write `.guardrails/profile.json`.
2. `pnpm exec guardrails plan --json`: list gaps against the constraint catalog (`items[].status` is `gap`, `installed` or `not-applicable`). If `install` is set, run that command first.
3. `pnpm exec guardrails apply <id> --json` for each gap, in plan order. It installs the rule, hook or workflow and verifies it. Rules start at `warn` if the repo already violates them and move to `error` once violations reach 0.
4. `pnpm exec guardrails check --json`: after every change. Fix every entry in `diagnostics[]` (`file`, `line`, `rule`, `message`, `fix`) and run it again until `verdict` is `clean`.
5. `pnpm exec guardrails audit --json` (or `pnpm exec guardrails self-check --json` for check + audit with eslint and tsc run once, in parallel): metrics (violations, `eslint-disable` without reason, rules at warn, branch protection).
6. `pnpm exec guardrails add-rule <name> --message "<how to fix>" --selector "<esquery>" --bad "<code>" --good "<code>" --json`: when you were corrected for a mistake a rule could catch, turn the correction into a rule plus test. Clean existing violations to 0, then `add-rule <name> --promote`.

### Exit codes

| code | meaning |
| --- | --- |
| 0 | ok / clean |
| 1 | findings: fix the diagnostics or violations reported |
| 2 | usage error: fix the command |
| 3 | precondition, conflict or missing dependency: read `error.fix` |
| 4 | verification failed after installing: read `checks[]` and `error.fix` |

Errors in JSON look like `{ ok: false, error: { code, message, file, rule, fix } }`: change `file` as `fix` says.

### Rules for you

- Do not silence a failing check: no `eslint-disable`, `@ts-ignore`, `any`, `--no-verify`, or lowering a rule from `error` to `warn`. Change the code until the check passes.
- A rule you cannot satisfy is a rule to discuss with the user, not to bypass.
- Always work on a branch `type/kebab-case` and open a PR into `main`. Never push to `main`; never force-push.
- Merge only through `gh pr merge --auto --squash`: it waits for every required check to be green.
- If `main` breaks, revert with the rollback workflow (`gh workflow run guardrails-rollback.yml -f sha=<sha>`) instead of patching forward.

### Layers, closest to you first

1. Claude hook (`.claude/hooks/guardrails-check.sh`): lint and typecheck after every edit; its stderr is the fix list.
2. `.githooks/pre-commit`: eslint on staged files and typecheck.
3. `.githooks/commit-msg`: Conventional Commits.
4. CI (`.github/workflows/guardrails-ci.yml`): blocking lint, typecheck, tests, build and `guardrails check --json`.
<!-- guardrails:end -->
