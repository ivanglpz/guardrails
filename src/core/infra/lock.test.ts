import { appendFileSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { describe, expect, it } from "vitest";
import { acquireLease, pidAlive } from "./lock.js";
import type { LockOptions } from "./lock.js";

function options(dir: string, overrides: Partial<LockOptions> = {}): LockOptions {
  return { dir, repoKey: "repo1", repo: "/work/repo", maxJobs: 1, timeoutMs: 150, pollMs: 10, log: () => undefined, isAlive: pidAlive, pid: process.pid, ...overrides };
}

const freshDir = (): string => join(mkdtempSync(join(tmpdir(), "guardrails-lock-")), "locks");

describe("run lock", () => {
  it("never lets a second run start while the first holds the lock", async () => {
    const dir = freshDir();
    const first = await acquireLease(options(dir));
    expect(first.ok).toBe(true);
    const second = await acquireLease(options(dir));
    expect(second.ok).toBe(false);
    if (!second.ok) expect(second.error.code).toBe("busy");
  });

  it("says it is waiting, once, and runs when the lock is released", async () => {
    const dir = freshDir();
    const logFile = join(dirname(dir), "log.txt");
    const first = await acquireLease(options(dir));
    if (!first.ok) throw new Error("first lease failed");
    const waiting = acquireLease(options(dir, { timeoutMs: 5000, log: (message) => {
      appendFileSync(logFile, `${message}\n`);
    } }));
    await new Promise((resolve) => setTimeout(resolve, 100));
    first.value.release();
    const second = await waiting;
    expect(second.ok).toBe(true);
    expect(readFileSync(logFile, "utf8")).toBe("guardrails: otra corrida en curso en /work/repo, esperando\n");
  });

});

describe("run lock crashes", () => {
  it("frees a lock whose process is dead", async () => {
    const dir = freshDir();
    const crashed = await acquireLease(options(dir, { pid: 424242, isAlive: () => true }));
    expect(crashed.ok).toBe(true);
    const revived = await acquireLease(options(dir, { isAlive: (pid) => pid !== 424242 }));
    expect(revived.ok).toBe(true);
  });

  it("frees a lock file that is corrupt", async () => {
    const dir = freshDir();
    const first = await acquireLease(options(dir));
    if (!first.ok) throw new Error("first lease failed");
    readdirSync(dir).forEach((name) => {
      writeFileSync(join(dir, name), "garbage");
    });
    const next = await acquireLease(options(dir));
    expect(next.ok).toBe(true);
  });

  it("releases every file it took", async () => {
    const dir = freshDir();
    const lease = await acquireLease(options(dir));
    if (!lease.ok) throw new Error("lease failed");
    expect(readdirSync(dir).length).toBe(2);
    lease.value.release();
    expect(readdirSync(dir)).toEqual([]);
  });

});

describe("run lock limits", () => {
  it("allows as many heavy runs as maxJobs, in different repos", async () => {
    const dir = freshDir();
    const a = await acquireLease(options(dir, { maxJobs: 2, repoKey: "a" }));
    const b = await acquireLease(options(dir, { maxJobs: 2, repoKey: "b" }));
    const c = await acquireLease(options(dir, { maxJobs: 2, repoKey: "c" }));
    expect([a.ok, b.ok, c.ok]).toEqual([true, true, false]);
  });

  it("never runs two heavy runs in the same repo even with free slots", async () => {
    const dir = freshDir();
    const a = await acquireLease(options(dir, { maxJobs: 4 }));
    const b = await acquireLease(options(dir, { maxJobs: 4 }));
    expect([a.ok, b.ok]).toEqual([true, false]);
  });

  it("knows which pids are alive", () => {
    expect(pidAlive(process.pid)).toBe(true);
    expect(pidAlive(2_147_483_000)).toBe(false);
  });
});
