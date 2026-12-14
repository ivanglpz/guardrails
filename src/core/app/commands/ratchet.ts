import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { DIAGNOSTIC_LIMIT, prioritize, renderCheckText, summarize } from "../../domain/check-report.js";
import { appError, EXIT } from "../../domain/errors.js";
import type { AppError } from "../../domain/errors.js";
import type { Pack } from "../../domain/pack.js";
import { err, ok } from "../../domain/result.js";
import type { Result } from "../../domain/result.js";
import { mergeShards, parseShardFile } from "../../domain/shard.js";
import type { ShardFile } from "../../domain/shard.js";
import type { CommandOutput } from "../../domain/types.js";
import type { ParsedArgs } from "../args.js";
import { buildSession } from "../session.js";

function readShards(args: ParsedArgs): Result<readonly ShardFile[], AppError> {
  if (args.positionals.length === 0) {
    return err(appError("usage", "ratchet needs the shard files written by `check --shard i/n --counts-out <file>`", { fix: "Run `guardrails ratchet shards/*.json` after downloading every shard artifact." }));
  }
  const files = args.positionals.map((path) => ({ path, file: parseShardFile(readFileSync(resolve(args.cwd, path), "utf8")) }));
  const bad = files.find((entry) => entry.file === null);
  return bad === undefined ? ok(files.flatMap((entry) => (entry.file === null ? [] : [entry.file]))) : err(appError("usage", `${bad.path} is not a shard counts file`, { file: bad.path, fix: "Produce it with `guardrails check --shard i/n --counts-out <file>`." }));
}

export function ratchetCommand(args: ParsedArgs, registry: readonly Pack[]): Result<CommandOutput, AppError> {
  const session = buildSession(args.cwd, registry);
  if (!session.ok) return session;
  const shards = readShards(args);
  if (!shards.ok) return shards;
  const merged = mergeShards(shards.value);
  if (merged.missing.length > 0) {
    return err(appError("conflict", `missing shards ${merged.missing.join(", ")} of ${String(merged.count)}: the ratchet needs every shard to sum the counts`, { fix: "Make the ratchet job depend on the whole static matrix and download every guardrails-ratchet-* artifact." }));
  }
  const { profile, packs } = session.value;
  const diagnostics = packs.flatMap((pack) => pack.ratchet?.({ root: args.cwd, profile, packs }, merged.packs[pack.id] ?? {}) ?? []);
  const summary = summarize(diagnostics);
  const shown = prioritize(diagnostics, DIAGNOSTIC_LIMIT);
  return ok({
    exit: summary.errors > 0 ? EXIT.findings : EXIT.ok,
    data: { verdict: summary.errors > 0 ? "fix" : "clean", shards: merged.count, counts: merged.packs, summary, diagnostics: shown.items },
    text: renderCheckText(shown.items, summary, shown.truncated, []),
  });
}
