# guardrails

CLI for AI agents. It turns repeated agent mistakes into deterministic checks (ESLint, TypeScript, git hooks, Claude hooks, CI, GitHub rulesets) instead of prose. The agent generates; the environment validates and answers "fix this" (file, line, rule, how) or "all good".

Based on Lauren Tan's talk "All Code Is Slop (Except Mine)". Next/React/TypeScript first. Zero runtime dependencies.

```
pnpm install && pnpm build
node dist/cli.js <command> --cwd <repo> --json
```

| command | what it does |
| --- | --- |
| `detect` | reads the repo, writes `.guardrails/profile.json` |
| `plan` | gaps between the repo and the constraint catalog |
| `apply <id>` | installs one constraint (ESLint rule, git hook, Claude hook, CI, GitHub files) and verifies it |
| `check [paths]` | runs ESLint, tsc, exact-deps and disable-reason scan; `diagnostics[]` with `file, line, column, rule, message, fix` |
| `add-rule <name>` | scaffolds an ESLint rule plus its test from a correction; `--promote` raises it to `error` at 0 violations |
| `self-check` | `check` + `audit` in one run (eslint and tsc once, in parallel); the repo's own CI runs it and fails on a single violation |
| `audit` | violations, `eslint-disable` without reason, rules at warn, type errors, layers, branch protection state |
| `agents-md` | writes the guardrails block of `AGENTS.md` (flow detect, plan, apply, check, audit) |

Exit codes: `0` ok, `1` findings, `2` usage, `3` precondition/conflict/missing dependency, `4` verification failed.

Safety: never prompts, never overwrites a file it does not own (conflicts exit 3), never installs packages (prints the exact command), never touches GitHub unless `apply branch-protection --execute` is passed.

Rules live in `eslint/guardrails/` of the target repo, with one `*.test.mjs` per rule (run with `node --test`). Rule files and hooks under `catalog-assets/` come from `claude-kit`.

Plan and catalog: `planning/plan.md`.

## Architecture

```
src/domain   pure: types, Result, profile derivation, renderers, parsers (no I/O; enforced by guardrails/import-boundaries)
src/infra    thin I/O edge: fs (memoized reads), exec, eslint, tsc, gh, git
src/app      constraints and commands; orchestrate infra with domain, return Result
src/cli.ts   entry point
```

The repo enforces on itself every constraint it installs elsewhere (`pnpm self-check`). JSON output carries `timingMs` (and `phasesMs` for check, audit and self-check).
