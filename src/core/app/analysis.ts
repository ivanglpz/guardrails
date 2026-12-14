import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { readRuntime } from "../../config/runtime.js";
import type { AppError } from "../domain/errors.js";
import type { Pack, PackAnalysis } from "../domain/pack.js";
import { cacheable, normalizeScope } from "../domain/perf.js";
import { ok } from "../domain/result.js";
import type { Result } from "../domain/result.js";
import type { Profile } from "../domain/types.js";
import { repoKey, sha256 } from "../infra/hash.js";
import { acquireLease, pidAlive } from "../infra/lock.js";
import { readCached, treeKey, writeCached } from "../infra/result-cache.js";
import type { CacheSlot } from "../infra/result-cache.js";
import { flagBool, flagString } from "./args.js";
import type { ParsedArgs } from "./args.js";
import { timed } from "./timing.js";

export interface Analysis {
  readonly root: string;
  readonly profile: Profile;
  readonly packs: readonly Pack[];
  readonly results: readonly PackAnalysis[];
  readonly phasesMs: Readonly<Record<string, number>>;
  readonly full: boolean;
  readonly cached: boolean;
}

export interface AnalyzeOptions {
  readonly noCache: boolean;
  readonly lockTimeoutMs: number | null;
}

export function optionsFrom(args: ParsedArgs): AnalyzeOptions {
  const seconds = Number(flagString(args, "lock-timeout"));
  return { noCache: flagBool(args, "no-cache"), lockTimeoutMs: Number.isFinite(seconds) && seconds > 0 ? Math.round(seconds * 1000) : null };
}

function cliVersion(): string {
  const parsed: unknown = JSON.parse(readFileSync(join(fileURLToPath(new URL(".", import.meta.url)), "..", "..", "..", "package.json"), "utf8"));
  const version = typeof parsed === "object" && parsed !== null ? (parsed as { readonly version?: unknown }).version : undefined;
  return typeof version === "string" ? version : "unknown";
}

function keyOf(root: string, profile: Profile, packs: readonly Pack[], scope: readonly string[]): string | null {
  const extra = [`cli:${cliVersion()}`, `packs:${packs.map((pack) => pack.id).join(",")}`, `scope:${scope.join(",")}`, `config:${JSON.stringify(profile.config)}`, `node:${process.version}`];
  return treeKey(root, extra, profile.git.baseBranch);
}

function build(root: string, profile: Profile, packs: readonly Pack[], scope: readonly string[], results: readonly PackAnalysis[], phasesMs: Readonly<Record<string, number>>, cached: boolean): Analysis {
  return { root, profile, packs, results, phasesMs, full: scope.length === 0, cached };
}

async function execute(root: string, profile: Profile, packs: readonly Pack[], scope: readonly string[]): Promise<Analysis> {
  const wall = await timed(() => Promise.all(packs.map((pack) => pack.analyze({ root, profile, packs }, scope))));
  const phases = wall.value.flatMap((result) => Object.entries(result.phasesMs).map(([name, ms]) => [`${result.pack}.${name}`, ms] as const));
  return build(root, profile, packs, scope, wall.value, { ...Object.fromEntries(phases), parallelMs: wall.ms }, false);
}

interface Target {
  readonly root: string;
  readonly profile: Profile;
  readonly packs: readonly Pack[];
  readonly scope: readonly string[];
  readonly slot: CacheSlot;
  readonly key: string | null;
}

function fromCache(target: Target): Analysis | null {
  const hit = target.key === null ? null : readCached(target.slot, target.key);
  return hit === null ? null : build(target.root, target.profile, target.packs, target.scope, hit, { cacheHit: 0 }, true);
}

async function runLocked(target: Target): Promise<Analysis> {
  const settled = fromCache(target);
  if (settled !== null) return settled;
  const analysis = await execute(target.root, target.profile, target.packs, target.scope);
  const unchanged = target.key !== null && keyOf(target.root, target.profile, target.packs, target.scope) === target.key;
  if (target.key !== null && unchanged && cacheable(analysis.results)) writeCached(target.slot, target.key, analysis.results);
  return analysis;
}

export async function analyze(root: string, profile: Profile, packs: readonly Pack[], paths: readonly string[], options: AnalyzeOptions): Promise<Result<Analysis, AppError>> {
  const runtime = readRuntime();
  const scope = normalizeScope(root, paths);
  const slot: CacheSlot = { dir: runtime.cacheDir, repoKey: repoKey(root), scopeKey: sha256([packs.map((pack) => pack.id).join(","), "\0", scope.join("\0")]).slice(0, 16) };
  const target: Target = { root, profile, packs, scope, slot, key: options.noCache ? null : keyOf(root, profile, packs, scope) };
  const hit = fromCache(target);
  if (hit !== null) return ok(hit);
  const lease = await acquireLease({
    dir: join(runtime.cacheDir, "locks"),
    repoKey: slot.repoKey,
    repo: root,
    maxJobs: runtime.maxJobs,
    timeoutMs: options.lockTimeoutMs ?? runtime.lockTimeoutMs,
    pollMs: 250,
    log: (message) => process.stderr.write(`${message}\n`),
    isAlive: pidAlive,
    pid: process.pid,
  });
  if (!lease.ok) return lease;
  try {
    return ok(await runLocked(target));
  } finally {
    lease.value.release();
  }
}
