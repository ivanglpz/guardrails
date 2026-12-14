#!/usr/bin/env node
import { appError } from "./core/domain/errors.js";
import { parseCli } from "./core/app/args.js";
import { emitError, emitResult } from "./core/app/output.js";
import type { Emitted } from "./core/app/output.js";
import { runCommand } from "./core/app/run.js";
import { timed } from "./core/app/timing.js";
import { PACKS } from "./packs/index.js";

const HELP = `guardrails: turns repeated agent mistakes into deterministic checks.

One step: init. Flow: detect -> plan -> apply <id> -> check (loop) -> audit. Every command takes --json, never prompts.

  init [--dry-run] [--install] [--owner @u]
                               detect, pick packs, install the strongest set, set the ratchet baseline
  learn [--open-issue]         propose new rules and speed-ups (slow rules, slow or duplicated CI steps) from check history, fix commits, reviews and CI;
                               --open-issue files them as one GitHub issue (updated in place)
  detect                       read the repo, activate packs, write .guardrails/profile.json
  plan                         gaps between the repo and the constraint catalog
  apply <id> [--dry-run]       install a constraint and verify it
                               codeowners needs --owner @user; branch-protection --execute runs gh api
  check [paths...] [--shard i/n] [--no-cache] [--lock-timeout s]
                               every active pack's linters, typechecks and rules: diagnostics with file, line, rule, fix;
                               with paths, only those files (tsc errors filtered by path); --shard i/n takes the i-th of n slices of the tracked source files (CI matrix); one heavy run per machine, results cached by tree hash
  ratchet <shard.json...>      sum the per-shard counts (check --shard i/n --counts-out f.json) and compare them with the baseline: the global ratchet
  add-rule <name> --message ... [--selector --bad --good --files --pack] | --promote
                               scaffold a lint rule + test from a correction (the pack that owns rules)
  audit                        metrics per pack: violations, suppressions without reason, rules in warn
  self-check                   check + audit in one run (tools run once, in parallel)
  agents-md                    write AGENTS.md describing this flow
  pr-status [--pr N --wait --comment --ignore a,b --ignore-pending]
                               failing checks of the current PR as JSON: check, file, line, rule or test, fix
  pr-repair [--pr N --wait]    pr-status plus the attempt counter: fix, push, run again; escalates after 3

Global flags: --json  --cwd <dir>  -h   (audit, self-check: --offline skips the GitHub query)
Exit codes: 0 ok, 1 findings, 2 usage, 3 precondition/conflict/missing dependency, 4 verification failed.
Env: GUARDRAILS_MAX_JOBS (heavy runs per machine, default 1), GUARDRAILS_LOCK_TIMEOUT_MS, GUARDRAILS_MAX_OLD_SPACE_MB, GUARDRAILS_CACHE_DIR,
     GUARDRAILS_ESLINT_THREADS (ESLint workers, default min(4, cpus-1)), GUARDRAILS_NATIVE_CYCLES=0 (leave import/no-cycle to ESLint).
JSON output includes timingMs for the command (check, audit and self-check add phasesMs).
`;

async function main(argv: readonly string[]): Promise<Emitted> {
  const json = argv.includes("--json");
  const parsed = parseCli(argv, process.cwd());
  if (!parsed.ok) return emitError(argv[0] ?? "help", parsed.error, json, 0);
  if (parsed.value.command === "help") return { stdout: HELP, stderr: "", exit: 0 };
  const args = parsed.value;
  const run = await timed(() => runCommand(args, PACKS));
  return run.value.ok ? emitResult(args.command, run.value.value, args.json, run.ms) : emitError(args.command, run.value.error, args.json, run.ms);
}

function finish(out: Emitted): void {
  process.stderr.write(out.stderr);
  process.stdout.write(out.stdout, () => process.exit(out.exit));
}

function internalFailure(cause: unknown): Emitted {
  const error = appError("internal", cause instanceof Error ? cause.message : String(cause), { fix: "Report this as a bug in guardrails with the command you ran." });
  return { stdout: "", stderr: `error[${error.code}]: ${error.message}\n  fix: ${error.fix}\n`, exit: 4 };
}

main(process.argv.slice(2)).then(finish, (cause: unknown) => {
  finish(internalFailure(cause));
});
