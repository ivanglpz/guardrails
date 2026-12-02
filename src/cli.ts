#!/usr/bin/env node
import { parseCli } from "./args.js";
import { runCommand } from "./commands/index.js";
import { emitError, emitResult } from "./output.js";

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
  agents-md                    write AGENTS.md describing this flow

Global flags: --json  --cwd <dir>  -h
Exit codes: 0 ok, 1 findings, 2 usage, 3 precondition/conflict/missing dependency, 4 verification failed.
`;

async function main(): Promise<number> {
  const wantsJson = process.argv.includes("--json");
  const command = process.argv[2] ?? "help";
  try {
    const args = parseCli(process.argv.slice(2), process.cwd());
    if (args.command === "help") {
      process.stdout.write(HELP);
      return 0;
    }
    const result = await runCommand(args);
    const out = emitResult(args.command, result, args.json);
    process.stdout.write(out.stdout);
    return out.exit;
  } catch (error) {
    const out = emitError(command, error, wantsJson);
    process.stdout.write(out.stdout);
    process.stderr.write(out.stderr);
    return out.exit;
  }
}

process.exitCode = await main();
