import { linkSync, mkdirSync, readFileSync, unlinkSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { appError } from "../domain/errors.js";
import type { AppError } from "../domain/errors.js";
import { parseLockInfo, renderLockInfo, waitingMessage } from "../domain/perf.js";
import type { LockInfo } from "../domain/perf.js";
import { err, ok } from "../domain/result.js";
import type { Result } from "../domain/result.js";

export interface LockOptions {
  readonly dir: string;
  readonly repoKey: string;
  readonly repo: string;
  readonly maxJobs: number;
  readonly timeoutMs: number;
  readonly pollMs: number;
  readonly log: (message: string) => void;
  readonly isAlive: (pid: number) => boolean;
  readonly pid: number;
}

export interface Lease {
  readonly release: () => void;
}

export function pidAlive(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch (cause) {
    return (cause as { readonly code?: unknown }).code === "EPERM";
  }
}

function readText(path: string): string | null {
  try {
    return readFileSync(path, "utf8");
  } catch {
    return null;
  }
}

function removeQuietly(path: string): void {
  try {
    unlinkSync(path);
  } catch {
    return;
  }
}

function create(path: string, text: string, pid: number): boolean {
  const temp = `${path}.${String(pid)}.${String(Math.random()).slice(2)}.tmp`;
  writeFileSync(temp, text);
  try {
    linkSync(temp, path);
    return true;
  } catch {
    return false;
  } finally {
    removeQuietly(temp);
  }
}

function staleText(path: string, isAlive: (pid: number) => boolean): string | null {
  const text = readText(path);
  if (text === null) return "";
  const info = parseLockInfo(text);
  return info === null || !isAlive(info.pid) ? text : null;
}

function tryTake(path: string, text: string, options: LockOptions): boolean {
  if (create(path, text, options.pid)) return true;
  const stale = staleText(path, options.isAlive);
  if (stale === null) return false;
  if (stale !== "" && readText(path) === stale) removeQuietly(path);
  return create(path, text, options.pid);
}

const sleep = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

interface Waited {
  readonly path: string | null;
}

async function takeAny(paths: readonly string[], text: string, options: LockOptions, deadline: number, announced: boolean): Promise<Waited> {
  const taken = paths.find((path) => tryTake(path, text, options));
  if (taken !== undefined) return { path: taken };
  if (Date.now() >= deadline) return { path: null };
  if (!announced) {
    const holder = paths.map((path) => readText(path)).flatMap((content) => (content === null ? [] : [parseLockInfo(content)]))[0] ?? null;
    options.log(waitingMessage(holder, options.repo));
  }
  await sleep(options.pollMs);
  return takeAny(paths, text, options, deadline, true);
}

function busy(options: LockOptions): AppError {
  return appError("busy", `another guardrails run held the lock on ${options.repo} for ${String(Math.round(options.timeoutMs / 1000))}s`, {
    fix: "Do not start another run while one is in progress: wait for it, then run `guardrails check <paths...>` on your folder. To wait longer, raise GUARDRAILS_LOCK_TIMEOUT_MS or pass --lock-timeout <seconds>.",
  });
}

export async function acquireLease(options: LockOptions): Promise<Result<Lease, AppError>> {
  mkdirSync(options.dir, { recursive: true });
  const info: LockInfo = { pid: options.pid, repo: options.repo, startedAt: Date.now() };
  const text = renderLockInfo(info);
  const deadline = Date.now() + options.timeoutMs;
  const repoLock = await takeAny([join(options.dir, `repo-${options.repoKey}.lock`)], text, options, deadline, false);
  if (repoLock.path === null) return err(busy(options));
  const slots = Array.from({ length: options.maxJobs }, (_unused, index) => join(options.dir, `machine-${String(index)}.lock`));
  const slot = await takeAny(slots, text, options, deadline, false);
  const held = slot.path === null ? [repoLock.path] : [repoLock.path, slot.path];
  const release = (): void => {
    held.filter((path) => readText(path) === text).forEach((path) => {
      removeQuietly(path);
    });
  };
  if (slot.path === null) {
    release();
    return err(busy(options));
  }
  return ok({ release });
}
