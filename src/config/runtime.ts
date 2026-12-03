import { homedir, platform } from "node:os";
import { cacheDirFor, DEFAULT_LOCK_TIMEOUT_MS, DEFAULT_MAX_JOBS, DEFAULT_MAX_OLD_SPACE_MB, mergeNodeOptions, positiveInt } from "../core/domain/perf.js";

export interface RuntimeConfig {
  readonly maxJobs: number;
  readonly lockTimeoutMs: number;
  readonly maxOldSpaceMb: number;
  readonly cacheDir: string;
}

export function readRuntime(): RuntimeConfig {
  const env = process.env;
  return {
    maxJobs: positiveInt(env["GUARDRAILS_MAX_JOBS"], DEFAULT_MAX_JOBS),
    lockTimeoutMs: positiveInt(env["GUARDRAILS_LOCK_TIMEOUT_MS"], DEFAULT_LOCK_TIMEOUT_MS),
    maxOldSpaceMb: positiveInt(env["GUARDRAILS_MAX_OLD_SPACE_MB"], DEFAULT_MAX_OLD_SPACE_MB),
    cacheDir: cacheDirFor({ override: env["GUARDRAILS_CACHE_DIR"], xdg: env["XDG_CACHE_HOME"], home: homedir(), platform: platform() }),
  };
}

export function childEnv(): NodeJS.ProcessEnv {
  const env = process.env;
  return { ...env, NODE_OPTIONS: mergeNodeOptions(env["NODE_OPTIONS"], readRuntime().maxOldSpaceMb) };
}
