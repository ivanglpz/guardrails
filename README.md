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
src/core/{domain,infra,app}   language-agnostic: Result, Pack interface, registry, facts, commands, git/Claude/GitHub layers
src/packs/<id>/{domain,infra,app}   one folder per ecosystem; index.ts exports the Pack
src/packs/index.ts            the pack registry (injected into the core from src/cli.ts)
src/cli.ts                    entry point
```

Packs stack through `extends`: `js-ts` (base) <- `node`, `react` <- `react-native`, `nextjs`. `detect` activates every pack whose confidence is at least 0.5 plus the packs they extend, and `.guardrails/profile.json` lists them in `packs` with one slice per pack in `stack`. The core never imports a pack (enforced by `.guardrails/layers.json`). See AGENTS.md for how a Python or Go pack would be added.

The repo enforces on itself every constraint it installs elsewhere (`pnpm self-check`). JSON output carries `timingMs` (and `phasesMs` for check, audit and self-check).

## init, ratchet and learn

`guardrails init` is the one-step entry point: it detects, activates the packs, installs the strongest set of constraints (rules that start at 0 violations go to `error`, the rest to `warn` with a count in `.guardrails/baseline.json`), writes AGENTS.md and ends with `next[]` for the agent. It is idempotent, supports `--dry-run`, `--json` and `--install`, backs up the files it edits in `.guardrails/backup/` and never runs the ruleset script.

The ratchet runs inside `check`: a rule at `warn` may have at most its baseline count, the baseline only goes down, a rule that reaches 0 moves to `error` by itself, and more than the baseline is the error `ratchet/<rule>`. Verdicts are `clean`, `debt` (only baseline warnings) and `fix`.

`guardrails learn` proposes constraints and rules from the check history (`.guardrails/history.jsonl`), fix commits, review comments and CI failures. Numeric limits live in one table with their reason: `src/core/domain/thresholds.ts`.
