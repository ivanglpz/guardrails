#!/usr/bin/env node
import { appError } from "./domain/errors.js";
import { parseCli } from "./app/args.js";
import { emitError, emitResult } from "./app/output.js";
import type { Emitted } from "./app/output.js";
import { runCommand } from "./app/run.js";
import { timed } from "./app/timing.js";

const HELP = `guardrails: turns repeated agent mistakes into deterministic checks.

Flow: detect -> plan -> apply <id> -> check (loop) -> audit. Every command takes --json, never prompts.

  detect                       read the repo, write .guardrails/profile.json
  plan                         gaps between the repo and the constraint catalog
  apply <id> [--dry-run]       install a constraint and verify it
                               codeowners needs --owner @user; branch-protection --execute runs gh api
  check [paths...]             eslint + tsc + exact-deps + disables: diagnostics with file, line, rule, fix
  add-rule <name> --message ... [--selector --bad --good --files] | --promote
                               scaffold an ESLint rule + test from a correction
  audit                        metrics: violations, eslint-disable without reason, rules in warn
  self-check                   check + audit in one run (eslint and tsc once, in parallel)
  agents-md                    write AGENTS.md describing this flow

Global flags: --json  --cwd <dir>  -h   (audit, self-check: --offline skips the GitHub query)
Exit codes: 0 ok, 1 findings, 2 usage, 3 precondition/conflict/missing dependency, 4 verification failed.
JSON output includes timingMs for the command (check, audit and self-check add phasesMs).
`;

async function main(argv: readonly string[]): Promise<Emitted> {
  const json = argv.includes("--json");
  const parsed = parseCli(argv, process.cwd());
  if (!parsed.ok) return emitError(argv[0] ?? "help", parsed.error, json, 0);
  if (parsed.value.command === "help") return { stdout: HELP, stderr: "", exit: 0 };
  const args = parsed.value;
  const run = await timed(() => runCommand(args));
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
